"""
Hybrid router: try the primary provider, fall back to the local one.

Rules the router enforces regardless of provider:

* A hosted provider is only used when the tenant policy flag
  LLM_EXTERNAL_ENABLED is on. Otherwise the call goes local, and the skipped
  attempt is recorded so the decision is auditable.
* A reply to a schema-bearing request must parse as JSON and validate
  against the schema. An invalid reply is a provider failure and triggers
  the fallback; it is never passed on.
* Metadata is logged (provider, model, purpose, latency, tokens, outcome).
  Prompt and reply content are never logged.
"""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Any, Optional

import jsonschema

from app.llm.config import LLMSettings, load_llm_settings
from app.llm.providers import GeminiProvider, LlamaCppProvider, Provider
from app.llm.types import Attempt, LLMRequest, LLMResponse, LLMUnavailable, ProviderError

logger = logging.getLogger("platform.llm")

_FENCE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.S)


def parse_json_reply(text: str) -> Any:
    """Parse a model reply as JSON, tolerating a Markdown code fence."""
    candidate = text.strip()
    m = _FENCE.match(candidate)
    if m:
        candidate = m.group(1)
    return json.loads(candidate)


def default_providers(settings: LLMSettings) -> dict[str, Provider]:
    return {
        "gemini": GeminiProvider(settings.gemini_api_key, settings.gemini_model),
        "llamacpp": LlamaCppProvider(settings.llama_server_url, settings.local_model_name),
    }


class HybridRouter:
    def __init__(self, settings: Optional[LLMSettings] = None,
                 providers: Optional[dict[str, Provider]] = None) -> None:
        self.settings = settings or load_llm_settings()
        self.providers = providers if providers is not None else default_providers(self.settings)

    # -- policy -------------------------------------------------------------

    HOSTED = frozenset({"gemini"})

    def _order(self) -> list[str]:
        names = []
        for name in (self.settings.primary, self.settings.fallback):
            if name and name not in names:
                names.append(name)
        return names

    def _disallowed_reason(self, name: str) -> Optional[str]:
        if name not in self.providers:
            return "unknown_provider"
        if name in self.HOSTED and not self.settings.external_enabled:
            return "external_disabled"
        return None

    # -- execution ----------------------------------------------------------

    def complete(self, request: LLMRequest) -> LLMResponse:
        if not self.settings.enabled:
            raise LLMUnavailable([Attempt("router", "-", False, 0.0, "llm_disabled", "LLM_ENABLED is off.")])

        attempts: list[Attempt] = []
        max_tokens = request.max_tokens or self.settings.max_tokens
        temperature = self.settings.temperature if request.temperature is None else request.temperature

        for name in self._order():
            reason = self._disallowed_reason(name)
            if reason:
                attempts.append(Attempt(name, "-", False, 0.0, reason))
                continue
            provider = self.providers[name]
            if not provider.is_available():
                attempts.append(Attempt(name, provider.model, False, 0.0,
                                        "not_configured" if name in self.HOSTED else "local_unavailable"))
                self._log(request, attempts[-1])
                continue

            started = time.perf_counter()
            try:
                result = provider.complete(
                    request, max_tokens=max_tokens, temperature=temperature,
                    timeout_seconds=self.settings.timeout_seconds,
                )
                parsed = None
                if request.json_schema is not None:
                    try:
                        parsed = parse_json_reply(result.text)
                        jsonschema.validate(parsed, request.json_schema)
                    except (json.JSONDecodeError, jsonschema.ValidationError) as exc:
                        raise ProviderError("invalid_output", f"Reply did not satisfy the schema: {exc.__class__.__name__}.") from exc
            except ProviderError as exc:
                attempt = Attempt(name, provider.model, False, (time.perf_counter() - started) * 1000,
                                  exc.code, exc.message)
                attempts.append(attempt)
                self._log(request, attempt)
                continue

            latency_ms = (time.perf_counter() - started) * 1000
            attempt = Attempt(name, provider.model, True, latency_ms)
            attempts.append(attempt)
            self._log(request, attempt, result.prompt_tokens, result.completion_tokens)
            return LLMResponse(
                text=result.text,
                parsed=parsed,
                provider=name,
                model=provider.model,
                latency_ms=latency_ms,
                ttft_ms=result.ttft_ms,
                prompt_tokens=result.prompt_tokens,
                completion_tokens=result.completion_tokens,
                tokens_per_second=result.tokens_per_second,
                attempts=attempts,
            )

        raise LLMUnavailable(attempts)

    @staticmethod
    def _log(request: LLMRequest, attempt: Attempt, prompt_tokens=None, completion_tokens=None) -> None:
        logger.info(
            "llm purpose=%s provider=%s model=%s ok=%s latency_ms=%.0f prompt_tokens=%s completion_tokens=%s error=%s",
            request.purpose, attempt.provider, attempt.model, attempt.ok, attempt.latency_ms,
            prompt_tokens, completion_tokens, attempt.error_code,
        )
