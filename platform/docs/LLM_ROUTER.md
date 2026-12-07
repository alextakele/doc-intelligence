# Hybrid LLM router

Hosted primary with a local CPU fallback, for the optional model-assisted
stages of the review pipeline. Code: `platform/app/llm/`.

| Role | Provider | Runtime |
|---|---|---|
| Primary | Google Gemini Flash (`gemini-2.5-flash`) | Hosted API, used only when `LLM_EXTERNAL_ENABLED=true` |
| Fallback | Qwen3 GGUF Q4_K_M (selected by benchmark below) | `llama-server` from llama.cpp, CPU only, 0 GPU layers |

Model output is untrusted and non-authoritative: every request carries a
JSON schema, replies are validated against it, an invalid reply counts as a
provider failure and triggers the fallback, and stored values are flagged
`extraction_method='model'` at a flat 0.5 confidence for a human to confirm.
Uploaded text is fenced as data in the prompt (`app/llm/prompts.py`).
Provider, model, purpose, latency, tokens and outcome are logged; prompt and
reply content never are.

## Configuration (environment variables)

All read at call time by `app/llm/config.py`. Defaults in brackets.

| Variable | Meaning |
|---|---|
| `LLM_ENABLED` [false] | Master switch. Off: the router refuses every call. |
| `LLM_EXTRACTION_ENABLED` [false] | Upload-time extraction may ask a model for template fields the deterministic pass left empty. |
| `LLM_EXTERNAL_ENABLED` [false] | Tenant policy gate. While false, no data leaves the machine; Gemini is skipped and the skip is recorded. |
| `LLM_PRIMARY_PROVIDER` [gemini], `LLM_FALLBACK_PROVIDER` [llamacpp] | Provider order. |
| `GEMINI_API_KEY`, `LLM_GEMINI_MODEL` (or `GEMINI_MODEL`) [gemini-2.5-flash] | Hosted provider. |
| `LLM_MAX_TOKENS` [512], `LLM_TEMPERATURE` [0], `LLM_TIMEOUT_SECONDS` [120] | Generation limits. |
| `LLAMA_SERVER_URL` [http://127.0.0.1:8081] | Where `llama-server` listens. |
| `LLAMA_SERVER_BIN` [var/llm/bin/llama-server.exe] | llama.cpp binary. |
| `LLM_LOCAL_MODEL_PATH` [var/llm/models/Qwen3-1.7B-Q4_K_M.gguf] | **Selected model.** Point at another GGUF to switch. |
| `LLAMA_THREADS` [4], `LLAMA_BATCH_SIZE` [128], `LLAMA_CTX_SIZE` [4096], `LLAMA_GPU_LAYERS` [0] | Runtime parameters. |

`GET /api/v1/llm/status` (authenticated) returns this configuration without
secrets plus whether the local server is reachable and the model file exists.

## Running the local server

```
cd platform
python -m app.llm.llama_server              # uses the variables above
python -m app.llm.llama_server --threads 6  # one-off override
python -m app.llm.llama_server --print-only # show the command
```

The command it runs (defaults):

```
llama-server.exe -m <model> -c 4096 -t 4 -tb 4 -b 128 -ngl 0 -n 512 --host 127.0.0.1 --port 8081 -np 1 --reasoning off --jinja
```

Qwen3 thinking is disabled both by `--reasoning off` and by
`chat_template_kwargs.enable_thinking=false` on each request; with it on the
model spends the token budget before the answer.

Binaries and models live under `var/llm/` (git-ignored):

* `var/llm/bin/` — llama.cpp release **b12359** (`llama-b12359-bin-win-cpu-x64.zip`, Clang 20.1.8 build)
* `var/llm/models/Qwen3-1.7B-Q4_K_M.gguf` — unsloth/Qwen3-1.7B-GGUF (1.03 GiB)
* `var/llm/models/Qwen3-4B-Q4_K_M.gguf` — unsloth/Qwen3-4B-GGUF (2.33 GiB)

Both quantisations come from the same publisher so the comparison is not
confounded by quantiser differences. (The official `Qwen/Qwen3-1.7B-GGUF`
repository only publishes Q8_0.)

## Benchmark

BENCHMARK_SECTION

## Re-running

```
cd platform
python scripts/llm_benchmark.py --models Qwen3-1.7B-Q4_K_M.gguf,Qwen3-4B-Q4_K_M.gguf --threads 4,6,8 --batch 128 --ctx 4096 --max-tokens 512
```

Add `--gemini` to run the same prompt set against the hosted provider (needs
a valid `GEMINI_API_KEY`). Raw results are written to `var/llm/benchmarks/`
and a copy of the selection run is kept at
`platform/docs/llm-benchmark-SELECTION_STAMP.json`.
