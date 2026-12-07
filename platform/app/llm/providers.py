"""
Provider adapters. Each turns an LLMRequest into text and timing facts and
raises ProviderError with a stable code on failure. Neither logs content.
"""

from __future__ import annotations

import json
import time
from typing import Optional, Protocol

import httpx

from app.llm.types import LLMRequest, ProviderError, ProviderResult


class Provider(Protocol):
    name: str
    model: str

    def is_available(self) -> bool: ...

    def complete(self, request: LLMRequest, *, max_tokens: int, temperature: float,
                 timeout_seconds: float) -> ProviderResult: ...


# ---------------------------------------------------------------------------
# Google Gemini (hosted)
# ---------------------------------------------------------------------------

def _gemini_schema(schema: dict) -> dict:
    """
    Gemini's `responseSchema` is an OpenAPI subset: it rejects
    `additionalProperties` and `$schema`. Strip them recursively.
    """
    if isinstance(schema, dict):
        return {
            k: _gemini_schema(v)
            for k, v in schema.items()
            if k not in ("additionalProperties", "$schema", "title")
        }
    if isinstance(schema, list):
        return [_gemini_schema(v) for v in schema]
    return schema


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key: str, model: str, *, base_url: str = "https://generativelanguage.googleapis.com",
                 transport: Optional[httpx.BaseTransport] = None) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url.rstrip("/")
        self._transport = transport

    def is_available(self) -> bool:
        return bool(self.api_key)

    def complete(self, request: LLMRequest, *, max_tokens: int, temperature: float,
                 timeout_seconds: float) -> ProviderResult:
        if not self.api_key:
            raise ProviderError("not_configured", "GEMINI_API_KEY is not set.")

        body: dict = {
            "systemInstruction": {"parts": [{"text": request.system}]},
            "contents": [{"role": "user", "parts": [{"text": request.user}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if request.json_schema:
            body["generationConfig"]["responseMimeType"] = "application/json"
            body["generationConfig"]["responseSchema"] = _gemini_schema(request.json_schema)

        url = f"{self.base_url}/v1beta/models/{self.model}:generateContent"
        started = time.perf_counter()
        try:
            with httpx.Client(timeout=timeout_seconds, transport=self._transport) as client:
                response = client.post(url, json=body, headers={"x-goog-api-key": self.api_key})
        except httpx.TimeoutException as exc:
            raise ProviderError("timeout", f"Gemini did not answer within {timeout_seconds:.0f}s.") from exc
        except httpx.HTTPError as exc:
            raise ProviderError("provider_unavailable", f"Gemini request failed: {exc.__class__.__name__}.") from exc

        if response.status_code >= 400:
            # Google's error envelope: {"error": {"status": "...", "message": "..."}}.
            # The message describes the request or key, never document content.
            try:
                err = response.json().get("error") or {}
            except ValueError:
                err = {}
            reason = str(err.get("status") or "")
            message = str(err.get("message") or "")[:200]
            if response.status_code == 429 or reason == "RESOURCE_EXHAUSTED":
                raise ProviderError("rate_limited", f"Gemini rate limit reached. {message}".strip())
            if response.status_code >= 500 or reason == "UNAVAILABLE":
                raise ProviderError("provider_unavailable", f"Gemini returned HTTP {response.status_code}. {message}".strip())
            if "API key" in message or reason in ("UNAUTHENTICATED", "PERMISSION_DENIED"):
                raise ProviderError("not_configured", f"Gemini rejected the API key. {message}".strip())
            raise ProviderError("provider_rejected", f"Gemini returned HTTP {response.status_code}. {message}".strip())

        data = response.json()
        try:
            candidate = data["candidates"][0]
            text = "".join(p.get("text", "") for p in candidate["content"]["parts"])
        except (KeyError, IndexError, TypeError) as exc:
            reason = (data.get("promptFeedback") or {}).get("blockReason")
            raise ProviderError("empty_response", f"Gemini returned no text (block reason: {reason}).") from exc
        latency_ms = (time.perf_counter() - started) * 1000
        usage = data.get("usageMetadata") or {}
        completion = usage.get("candidatesTokenCount")
        return ProviderResult(
            text=text,
            ttft_ms=None,  # non-streaming call; first token is not observable
            prompt_tokens=usage.get("promptTokenCount"),
            completion_tokens=completion,
            tokens_per_second=(completion / (latency_ms / 1000)) if completion and latency_ms else None,
            request_id=response.headers.get("x-request-id") or data.get("responseId"),
        )


# ---------------------------------------------------------------------------
# llama.cpp server (local, CPU)
# ---------------------------------------------------------------------------

class LlamaCppProvider:
    """
    Talks to a running `llama-server` over its OpenAI-compatible endpoint.
    Streams so time-to-first-token is measurable; the runtime's own timing
    block from the final chunk supplies tokens/s when present.
    """

    name = "llamacpp"

    def __init__(self, base_url: str, model: str, *, transport: Optional[httpx.BaseTransport] = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self._transport = transport

    def is_available(self) -> bool:
        try:
            with httpx.Client(timeout=2.0, transport=self._transport) as client:
                return client.get(f"{self.base_url}/health").status_code == 200
        except httpx.HTTPError:
            return False

    def complete(self, request: LLMRequest, *, max_tokens: int, temperature: float,
                 timeout_seconds: float) -> ProviderResult:
        body: dict = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": request.system},
                {"role": "user", "content": request.user},
            ],
            "max_tokens": max_tokens,
            "temperature": temperature,
            "stream": True,
            # Qwen3 "thinking" would spend the whole token budget before the
            # answer; it is disabled at the template and the server flag.
            "chat_template_kwargs": {"enable_thinking": False},
        }
        if request.json_schema:
            body["response_format"] = {
                "type": "json_schema",
                "json_schema": {"name": "reply", "schema": request.json_schema},
            }

        chunks: list[str] = []
        ttft_ms: Optional[float] = None
        timings: dict = {}
        started = time.perf_counter()
        try:
            with httpx.Client(timeout=timeout_seconds, transport=self._transport) as client:
                with client.stream("POST", f"{self.base_url}/v1/chat/completions", json=body) as response:
                    if response.status_code >= 500:
                        raise ProviderError("provider_unavailable", f"llama-server returned HTTP {response.status_code}.")
                    if response.status_code >= 400:
                        raise ProviderError("provider_rejected", f"llama-server returned HTTP {response.status_code}.")
                    for line in response.iter_lines():
                        if not line.startswith("data:"):
                            continue
                        payload = line[5:].strip()
                        if payload == "[DONE]":
                            break
                        try:
                            event = json.loads(payload)
                        except json.JSONDecodeError:
                            continue
                        if "timings" in event:
                            timings = event["timings"] or {}
                        for choice in event.get("choices", []):
                            delta = (choice.get("delta") or {}).get("content")
                            if delta:
                                if ttft_ms is None:
                                    ttft_ms = (time.perf_counter() - started) * 1000
                                chunks.append(delta)
        except httpx.TimeoutException as exc:
            raise ProviderError("timeout", f"llama-server did not finish within {timeout_seconds:.0f}s.") from exc
        except httpx.HTTPError as exc:
            raise ProviderError("local_unavailable", f"llama-server request failed: {exc.__class__.__name__}.") from exc

        text = "".join(chunks)
        if not text.strip():
            raise ProviderError("empty_response", "llama-server returned no text.")
        return ProviderResult(
            text=text,
            ttft_ms=ttft_ms,
            prompt_tokens=timings.get("prompt_n"),
            completion_tokens=timings.get("predicted_n"),
            tokens_per_second=timings.get("predicted_per_second"),
            prompt_tokens_per_second=timings.get("prompt_per_second"),
            request_id=None,
        )
