# Testing Strategy and Quality Gates

## Test layers
Unit: validators, normalization, calendar conversion, rules, authorization, schemas. Integration: DB, object store, queue, OCR/provider adapters, migrations. API: auth, tenant scope, errors, idempotency. E2E: case → upload → process → review → correction → report. Security: IDOR, tenant boundaries, upload abuse, prompt injection, sensitive logs. ML: locked datasets and per-language/type metrics.

## Required scenarios
- Duplicate job delivery creates no duplicate findings.
- Retry does not erase reviewer decisions.
- Re-upload creates a new immutable version.
- Low-confidence classification routes to human.
- Missing/ambiguous extraction is not guessed.
- Date normalization handles supported cases and rejects ambiguity.
- Cross-document mismatch cites both source values and provenance.
- Findings reference exact rule/document versions.
- Tenant A cannot read/change/download/export tenant B data.
- Unauthorized roles cannot perform reviewer/admin actions.
- Provider timeout/outage has safe fallback.
- Document prompt injection cannot change system behavior or invoke tools.
- Reports are reproducible from recorded versions.

## ML evaluation
Locked test set, split by applicant/document family, metrics by language/type/scan quality/field, false-positive/negative analysis, human baseline and cost comparison, dataset/model lineage. Do not tune thresholds only for headline accuracy.

## CI
Discover actual repository commands for format/lint/typecheck/tests/build/migrations/dependency and secret scans/container scans. Do not invent commands or weaken tests.

## Definition of done
Correct layer; success/failure/auth/edge tests; safe migration/recovery; useful safe logs/metrics; docs/contracts updated; no unrelated regressions; exact test results reported.
