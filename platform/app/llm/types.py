from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional


class ProviderError(Exception):
    """A provider could not produce a usable reply. `code` is stable."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class LLMRequest:
    #: Why the call is made ("field_extraction", "benchmark", ...). Logged.
    purpose: str
    system: str
    user: str
    #: JSON Schema the reply must satisfy. None means free text.
    json_schema: Optional[dict] = None
    max_tokens: Optional[int] = None
    temperature: Optional[float] = None


@dataclass
class ProviderResult:
    text: str
    ttft_ms: Optional[float] = None
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    #: Generation speed as reported by the runtime, when it reports one.
    tokens_per_second: Optional[float] = None
    prompt_tokens_per_second: Optional[float] = None
    request_id: Optional[str] = None


@dataclass
class Attempt:
    provider: str
    model: str
    ok: bool
    latency_ms: float
    error_code: Optional[str] = None
    error_message: Optional[str] = None


@dataclass
class LLMResponse:
    text: str
    #: Parsed and schema-validated JSON when the request carried a schema.
    parsed: Any
    provider: str
    model: str
    latency_ms: float
    ttft_ms: Optional[float]
    prompt_tokens: Optional[int]
    completion_tokens: Optional[int]
    tokens_per_second: Optional[float]
    attempts: list[Attempt] = field(default_factory=list)


class LLMUnavailable(Exception):
    """Every configured provider failed or was disallowed."""

    def __init__(self, attempts: list[Attempt]) -> None:
        detail = "; ".join(f"{a.provider}: {a.error_code}" for a in attempts) or "no provider configured"
        super().__init__(f"No LLM provider produced a valid reply ({detail}).")
        self.attempts = attempts
