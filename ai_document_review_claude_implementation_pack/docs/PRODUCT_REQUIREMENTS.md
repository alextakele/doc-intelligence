# Product Requirements — Visa Application File Readiness Reviewer

## Problem and value
Help consultancy staff detect missing, expired, unreadable, incomplete, or inconsistent evidence in an application pack before a human reviewer advances or submits it.

## Roles
- Organization administrator: staff, templates, access.
- Case preparer: creates cases, uploads evidence, responds to corrections.
- Reviewer: inspects evidence, confirms/dismisses findings, issues review outcome.
- Support/auditor: narrowly scoped, explicitly authorized access.
Map existing roles before adding new ones.

## MVP workflow
1. Create case and select a versioned application template.
2. Upload documents.
3. Validate file type/signature, size, page count, malware status, and hash.
4. Inventory and classify documents/pages.
5. OCR and extract typed fields with page-level provenance.
6. Run deterministic required-document, date, field, and cross-document checks.
7. Show findings with source document/version/page, evidence, rule version, and suggested action.
8. Reviewer confirms, dismisses, or requests external verification.
9. Request corrections and review replacement versions.
10. Generate versioned report and audit history.

## Required capabilities
Authentication; tenant isolation; RBAC and object-level authorization; case/template lifecycle; secure upload and immutable versioning; asynchronous processing; classification/OCR/extraction; deterministic rules; evidence-linked review; correction requests; reports; audit; observability.

## Non-goals
Autonomous approval/rejection; official issuing-authority authentication without an authorized integration; definitive forgery detection; cross-customer model training by default; asylum adjudication/legal advice; broad multi-sector workflow builder before validated demand.

## Human oversight
Distinguish extracted value, normalized value, automated rule result, model suggestion, human-confirmed decision, and externally verified result. Never collapse these into “AI verified”.

## Success measures
Establish baseline with pilot users. Measure review time, actionable-finding precision, missed critical issue rate, correction cycles, processing completion/failure, reviewer overrides, repeat usage, paid conversion. Do not invent targets before baseline.
