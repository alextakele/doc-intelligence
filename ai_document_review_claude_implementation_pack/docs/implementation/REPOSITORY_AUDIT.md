# Repository Audit

**Date:** 2026-11-03
**Scope:** `C:\Users\alex\Documents\Back Projects\niis_mgt`
**Method:** Read-only inspection plus non-destructive baseline commands. No application code, config, dependencies, migrations or tests were modified.

> **Disclosure.** Running the documented backend build (`npx tsc`) emitted into `backend/dist/` despite failing, because the project does not set `noEmitOnError`. A build artifact was therefore overwritten. No source file was changed. This is recorded here rather than silently ignored.

---

## Repository identity

| Item | Finding |
|---|---|
| Branch / Git status | **No Git repository.** `git status` → `fatal: not a git repository`. |
| Languages / frameworks | TypeScript + React 19 (Vite 6) frontend; TypeScript + Express 4 backend; Python 3.13 (FastAPI deps installed) in `platform/` |
| Package managers / lockfiles | npm. `package-lock.json` (root), `backend/package-lock.json`. `platform/requirements.txt` has **no lockfile**. |
| Runtime versions | Node v20.20.0, npm 10.8.2, Python 3.13.7, PostgreSQL (database `SmartAI`) |
| Entry points | Frontend `index.tsx` → `App.tsx`; backend `backend/src/server.ts` (dev via `tsx`); `platform/` has **no entry point** (`app/main.py` absent) |

**Consequence of no Git:** `CLAUDE.md` rule 1 ("Inspect Git status… preserve uncommitted work") cannot be satisfied, and rule 5's rollback requirement has no mechanism. Every change made so far is unrecoverable. This is the single highest-leverage gap in the repository.

---

## Module map

| Area | Actual path | Responsibility | Status / evidence |
|---|---|---|---|
| Frontend shell | `App.tsx` | 5-page flat route map: `dashboard`, `documents`, `review`, `verification`, `reports` | **Implemented.** No role switch; all users see all pages. |
| Frontend views | `views/` (7 files) | Dashboard, Documents, ReviewInbox, Reports, Login, Register, VerificationPage | **Implemented** (UI only) |
| Frontend state | `services/workspaceStore.ts` | Persistence layer | **Implemented but browser-only** — `localStorage.setItem` at line 48 |
| Review logic | `services/documentReviewService.ts` | Upload, classify, review orchestration | **Partial** — runs client-side, no server persistence |
| AI calls | `services/documentProcessingService.ts` | Gemini vision extraction, fraud, review | **Partial** — 4 call sites, no OCR engine |
| Identity verification | `services/biometricVerificationService.ts`, `components/VerificationFlow.tsx` | Face match + liveness | **Implemented but out of scope** — deferred by `docs/` §2.4 |
| Backend API | `backend/src/` (3,377 LoC) | Express REST API | **Partial** — see routes below |
| Deterministic rules | `platform/app/pipeline/`, `platform/app/templates/` | Calendar, name matching, rules engine | **Implemented + tested**, but **not integrated** (no API, no caller) |
| Database | `database/schema.sql` | 24 tables | **Implemented** (schema), **largely unused** (data) |
| Archived | `_archive/` (183 files) | Previous NIIS application | Dead code, retained deliberately |

---

## Existing capabilities

| Capability | Status | Evidence | Gap |
|---|---|---|---|
| Authentication (register/login/refresh/logout/me) | **Implemented** | `backend/src/routes/auth.routes.ts`; live login returns JWT; `users.last_login_at` updated `2026-11-02T12:53:46Z`; `refresh_tokens` 70 rows | Password policy min 6 server-side vs 8 client-side |
| Object authorization on cases | **Implemented** | `case.controller.ts:114-117, 167-170, 229-230` role+ownership checks; `case.model.ts:105-111` filters by role | Per-user only; no tenant scope |
| Row-level security | **Broken** | RLS enabled on 4 tables, 4 policies defined; backend **never** sets `app.current_user_id` (grep: no match in `backend/src/`); connects as `postgres` (superuser, table owner) → **8 rows returned with no session var set** | Policies are decorative; app-layer checks are the only control |
| Case CRUD API | **Implemented** | `case.routes.ts` 7 endpoints, all behind `router.use(authenticate)` | Not called by current frontend |
| Document upload (server) | **Missing** | `document.routes.ts` exposes `/extract`, `/batch-extract`, `/verify` only — no upload/store endpoint; `documents` table **0 rows** | No server-side document persistence |
| Document upload (client) | **Partial** | `documentReviewService.ts:77` accepts JPG/PNG/WebP/PDF ≤12 MB, base64 into localStorage | Not persisted server-side; localStorage quota risk |
| Classification | **Partial** | Gemini vision prompt; falls back to filename heuristic | No measured accuracy; no confidence routing to human queue |
| OCR | **Missing** | No `tesseract`, `pytesseract`, `paddle` in any manifest | `CLAUDE.md` requires benchmark-before-selection; none performed |
| Extraction | **Partial** | `extractIdentityData`, `extractBusinessDocument` | No page/bbox provenance persisted |
| Normalization (Ethiopian calendar, Amharic names) | **Implemented + tested** | `platform/app/pipeline/normalize.py`; 32 tests; 11,322-day exhaustive round-trip, 0 errors | Not reachable from the running app |
| Deterministic rules | **Implemented + tested** | `platform/app/pipeline/rules.py`, `templates/visa_pack.yaml` (5 docs, 7 rules); 22 tests | Not reachable from the running app |
| RAG / pgvector | **Missing** | `rag_documents` table exists, **0 rows**; no `pgvector` dependency | — |
| Human review / correction requests | **Partial** | `ReviewInbox.tsx` exists; `humanDecision: 'pending'` field | No server record; no correction-request workflow |
| Versioned reports | **Missing** | `Reports.tsx` renders from localStorage; no `reports` table | — |
| Audit trail | **Missing** | `audit_logs` table exists, **0 rows**; no writer found | `CLAUDE.md` + `docs/` §9 require tamper-proof audit |
| Background jobs / queue | **Missing** | `@types/bull` present as a type-only devDependency; no queue runtime | Processing is synchronous in-request |
| Object storage | **Missing** | `UPLOAD_DIR=./uploads` in `backend/.env`; schema has `documents.file_path TEXT` | `CLAUDE.md` requires S3/MinIO |
| Multi-tenancy | **Missing** | No `organization`/`tenant` column anywhere in `database/schema.sql`; frontend `User.orgName` has no server counterpart | P0 against `CLAUDE.md` |

---

## Data and persistence

- **Database:** PostgreSQL, database `SmartAI`. 24 tables present and reachable.
- **ORM:** None. Raw SQL via `pg` client (`backend/src/models/`).
- **Migrations:** `db:migrate` / `db:seed` / `db:reset` scripts declared in `backend/package.json`. `database/schema.sql` is the source of truth. No migration history table observed.
- **Tenant model:** **None.** Isolation is per-user via application code only.
- **File storage:** Local directory configured; in practice files live as base64 in browser `localStorage`.
- **Backup / restore:** **No procedure found.**
- **Retention / deletion:** **Not implemented.**

**Live row counts (read-only query):**

```
users            4
cases            8
documents        0
audit_logs       0
case_notes       0
ai_queries       0
rag_documents    0
```

The 8 cases are residue from the previous NIIS application. **No document has ever been persisted server-side.**

---

## API / frontend

**Backend routes (all verified present):**

| Route | Auth | Note |
|---|---|---|
| `POST /api/v1/auth/register` | public | |
| `POST /api/v1/auth/login` | public + `authLimiter` | 5 requests / 15 min |
| `POST /api/v1/auth/refresh`, `/logout` | public | |
| `GET /api/v1/auth/me` | `authenticate` | |
| `POST,GET,PUT,DELETE /api/v1/cases…` (7) | `router.use(authenticate)` | ownership enforced in controller |
| `POST /api/v1/documents/extract`, `/batch-extract`, `/verify` | `router.use(authenticate)` | no upload endpoint |
| `POST /api/v1/ai/query`, `GET /history`, `/stats` | `router.use(authenticate)` | |

**Frontend ↔ backend integration: effectively absent.** Grep for `fetch(` / `apiService` across `workspaceStore.ts`, `documentReviewService.ts`, `ReviewInbox.tsx`, `Documents.tsx`, `Reports.tsx` returns **0**. The backend currently serves **authentication only**.

---

## AI pipeline

| Stage | Reality |
|---|---|
| OCR | No OCR engine installed. Text comes from Gemini vision as a side effect of extraction. No benchmark, contradicting `CLAUDE.md`. |
| Classification | Gemini prompt; heuristic fallback. No confusion matrix, no low-confidence human queue. |
| Extraction | Gemini structured output. Provenance (page, bbox) not stored. |
| Normalization | Strong and tested, but in `platform/`, unreachable from the app. |
| Rules | Strong and tested, but in `platform/`, unreachable from the app. |
| RAG | Not implemented. |
| LLM provider | Google Gemini, called **directly from browser code**. |
| Evaluation | None. No metric is measured anywhere. |
| Human override | `humanDecision` field exists; not persisted server-side. |

**Model reference check:** `gemini-2.0-flash` was retired by the provider and returned `HTTP 404` for every call. References were updated to `gemini-2.5-flash` on 2026-11-02 (before this audit). Verified live: a PDF sent as `application/pdf` returns a correct reading; the same PDF sent as `image/jpeg` returns `HTTP 400 Unable to process input image`.

---

## Security findings

| # | Finding | Severity | Evidence | Recommended action |
|---|---|---|---|---|
| S1 | **RLS is decorative.** Enabled with policies, but the app connects as `postgres` (superuser + table owner) and never sets `app.current_user_id`. | **Critical** | grep: no `set_config`/`app.current_user` in `backend/src/`; `select count(*) from cases` → 8 rows with no session var | Create a non-superuser app role; set the session variable per request; add a test asserting cross-user reads return 0 |
| S2 | **Gemini API key shipped to the browser.** `VITE_GEMINI_API_KEY` is inlined into client JS by Vite. | **Critical** | `vite.config.ts` `define` block; `services/documentProcessingService.ts:3` | Move all model calls server-side; rotate the key; it must be treated as compromised |
| S3 | **No tenant model.** | **High** | No `organization_id` in `database/schema.sql` | Add tenant table + FK + server-side scoping before any second customer |
| S4 | **No audit trail.** | **High** | `audit_logs` 0 rows; no writer | Implement the §17.9 audit service |
| S5 | **`.env` not git-ignored.** | **High** | `.gitignore` has no `env` entry; `backend/.env` holds 58 values including DB password and API keys | Add `.env*` before `git init` |
| S6 | **Documents held in browser localStorage** as base64, including identity documents. | **High** | `workspaceStore.ts:48` | Move to server + object storage |
| S7 | DB connection uses superuser `postgres`. | **High** | `pg_user.usesuper = true` | Least-privilege role |
| S8 | Backend build fails, so the deploy path (`npm start` → `dist/`) cannot be produced cleanly. | **Medium** | `npx tsc` exit 2, 17 real errors | Fix types; add `noEmitOnError` |
| S9 | No upload malware/type verification beyond MIME string. | **Medium** | `documentReviewService.ts:79` | Server-side magic-byte + size + page-count validation |
| S10 | Prompt-injection exposure: document text is passed to the LLM with no untrusted-content boundary. | **Medium** | `documentProcessingService.ts` prompts | Treat extracted text strictly as data; constrain schema |

---

## Quality / operations

| Check | Command | Result |
|---|---|---|
| Frontend typecheck | `npx tsc --noEmit` | **exit 0**, 0 errors |
| Frontend build | `npm run build` | **Passes** (~5.7 s) |
| Backend typecheck/build | `npx tsc` (in `backend/`) | **exit 2** — 17 real errors + 8 unused-variable warnings |
| Backend tests | `npx jest --listTests` | **0 test files** (a `test` script exists; nothing to run) |
| Platform tests | `python -m pytest tests/ -q` | **54 passed** in 2.84 s |
| Lint | `npm run lint` (backend only) | Not run — would require dependency resolution |
| CI | — | **None.** No `.github/workflows`. |
| Containers | — | **None.** No Dockerfile or compose file. |
| Deployment | — | **None.** |
| Logs / metrics | `winston` configured | No metrics, no health beyond `/health` |

**Test coverage reality:** the only tests in the repository cover the `platform/` module, which is not wired into the running product. The shipped application has **zero** automated tests.

---

## Baseline

```
$ git status                          → fatal: not a git repository
$ node --version                      → v20.20.0
$ python --version                    → Python 3.13.7
$ npx tsc --noEmit            (root)  → exit 0,  0 errors
$ npm run build               (root)  → exit 0,  built in 5.67s
$ npx tsc                  (backend)  → exit 2, 25 diagnostics (17 real, 8 TS6133)
$ npx jest --listTests     (backend)  → 0 test files
$ pytest tests/ -q        (platform)  → 54 passed in 2.84s
$ psql: select count(*) from documents → 0
$ psql: RLS enforcement probe          → 8 rows visible with no app.current_user_id
```

No code was modified to make any baseline pass.

---

## Summary

### Working components to preserve

1. **`platform/` deterministic engine** — Ethiopian calendar converter (exhaustively verified over 11,322 consecutive days), Amharic/Latin name matcher, versioned YAML case templates, rules engine emitting evidence-linked findings. 54 tests. This is the most valuable asset in the repository and matches the target architecture closely.
2. **Authentication** — register/login/refresh/logout, JWT, bcrypt, rate limiting. Verified end to end against the live database.
3. **Case object authorization** — genuine role + ownership checks in `case.controller.ts`.
4. **Database schema** — 24 tables, sensible shape, already close to the §8.1 entity list.
5. **Frontend shell** — builds clean, typechecks clean, lazy-loaded routes.

### Partial / broken / missing

- **Broken:** RLS (S1); backend build (S8).
- **Partial:** classification, extraction, review UI, document upload (client-only).
- **Missing:** tenancy, audit trail, object storage, queue, OCR engine, RAG, versioned reports, correction-request workflow, server-side document persistence, CI, containers, deployment, backup/restore, retention.

### Top release blockers

1. **No version control.** No rollback for any subsequent phase.
2. **Secret exposure (S2).** The Gemini key is in shipped client JavaScript and must be rotated.
3. **The product does not persist its own work.** `documents` = 0 rows; everything lives in one browser's localStorage.
4. **RLS gives false assurance (S1).** It looks like defence-in-depth and enforces nothing.
5. **Backend cannot be built for deployment (S8).**

### Owner decisions required

| # | Decision |
|---|---|
| D1 | **Backend language.** `CLAUDE.md` states "preserve existing React/Next.js frontend and Python/FastAPI backend where present and working." The working backend is **Express/TypeScript**; the FastAPI code is library-only. Keep Express and integrate `platform/` over HTTP, or port auth/cases to FastAPI? This blocks all integration work. |
| D2 | **Biometric verification** is implemented and routed, but `docs/` §2.4 explicitly defers face recognition and liveness. Remove the route, or keep with a documented lawful basis? |
| D3 | **Local-first vs server-first.** Is the localStorage model a deliberate prototype stage, or an accident to correct now? |

### Safest next bounded phase

**Phase 0 — Make the work recoverable and stop the bleeding.** No feature work.

1. `git init`, add `.env*` to `.gitignore`, commit the current tree as a baseline.
2. Rotate the Gemini key; remove it from client bundles.
3. Fix the 17 backend type errors; set `noEmitOnError`; get `npm run build` green.

Rationale: every one of these is independent of decisions D1–D3, is reversible, and is a precondition for safely doing anything else. Phase 1 (server-side document persistence) should not start until a rollback point exists.

---

## Addendum — 2026-11-16 baseline and changes

Read-only checks re-run after the 2026-11-16 slice (frontend wired to the platform API, model key removed from the browser, registration creates a tenant, versioned reports, fresh-install schema, CI).

```
$ git status --short                  → branch fix/backend-build; working tree had the slice's changes uncommitted
$ npx tsc --noEmit            (root)  → exit 0
$ npm run build               (root)  → exit 0, built in 13.4s; dist/ contains no "AIza", "generativelanguage", "GoogleGenAI" or "esm.sh"
$ npx tsc --noEmit         (backend)  → exit 0
$ python -m pytest tests/ -q (platform, live DB)     → 102 passed
$ python -m pytest tests/ -q (platform, scratch DB built from database/schema.sql + 001 migration) → 102 passed
$ scratch-vs-live column diff on 16 code-touched tables → 0 differences
$ live probe: POST /auth/register (first_name/last_name/org_name) → 201; organization created; FastAPI GET /me → organization resolved, role admin, can_review true
$ live probe: case → upload passport.pdf (4 fields auto-extracted) → run (3 findings) → confirm → report v1 → list counts reflect decision
```

**Still not verified:** the React UI was exercised only through typecheck/build and the API it calls; no browser session was driven. GitHub Actions has not yet run the new workflow. Port 3000 was held by an unrelated `node.exe` (PID 12720) during the session, so Express was verified on port 3010.

**Schema drift resolved:** `database/schema.sql` previously declared `users.full_name NOT NULL` and lacked `user_profiles.first_name/last_name` and `users.mfa_*`, and failed to apply on a fresh database (view `case_summary` referenced `ap.first_name`). It now matches the live database for every table the code touches.

**Security posture change:** no model-provider call originates from the browser. The only external script source left in `index.html` is Google Fonts. The Gemini key that was previously inlined must be rotated by the owner; this repository cannot do that.
