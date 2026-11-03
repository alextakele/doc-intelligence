# API and Integration Contracts

Adapt behavior to existing routes; do not rename working APIs without an approved migration.

## Principles
Validate request/response schemas; consistent error envelopes/statuses; tenant/object authorization on every request; pagination and bounded limits; idempotency keys for upload completion/job creation; no internal storage keys, stack traces, provider secrets, or raw PII in responses. Publish OpenAPI where supported.

## Conceptual resources
Organizations/memberships; templates/versions; cases; case documents; document versions; processing runs; findings; reviewer decisions; correction requests; reports; liveness/readiness health. Reuse equivalent existing endpoints.

## Upload
Use controlled upload sessions or authenticated endpoint. Validate tenant/case access, size, content signature, type, and quota. Store privately; return opaque document ID. Record hash, size, detected MIME, page count where available, and uploader. No permanent public object URL. Completion is idempotent.

## Processing
Return run/job ID and explicit state. Distinguish queued, running, retrying, succeeded, partially reviewable, failed, cancelled as appropriate. Expose safe progress/failure codes, not stack traces or sensitive content. Reprocessing creates a new run.

## Findings and decisions
Finding includes ID/type/severity/status, rule/version, explanation, evidence links, recommended reviewer action, and origin (deterministic/model-assisted/external verification). Only authorized reviewers decide. Preserve decision history and require reasons for configured high-impact decisions.

## Errors
Define stable codes for invalid input, unsupported file, malware, quota, unauthorized, not found, timeout, provider unavailable, invalid extraction, and internal failure. Safe client message; redacted operator diagnostics.
