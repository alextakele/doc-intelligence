# Implementation Backlog

Populated from repository evidence on 2026-11-03. See `REPOSITORY_AUDIT.md` for method and baseline.

Statuses: Implemented, Partial, Missing, Broken, Unverified. Priorities: P0 release blocker, P1 MVP-critical, P2 important, P3 later.

---

## Status update — 2026-11-16

Evidence-backed changes since the 2026-11-03 baseline. Original tables below are retained as the audit record; this section is authoritative for current status.

| ID | Capability | Status now | Evidence (2026-11-16) |
|---|---|---|---|
| GIT-001 | Version control | **Implemented** | Repository on branch `fix/backend-build`, 4 commits |
| SEC-005 | `.env` ignored | **Implemented** | `.gitignore` ignores `.env*` except `.env.example`; `git status` shows no env file |
| BUILD-001 | Backend build | **Implemented** | `npx tsc --noEmit` in `backend/` → exit 0 |
| SEC-002 / AI-001 | Model key out of the browser | **Implemented** | `vite.config.ts` has no `define`; no browser code imports `@google/genai`; `grep -rlE "AIza\|generativelanguage\|GoogleGenAI" dist/` → no match after `npm run build`. **Key rotation still owed by the owner** (the key in `.env.local` shipped in earlier bundles). |
| SEC-001 | Tenant model | **Implemented** | `organizations`, `organization_members`; FastAPI resolves tenant from DB on every request (`platform/app/security.py`) |
| FILE-001 / SEC-004 | Secure upload, immutable originals, magic-byte validation | **Implemented** | `platform/app/storage.py`, `services/documents.py`; tests in `tests/test_api.py` |
| AUD-002 | Audit trail | **Implemented** | `platform/app/services/audit.py`; same-transaction writes; test `test_every_mutation_writes_an_audit_row` |
| API-001 | Frontend uses the API | **Implemented** | `services/platformApi.ts`; views `Cases`, `CaseDetail`, `ReviewInbox`, `Reports`, `Dashboard` read/write only the platform API. localStorage holds tokens and the cached user only. |
| RULE-001 | Deterministic engine integrated | **Implemented** | `POST /cases/{id}/runs` → findings with rule/template versions; UI "Run review" |
| EXT-001 | Extraction provenance | **Partial** | `extracted_fields` stores page and method; bbox/raw_span columns exist but no engine fills them (no OCR) |
| REV-001 | Reviewer decisions, correction requests | **Implemented** | `POST /findings/{id}/decision` with reason required for dismiss/correction; decision history endpoint; UI gated on `can_review` |
| RPT-001 | Versioned reports | **Implemented** | `platform/app/services/reports.py`; `POST/GET /cases/{id}/reports`, `GET /reports/{id}`; `tests/test_reports_api.py` proves version N is unchanged after version N+1 |
| REG-001 *(new)* | Registration creates a tenant | **Implemented** | `backend/src/services/auth.service.ts`: user + profile + organization + admin membership in one transaction; live probe: register → platform `/me` resolves organization and role `admin`. Previously the form's payload failed validation (`full_name` required, `users.full_name` column absent live) and the app fell back to a browser-only fake account. |
| SCHEMA-001 *(new)* | `database/schema.sql` applies on a fresh database | **Implemented** | Before: failed at view `case_summary` (`ap.first_name does not exist`). After: schema + migration apply on a scratch database and the column set matches the live database on all 16 code-touched tables (0 diffs); platform suite passes against that scratch database (102 passed). |
| OPS-003 | CI pipeline | **Implemented (unverified on GitHub)** | `.github/workflows/ci.yml`: frontend typecheck+build+bundle secret scan, backend tsc, platform tests on a fresh PostgreSQL 16 service. Recipe validated locally; not yet observed running on GitHub Actions. |
| TEST-001 | Tests for shipped code | **Partial** | Platform: 102 tests. Express: 0 tests (registration verified by live probe only). Frontend: 0 tests (typecheck + build only). |
| SEC-003 | RLS enforced | **Unchanged — Broken** | Application-layer tenant scoping is the control; RLS policies on legacy tables remain decorative |
| PIPE-001 | Async idempotent processing | **Partial** | Runs are idempotent and recorded, but execute synchronously in-request (deterministic rules are fast; OCR/model stages would need a queue) |
| OCR-001 / EVAL-001 | OCR benchmark, measured accuracy | **Missing** | No OCR engine installed; image and scanned-PDF uploads report this explicitly |
| OPS-001 | Monitoring, backup/restore, containers | **Missing** | No Dockerfile/compose; no backup procedure; health endpoints only |
| DATA-001 | Retention and deletion | **Missing** | — |
| D1 | Backend language | **Decided by practice** | Express keeps authentication; FastAPI owns the review domain; both validate the same JWT |
| D2 | Biometric verification | **Open** | `VerificationFlow.tsx`, `biometricVerificationService.ts`, `documentReviewService.ts`, `documentProcessingService.ts` retained on disk but **not routed** from `App.tsx`, so they are not in the bundle. Delete or re-scope once decided. |
| D4 | `metadata.json` branding | **Open** | Still "NIIS - AI Asylum Management" with camera/microphone permissions |

### Next bounded items (recommended order)

1. **OPS-001a — Containers and compose.** Dockerfiles for the three tiers plus PostgreSQL; `.env.example` per tier; readiness checks already exist (`/ready`).
2. **OPS-001b — Backup/restore drill** documented and rehearsed against the compose stack.
3. **TEST-002 — Express integration tests** for register/login/refresh and the organization membership invariant.
4. **OCR-001 — Benchmark harness** (Tesseract vs PaddleOCR) on a permissioned Amharic/English set before any engine is wired in.
5. **DATA-001 — Retention/deletion** covering object versions, derived rows and audit retention.

---

## Phase 0 — Recoverability and secret containment

No feature work. Every item is independent of the open owner decisions (D1–D3) and is a precondition for safe change.

| ID | Capability | Status | Evidence | Gap/risk | Priority | Bounded change | Acceptance test | Dependencies |
|---|---|---|---|---|---|---|---|---|
| GIT-001 | Version control | Missing | `git status` → `fatal: not a git repository` | No rollback for any later phase; all prior work unrecoverable | P0 | `git init`; add `.env*`, `dist`, `_archive` to `.gitignore`; commit baseline | `git log` shows baseline commit; `git status --short` clean; `git check-ignore .env` exits 0 | none |
| SEC-002 | Gemini key exposed in client bundle | Broken | `vite.config.ts` `define` inlines `VITE_GEMINI_API_KEY`; `services/documentProcessingService.ts:3` | Key is in shipped JS and must be treated as compromised | P0 | Rotate key; remove from Vite `define`; keep server-side only | `grep -r "AIza" dist/` returns nothing; app still functions via server proxy | GIT-001, AI-001 |
| BUILD-001 | Backend build | Broken | `npx tsc` in `backend/` → exit 2, 17 real errors (`auth.service.ts:77`, `documentProcessing.service.ts:220-251`) | `npm start` → `dist/server.js` cannot be produced cleanly; no deployable artifact | P0 | Fix 17 type errors; set `noEmitOnError: true` | `npx tsc` exit 0; `node dist/server.js` serves `/health` 200 | GIT-001 |
| SEC-005 | `.env` not ignored | Broken | `.gitignore` has no `env` entry; `backend/.env` holds 58 values incl. DB password | Secrets would be committed on first `git init` | P0 | Add `.env*` to `.gitignore` before first commit | `git check-ignore -v backend/.env` matches | none (do before GIT-001 commit) |

---

## Phase 1 — Server-side persistence (the core gap)

Blocked on decision **D1** (backend language). The tasks below are written against the existing Express backend; if FastAPI is chosen they transfer but the estimates do not.

| ID | Capability | Status | Evidence | Gap/risk | Priority | Bounded change | Acceptance test | Dependencies |
|---|---|---|---|---|---|---|---|---|
| SEC-001 | Tenant model and scoping | Missing | No `organization`/`tenant` column in `database/schema.sql`; frontend `User.orgName` has no server counterpart | Cannot onboard a second customer safely | P0 | Add `organizations` table + `users.organization_id` FK; scope every case/document query | Two orgs seeded; user A receives 404 (not 403) for org B's case id | GIT-001, BUILD-001 |
| SEC-003 | RLS actually enforced | Broken | RLS on 4 tables, 4 policies; `app.current_user_id` never set (no grep match in `backend/src/`); connects as `postgres` superuser → 8 rows visible with no session var | Defence-in-depth that enforces nothing; false assurance in a security review | P0 | Create non-superuser app role; `SET LOCAL app.current_user_id` per request in the pool wrapper | Integration test: query as user A returns 0 of user B's rows with app-layer checks disabled | SEC-001 |
| FILE-001 | Secure upload + immutable originals | Missing | `documents` table 0 rows; `document.routes.ts` has no upload endpoint; files held as base64 in `localStorage` (`workspaceStore.ts:48`) | The product does not persist its own work; identity documents sit in one browser profile | P0 | `POST /documents` with multipart; magic-byte validation; SHA-256 hash; store original immutably; row per document | Upload a PDF → row in `documents`, file in object storage, hash recorded, original byte-identical on retrieval | SEC-001, OPS-002 |
| OPS-002 | Object storage | Missing | `UPLOAD_DIR=./uploads` only; `CLAUDE.md` requires S3-compatible/MinIO | DB blobs or local disk will not survive deployment | P1 | MinIO via compose; signed, authorization-checked retrieval | File retrievable only by an authorized member of the owning tenant | SEC-001 |
| API-001 | Frontend uses the API | Missing | 0 occurrences of `fetch(`/`apiService` across `workspaceStore.ts`, `documentReviewService.ts`, `ReviewInbox.tsx`, `Documents.tsx`, `Reports.tsx` | Backend serves auth only; no sharing, no durability | P0 | Point `documentReviewService` at the new endpoints; keep localStorage as cache only | Upload in browser A is visible to reviewer in browser B | FILE-001 |
| AUD-002 | Audit trail | Missing | `audit_logs` table exists, 0 rows, no writer found | `CLAUDE.md` and `docs/` §9 require a tamper-proof log of every view, edit, flag and decision | P0 | Append-only audit writer on case/document/finding/decision mutations | Every mutation produces an audit row with actor, tenant, object, timestamp, outcome | SEC-001 |

---

## Phase 2 — Integrate the deterministic engine

The highest-value existing asset is unreachable from the product. This phase connects it.

| ID | Capability | Status | Evidence | Gap/risk | Priority | Bounded change | Acceptance test | Dependencies |
|---|---|---|---|---|---|---|---|---|
| RULE-001 | Versioned deterministic validation | Implemented, **not integrated** | `platform/app/pipeline/rules.py`, `templates/visa_pack.yaml` (5 docs, 7 rules); 22 tests pass; no `main.py`, no caller | Working, tested engine delivering zero product value | P1 | Expose the engine behind an endpoint and call it after extraction; persist findings | Uploading the visa pack produces stored findings with rule id + version and evidence | FILE-001, D1 |
| EXT-001 | Extraction provenance | Partial | `extractIdentityData`/`extractBusinessDocument` return values; page/bbox never stored | Findings cannot cite where a value came from, breaking the §5.3 contract | P1 | Persist `extracted_fields` with page, bbox, raw value, normalized value, confidence | A finding links to the page and region of each compared value | FILE-001 |
| REV-001 | Human review and correction requests | Partial | `ReviewInbox.tsx` exists; `humanDecision: 'pending'` client-side only | No reviewer record; no correction workflow | P1 | `reviewer_decisions` + `correction_requests` tables and endpoints; confirm/dismiss/request-correction | Decisions survive reload and are visible to a second reviewer; each writes an audit row | API-001, AUD-002 |
| RPT-001 | Versioned reports | Missing | `Reports.tsx` renders from localStorage; no `reports` table | No exportable, versioned output — the deliverable the customer pays for | P2 | `reports` table; immutable version per generation; export | Two generations produce two retained versions with distinct ids | REV-001 |

---

## Phase 3 — Pipeline quality (evidence before claims)

| ID | Capability | Status | Evidence | Gap/risk | Priority | Bounded change | Acceptance test | Dependencies |
|---|---|---|---|---|---|---|---|---|
| OCR-001 | OCR benchmark and selection | Missing | No `tesseract`/`pytesseract`/`paddle` in any manifest; text currently a side effect of Gemini vision | `CLAUDE.md` forbids selecting an engine without benchmarking on representative Ethiopian documents | P1 | Benchmark harness: CER/WER by language on a held-out permissioned set | Report comparing ≥2 engines on Amharic and English with per-condition numbers | Lawful sample documents |
| PIPE-001 | Idempotent async processing | Missing | Processing runs synchronously in-request; `@types/bull` is a type-only devDependency | OCR/model latency blocks web requests; retries unsafe | P1 | Queue with idempotency keys and the §17.10 state machine | Re-running a job for the same document creates no duplicate findings | FILE-001 |
| AI-001 | Server-side model calls | Partial | 4 Gemini call sites in browser code (`documentProcessingService.ts`) | Key exposure (SEC-002); no tenant policy control; no cost/latency logging | P0 | Move all model calls behind the backend; log provider, model, purpose, latency — never document content | No model call originates from the browser; provider metadata logged without PII | BUILD-001 |
| EVAL-001 | Measured accuracy | Missing | No metric measured anywhere in the repository | `CLAUDE.md` rule 6 forbids claiming a feature works without evidence | P1 | Fixed held-out test set per document type; classification and field-extraction metrics | Published numbers with date and dataset version | OCR-001 |

---

## Phase 4 — Operations and release readiness

| ID | Capability | Status | Evidence | Gap/risk | Priority | Bounded change | Acceptance test | Dependencies |
|---|---|---|---|---|---|---|---|---|
| TEST-001 | Automated tests for shipped code | Missing | `npx jest --listTests` → 0 files; only `platform/` has tests (54) | The product that ships has no tests | P0 | Integration tests for auth, upload, authorization, findings | CI runs them; cross-tenant access test fails loudly on regression | GIT-001 |
| OPS-001 | Monitoring, backup, restore, runbook | Missing | No CI, no Dockerfile, no compose, no backup procedure | Cannot deploy or recover | P0 | Compose stack; documented restore drill; health/metrics | Restore from backup into a clean environment reproduces current state | GIT-001 |
| OPS-003 | CI pipeline | Missing | No `.github/workflows` | Regressions reach main unnoticed | P1 | CI running typecheck, build and tests on both tiers | Red build blocks merge | TEST-001 |
| DATA-001 | Retention and deletion | Missing | No retention rule implemented | Required by Proclamation 1321/2024 (confirm with counsel) | P2 | Per-template retention; hard-delete path | Expired case purges originals and derivatives; audit retains the event | AUD-002 |
| SEC-004 | Upload safety | Partial | MIME-string check only (`documentReviewService.ts:79`) | Spoofed type / malicious payload | P2 | Server-side magic-byte, size and page-count checks | Renamed executable is rejected | FILE-001 |

---

## Items to close by decision, not code

| ID | Item | Evidence | Decision needed |
|---|---|---|---|
| D1 | Backend language | `CLAUDE.md` says preserve "Python/FastAPI backend where present and working"; the working backend is Express/TypeScript (3,377 LoC, auth verified), `platform/` FastAPI is library-only with no `main.py` | Keep Express and call `platform/` over HTTP, or port to FastAPI. **Blocks Phase 1 and 2.** |
| D2 | Biometric verification | `services/biometricVerificationService.ts` + `VerificationFlow.tsx` implemented and routed in `App.tsx`; `docs/` §2.4 explicitly defers face recognition and liveness | Remove the route, or retain with a documented lawful basis and safeguards |
| D3 | Local-first vs server-first | 0 API calls in the review flow; `documents` 0 rows | Confirm whether localStorage is a deliberate prototype stage |
| D4 | `metadata.json` branding | Still reads "NIIS - AI Asylum Management"; declares `camera`/`microphone` permissions used by `VerificationPage` | Rebrand; depends on D2 |

---

## Recommended sequence

```
Phase 0  GIT-001 → SEC-005 → BUILD-001 → SEC-002        (no decisions needed)
   ↓
D1 decision
   ↓
Phase 1  SEC-001 → SEC-003 → OPS-002 → FILE-001 → API-001 → AUD-002
   ↓
Phase 2  EXT-001 → RULE-001 → REV-001 → RPT-001
   ↓
Phase 3  AI-001 (pull earlier if key rotation demands) → PIPE-001 → OCR-001 → EVAL-001
   ↓
Phase 4  TEST-001 (start in Phase 0) → OPS-001 → OPS-003 → DATA-001 → SEC-004
```

**Rollback posture:** nothing in Phase 1 onward should begin until GIT-001 is done, because there is currently no way to undo a bad change.

**Risk concentrated in Phase 1:** it changes the data model and the persistence story simultaneously. Sequence SEC-001 before FILE-001 so the tenant column exists before documents reference it, avoiding a second migration over live rows.
