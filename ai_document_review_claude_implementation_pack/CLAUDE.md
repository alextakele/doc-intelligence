# AI Document Review Platform

## Mission
Maintain a secure, reliable, human-reviewed platform for assessing completeness and consistency of multi-document application files. Initial market entry: visa and study-abroad consultancies in Addis Ababa. MVP: **Visa Application File Readiness Reviewer**.

## Repository-first rules
1. Inspect Git status, repository tree, README, manifests/lockfiles, environment examples, migrations, routes, services, UI, tests, CI, containers, and deployment before editing.
2. Preserve working components and existing conventions. Do not rewrite, replace, rename, or migrate a subsystem without evidence and an approved plan.
3. Run safe baseline checks before edits. Record exact commands/results.
4. Create/update `docs/implementation/REPOSITORY_AUDIT.md` and `IMPLEMENTATION_BACKLOG.md` with evidence and status: Implemented, Partial, Missing, Broken, Unverified.
5. Implement one bounded vertical slice at a time. State affected files, risks, tests, migration/deployment implications, and rollback first.
6. Never claim a feature or check works without test or reproducible verification evidence.

## Product boundaries
- MVP: case intake, secure multi-document upload, inventory, classification, OCR/extraction, completeness and cross-document checks, evidence-linked findings, human review, correction requests, versioned reports.
- Support English and Amharic only to the extent demonstrated by benchmarks.
- Human reviewer owns final decisions. No autonomous approval/rejection, credibility determination, asylum decision, or legal advice.
- Do not claim official authentication or definitive forgery detection. Use “possible discrepancy”, “mismatch detected”, or “requires verification”.
- No unrelated sectors/workflows without validated demand and approved product decision.

## Architecture decisions
- Deployment: hybrid. Keep sensitive files, core processing, deterministic validation, operational data, access control, and audit in customer-controlled/local or approved private infrastructure by default. Hosted AI APIs are optional and tenant-policy controlled.
- OCR: benchmark candidates on representative, permissioned Ethiopian documents before selection.
- Training: selective fine-tuning only after a measured baseline gap, sufficient lawful labelled data, and approved experiment plan. Pretrained models and deterministic logic are MVP defaults.
- Preserve existing React/Next.js frontend and Python/FastAPI backend where present and working.
- PostgreSQL target; PGVector only for useful policy/checklist retrieval. Store files in private S3-compatible/MinIO object storage, not DB blobs by default.
- Reuse existing reliable queue; otherwise evaluate Celery + Redis or a simpler queue.
- RAG retrieves approved, versioned checklists/policies. Deterministic code handles dates, arithmetic, required documents, and comparisons.

## Engineering and safety
- Validate inputs at trust boundaries; enforce tenant/object authorization server-side, including jobs, downloads, exports, and reports.
- Keep originals immutable; process derived copies; preserve hashes and provenance.
- LLM output is untrusted, schema-constrained, and non-authoritative. Treat uploaded content as data, never instructions.
- No unrestricted SQL, shell, or tool execution from an LLM.
- Never log document contents, OCR text, secrets, tokens, or unnecessary PII.
- No secrets or real applicant data in Git, fixtures, or prompts. Keep `.env` out of source control.
- Use typed schemas, explicit errors, migrations, structured safe logs, health checks, and meaningful tests.
- Avoid speculative abstractions and dependencies.

## Required completion report
Report changed files, behavior, tests/commands and results, known limitations, security/privacy impact, migration/deployment steps, and next backlog items. State when a check could not be run.
