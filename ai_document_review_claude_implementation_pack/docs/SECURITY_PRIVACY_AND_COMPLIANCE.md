# Security, Privacy, and Compliance

Sensitive personal documents make these release-blocking requirements.

## Governance
Map purposes, data categories, roles, retention, processors/subprocessors, and data flows. Obtain qualified Ethiopian legal advice on applicable obligations, including Personal Data Protection Proclamation No. 1321/2024, and cross-border processing. Do not claim compliance/certification without assessment. Document customer/controller and platform/processor responsibilities, lawful basis, notices/consent where required, retention/deletion, rights requests, and incident response.

## Access
Authentication, deny-by-default authorization, tenant and object-level checks on every API and background task. Least privilege; audit privileged/support access. Secure sessions/cookies and CSRF protections as applicable. Rate-limit authentication, uploads, exports, and expensive processing. Prevent IDOR.

## Files
Allowlist types and inspect file signatures, not just extensions/MIME. Limit size/pages/decompression and processing resources. Malware scan where supported. Private encrypted object storage. Authorized short-lived downloads or authenticated streaming. Protect against path traversal, archive bombs, parser exploits, malicious PDFs/images. Hash originals and keep immutable. Safely handle inline previews.

## Secrets and encryption
No secrets in source, frontend, logs, fixtures, or docs. Use environment-specific secret management and rotation. TLS in transit; encryption at rest for DB, objects, backups, and volumes.

## Logging and audit
Separate operational logs from business/security audit. Never log document contents, OCR text, full identity/bank identifiers, credentials, or tokens. Use correlation IDs and opaque IDs. Audit case/file access, downloads, exports, role changes, rule/template changes, decisions, deletion, and privileged actions. Restrict and protect audit logs.

## Retention and external AI
Define retention by category/customer. Deletion must cover DB, object versions, derived files, embeddings, caches, and backup expiry. External AI disabled for sensitive data until provider retention/training/region/subprocessor/security/deletion terms are reviewed and tenant-approved. Minimize payload; do not send entire case by default. No cross-customer training by default.

## Security tests
Test cross-tenant access, privilege escalation, upload abuse, unauthorized downloads/exports, injection in filenames/OCR/document content, SSRF if URL fetching exists, CSRF/XSS/SQL injection as relevant, secret leakage, sensitive logging, rate limits, deletion, backup/restore.

## Incident response
Document detection, triage, containment, evidence preservation, customer communications, recovery, post-incident review, owners, and escalation contacts.
