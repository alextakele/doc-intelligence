"""
Launch and supervise a local `llama-server` (llama.cpp) process.

    python -m app.llm.llama_server            # foreground, settings from env
    python -m app.llm.llama_server --threads 6 --model path/to/model.gguf

The platform talks to the server over HTTP (app/llm/providers.py), so the
server can equally be started by a service manager; this module just makes
the configured command reproducible.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Optional

import httpx

from app.llm.config import LLMSettings, load_llm_settings


def build_command(
    settings: LLMSettings,
    *,
    model_path: Optional[Path] = None,
    threads: Optional[int] = None,
    batch_size: Optional[int] = None,
    ctx_size: Optional[int] = None,
    port: Optional[int] = None,
    max_tokens: Optional[int] = None,
) -> list[str]:
    model = Path(model_path or settings.local_model_path)
    t = threads or settings.llama_threads
    url_port = port or int(settings.llama_server_url.rsplit(":", 1)[-1])
    return [
        str(settings.llama_server_bin),
        "-m", str(model),
        "-c", str(ctx_size or settings.llama_ctx_size),
        "-t", str(t),
        "-tb", str(t),
        "-b", str(batch_size or settings.llama_batch_size),
        "-ngl", str(settings.llama_gpu_layers),
        "-n", str(max_tokens or settings.max_tokens),
        "--host", "127.0.0.1",
        "--port", str(url_port),
        "-np", "1",
        # Qwen3 thinking off: the answer must start immediately.
        "--reasoning", "off",
        "--jinja",
    ]


class LlamaServerProcess:
    """Context manager: start, wait for /health, stop."""

    def __init__(self, command: list[str], *, url: str, log_path: Optional[Path] = None,
                 startup_timeout: float = 180.0) -> None:
        self.command = command
        self.url = url.rstrip("/")
        self.log_path = log_path
        self.startup_timeout = startup_timeout
        self.process: Optional[subprocess.Popen] = None
        self._log_handle = None

    @property
    def pid(self) -> Optional[int]:
        return self.process.pid if self.process else None

    def __enter__(self) -> "LlamaServerProcess":
        self.start()
        return self

    def __exit__(self, *exc) -> None:
        self.stop()

    def start(self) -> None:
        if self.log_path:
            self.log_path.parent.mkdir(parents=True, exist_ok=True)
            self._log_handle = open(self.log_path, "ab")
        self.process = subprocess.Popen(
            self.command,
            stdout=self._log_handle or subprocess.DEVNULL,
            stderr=subprocess.STDOUT,
            cwd=str(Path(self.command[0]).parent),
        )
        deadline = time.monotonic() + self.startup_timeout
        while time.monotonic() < deadline:
            if self.process.poll() is not None:
                raise RuntimeError(f"llama-server exited early with code {self.process.returncode}")
            try:
                with httpx.Client(timeout=2.0) as client:
                    r = client.get(f"{self.url}/health")
                    if r.status_code == 200:
                        return
            except httpx.HTTPError:
                pass
            time.sleep(0.5)
        self.stop()
        raise TimeoutError("llama-server did not become healthy in time")

    def stop(self) -> None:
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=15)
        self.process = None
        if self._log_handle:
            self._log_handle.close()
            self._log_handle = None


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Run llama-server with the platform's configuration.")
    parser.add_argument("--model", type=Path)
    parser.add_argument("--threads", type=int)
    parser.add_argument("--batch-size", type=int)
    parser.add_argument("--ctx-size", type=int)
    parser.add_argument("--port", type=int)
    parser.add_argument("--print-only", action="store_true", help="show the command and exit")
    args = parser.parse_args(argv)

    settings = load_llm_settings()
    command = build_command(settings, model_path=args.model, threads=args.threads,
                            batch_size=args.batch_size, ctx_size=args.ctx_size, port=args.port)
    print(" ".join(command))
    if args.print_only:
        return 0
    if not Path(command[0]).is_file():
        print(f"llama-server binary not found at {command[0]} (set LLAMA_SERVER_BIN)", file=sys.stderr)
        return 2
    model = Path(command[command.index("-m") + 1])
    if not model.is_file():
        print(f"model not found at {model} (set LLM_LOCAL_MODEL_PATH)", file=sys.stderr)
        return 2
    return subprocess.call(command, cwd=str(Path(command[0]).parent), env=os.environ)


if __name__ == "__main__":
    sys.exit(main())
