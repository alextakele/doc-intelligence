"""
LLM router configuration, all from environment variables.

Read on demand (not at import) so a process can be reconfigured by
environment alone and tests can override single values. The selected local
model and its runtime parameters are the values the benchmark chose
(platform/docs/LLM_ROUTER.md); every one of them can be overridden.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from app.config import REPO_ROOT

LLM_ROOT = REPO_ROOT / "var" / "llm"

#: Chosen by benchmark on 2026-11-16 (see platform/docs/LLM_ROUTER.md).
DEFAULT_LOCAL_MODEL = "Qwen3-1.7B-Q4_K_M.gguf"
DEFAULT_THREADS = 4


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    try:
        return int(raw) if raw not in (None, "") else default
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    try:
        return float(raw) if raw not in (None, "") else default
    except ValueError:
        return default


@dataclass(frozen=True)
class LLMSettings:
    #: Master switch. Off means the router refuses every call.
    enabled: bool
    #: Whether upload-time extraction may ask a model to fill fields the
    #: deterministic pass left empty.
    extraction_enabled: bool
    #: Provider order. Names: "gemini", "llamacpp".
    primary: str
    fallback: str
    #: Tenant policy gate for hosted providers. Off = never send data outside.
    external_enabled: bool
    max_tokens: int
    temperature: float
    timeout_seconds: float

    gemini_api_key: str
    gemini_model: str

    llama_server_url: str
    llama_server_bin: Path
    local_model_path: Path
    llama_threads: int
    llama_batch_size: int
    llama_ctx_size: int
    llama_gpu_layers: int

    @property
    def local_model_name(self) -> str:
        return self.local_model_path.name

    def public_summary(self) -> dict:
        """Safe to return from an API: no secret values."""
        return {
            "enabled": self.enabled,
            "extraction_enabled": self.extraction_enabled,
            "primary": self.primary,
            "fallback": self.fallback,
            "external_enabled": self.external_enabled,
            "max_tokens": self.max_tokens,
            "temperature": self.temperature,
            "timeout_seconds": self.timeout_seconds,
            "gemini": {"model": self.gemini_model, "configured": bool(self.gemini_api_key)},
            "local": {
                "server_url": self.llama_server_url,
                "model": self.local_model_name,
                "model_present": self.local_model_path.is_file(),
                "threads": self.llama_threads,
                "batch_size": self.llama_batch_size,
                "ctx_size": self.llama_ctx_size,
                "gpu_layers": self.llama_gpu_layers,
            },
        }


def load_llm_settings() -> LLMSettings:
    model_path = os.environ.get("LLM_LOCAL_MODEL_PATH") or str(LLM_ROOT / "models" / DEFAULT_LOCAL_MODEL)
    return LLMSettings(
        enabled=_bool("LLM_ENABLED", False),
        extraction_enabled=_bool("LLM_EXTRACTION_ENABLED", False),
        primary=os.environ.get("LLM_PRIMARY_PROVIDER", "gemini").strip().lower(),
        fallback=os.environ.get("LLM_FALLBACK_PROVIDER", "llamacpp").strip().lower(),
        external_enabled=_bool("LLM_EXTERNAL_ENABLED", False),
        max_tokens=_int("LLM_MAX_TOKENS", 512),
        temperature=_float("LLM_TEMPERATURE", 0.0),
        timeout_seconds=_float("LLM_TIMEOUT_SECONDS", 120.0),
        gemini_api_key=os.environ.get("GEMINI_API_KEY", "").strip(),
        gemini_model=(os.environ.get("LLM_GEMINI_MODEL") or os.environ.get("GEMINI_MODEL") or "gemini-2.5-flash").strip(),
        llama_server_url=os.environ.get("LLAMA_SERVER_URL", "http://127.0.0.1:8081").rstrip("/"),
        llama_server_bin=Path(os.environ.get("LLAMA_SERVER_BIN") or str(LLM_ROOT / "bin" / "llama-server.exe")),
        local_model_path=Path(model_path),
        llama_threads=_int("LLAMA_THREADS", DEFAULT_THREADS),
        llama_batch_size=_int("LLAMA_BATCH_SIZE", 128),
        llama_ctx_size=_int("LLAMA_CTX_SIZE", 4096),
        llama_gpu_layers=_int("LLAMA_GPU_LAYERS", 0),
    )
