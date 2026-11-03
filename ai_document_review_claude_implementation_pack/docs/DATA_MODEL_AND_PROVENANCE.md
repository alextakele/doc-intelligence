# Data Model, Tenancy, and Provenance

Adapt to existing schema; do not create duplicate entities before auditing.

## Conceptual entities
Organization/Tenant; User; Membership/Role/Permission; CaseTemplate/Version; Checklist/Version; ValidationRule/Version; Case; Applicant/Subject (minimum necessary data); Document/Version; Page; ExtractedField; ProcessingRun/Job; Finding; ReviewerDecision; CorrectionRequest; Report/Version; KnowledgeSource/Chunk; Model/OCR/Prompt/Schema metadata; AuditEvent.

## Tenant isolation
Every tenant-owned record must have an enforceable tenant scope or ownership path. Enforce in backend services/repositories, not frontend filtering. Test cross-tenant reads, writes, jobs, downloads, exports, and reports. If using PostgreSQL RLS, verify transaction context and connection-pool behavior.

## Field provenance
Where available, each extracted field records document ID/version, page, bounding box, raw OCR span, normalized value, extraction method and engine/model version, schema/prompt version, processing run, and documented quality indicator.

## Finding provenance
Each finding records rule ID/version, type/severity/status, explanation, linked source fields/pages, comparison operands, processing run, and timestamp.

## Reviewer audit
Record actor, tenant, target, action, timestamp, reason/comment, and before/after state references.

## Immutability and minimization
Original bytes are immutable. Re-upload creates a new version. Rule/template changes create new versions. Reprocessing creates a new run. Reports identify exact versions used. Collect only fields with documented product purpose, access scope, and retention rule.
