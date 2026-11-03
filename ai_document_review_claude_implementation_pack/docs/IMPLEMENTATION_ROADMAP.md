# Repository-Aware Implementation Roadmap

Audit first. If a phase is already complete, verify it and close evidence gaps; do not reimplement.

## Phase 0 — Audit and baseline
Map repo, stack, Git status, routes, schema/migrations, tests, AI pipeline, deployment. Run safe baseline checks. Produce evidence-backed audit/backlog. Exit: owner reviews repo map and prioritized gaps.

## Phase 1 — Stabilize foundations
Resolve critical startup/build/test issues without broad rewrite. Verify tenant model, authz, migrations, configuration, logs, error handling. Add tests around existing behavior. Exit: repeatable local startup and baseline tests; critical access gaps addressed.

## Phase 2 — End-to-end case workflow
Case/template, secure upload/versioning, inventory, processing state, reviewer flow, audit. Exit: synthetic-data E2E test.

## Phase 3 — Document intelligence
Permissioned OCR benchmark; verify classification/OCR adapters; extraction with provenance; conservative normalization; deterministic checks. Exit: metrics by language/type and human path for uncertainty.

## Phase 4 — Findings and reporting
Evidence-linked findings, reviewer decisions, correction/replacement flow, versioned reports. Exit: report reproducibility and decision history.

## Phase 5 — Security/operations
Threat model, tenant isolation tests, file scanning/limits, retention/deletion, monitoring, backup/restore, incident response, provider controls. Exit: security and operational gates met.

## Phase 6 — Pilot
Customer template and approved policy content, UAT, baseline workflow metrics, training/support, pilot agreement and privacy terms. Exit: pilot owner accepts scope/risks/metrics.

## Phase 7 — Production candidate
Complete release checklist; freeze candidate; regression/security checks; backup/restore; rollback plan; deploy only with human authorization.

## Phase 8 — Evidence-led improvement
Review pilot data. Fine-tune only if model policy gate is met. Add adjacent workflows only after repeatable demand and willingness to pay.
