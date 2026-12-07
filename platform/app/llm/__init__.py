"""
Hybrid LLM router: hosted primary, local fallback.

Primary   Google Gemini Flash (hosted API; off unless the tenant policy
          flag LLM_EXTERNAL_ENABLED is set, per docs/ARCHITECTURE.md
          "External APIs disabled for sensitive data until tenant approval").
Fallback  llama.cpp serving a local Qwen3 GGUF on CPU.

Model output is untrusted, schema-constrained and non-authoritative: every
call carries a JSON schema, the reply is validated against it, and an
invalid reply counts as a provider failure. Nothing here decides anything;
it only produces candidate values for a human to confirm.
"""
