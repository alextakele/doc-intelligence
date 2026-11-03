# Target Architecture

## Principles
Repository reality first; secure-by-default; tenant isolation; asynchronous/retryable processing; deterministic rules; traceable model output; human review; provider portability; observable operations with minimal PII.

## Logical modules
Web app; API/application layer; case service; file service; processing orchestrator; classification; OCR; extraction; rules; knowledge retrieval; review; audit/observability. These may be modules in a modular monolith. Do not create microservices just to match this diagram.

## Technology direction
Preserve compatible existing choices. If absent: React/Next.js; Python/FastAPI/Pydantic; PostgreSQL; private S3-compatible/MinIO; existing queue or Celery + Redis; PGVector only if justified; pretrained Python/PyTorch models; Docker; MLflow/DVC only when training warrants them.

## Processing flow
1. Authorize case/upload under tenant.
2. Validate content and limits; scan where supported.
3. Hash and store original privately and immutably.
4. Create document version and idempotent processing run.
5. Preprocess derived copy; never mutate original.
6. Classify; route low-confidence/out-of-scope cases to human.
7. Route OCR based on benchmark by language/type.
8. Extract typed fields with source document/version/page/bounding box/raw span.
9. Normalize dates/numbers/names while retaining original values and context.
10. Run versioned deterministic rules and cross-document comparisons.
11. Optionally retrieve approved policy/checklist passages with citations.
12. Create findings and review tasks.
13. Human confirms/dismisses/requests verification or correction.
14. Generate versioned report and audit decision.

## Reliability
Jobs are idempotent; duplicate delivery cannot duplicate findings or overwrite decisions. Use bounded retries/timeouts. Distinguish job status from case review status. Reprocessing creates a new run and preserves prior results. “Complete” requires all required stages to finish or be explicitly reviewed.

## LLM boundary
Use provider adapters. External APIs disabled for sensitive data until tenant approval and contractual/security review. Minimize payloads, redact where practical, do not send entire case by default. Validate output against strict schemas. Persist provider/model/schema version/request ID/purpose/latency/cost metadata without unnecessary content. Provide local/manual fallback.

## RAG boundary
RAG is only for approved, versioned checklists/policies. Deterministic code handles dates, arithmetic, required-document logic, and comparisons. Enforce tenant, role, jurisdiction, and effective-date filters. Cite source metadata; if no applicable source is found, say so.

## Trust boundaries
Browser, uploaded files/OCR text, and LLM outputs are untrusted. Backend authorization and deterministic rules are authoritative. Object storage is private; downloads require authorization and short-lived access.
