# Production Release Readiness

Every checked item requires evidence. Unknown is not complete.

## Product
- [ ] MVP scope and supported document types explicit.
- [ ] Human reviewer owns final decisions.
- [ ] Unsupported/ambiguous documents routed safely.
- [ ] Findings cite evidence and rule/model versions.
- [ ] Reports versioned and reproducible.

## Security
- [ ] Authentication/authorization reviewed.
- [ ] Tenant isolation tested across APIs, jobs, storage, exports, reports.
- [ ] Privileged access restricted/audited.
- [ ] Upload validation, scanning, limits, parser risks reviewed.
- [ ] Secrets management/rotation documented.
- [ ] TLS and at-rest encryption verified.
- [ ] Sensitive logging review passed.
- [ ] Dependency/container/secret scans reviewed.
- [ ] Prompt injection tests passed.

## Privacy/governance
- [ ] Data inventory/purpose map approved.
- [ ] Applicable legal obligations reviewed with qualified counsel.
- [ ] Controller/processor responsibilities documented.
- [ ] Retention, deletion, backup expiry, rights requests defined.
- [ ] External AI provider approved and explicitly enabled only where permitted.
- [ ] No cross-customer training by default.

## Operations
- [ ] Migrations/recovery strategy tested.
- [ ] Jobs idempotent with bounded retries.
- [ ] Health checks, logs, metrics, dashboards, alerts operational.
- [ ] Backup and restore tested.
- [ ] Incident response and support owners assigned.
- [ ] Rollback/forward recovery rehearsed.
- [ ] Capacity/resource limits reviewed.

## Quality
- [ ] Unit, integration, API, E2E tests pass.
- [ ] OCR evaluation uses locked, permissioned dataset.
- [ ] Metrics by language and document type.
- [ ] False-positive/negative review completed.
- [ ] Known limitations documented and accepted.
- [ ] No unverified accuracy/compliance claims.

## Authorization
Decision: NO-GO / PILOT-ONLY / PRODUCTION-CANDIDATE  
Owner:  
Date:  
Accepted risks:  
Evidence location:
