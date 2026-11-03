You are the lead engineer auditing an existing, partially implemented AI Document Review Platform. Read root `CLAUDE.md` and relevant `docs/` first.

TASK: READ-ONLY audit. Do not edit application code, config, dependencies, migrations, or tests.

1. Inspect Git status/branch; preserve uncommitted work.
2. Map repository, actual frontend/backend entry points, dependencies, config, schema/migrations, routes, services, AI/OCR, jobs, tests, CI, containers, deployment.
3. Run safe, non-destructive baseline checks discoverable from repository. Record exact commands/results. Never migrate a shared/production DB.
4. Trace case creation → upload → processing → review → report. Mark implemented/partial/missing/broken/unverified.
5. Assess tenant isolation, object authorization, upload/download, secrets, logs, retention/deletion, provider data flow, prompt injection, job authorization.
6. Identify duplicate/dead code and working components to preserve.
7. Compare actual behavior with target docs; documentation alone is not proof of implementation.
8. Create/update `docs/implementation/REPOSITORY_AUDIT.md` from template and `IMPLEMENTATION_BACKLOG.md` with evidence-backed bounded tasks.
9. Propose phases, dependencies, risks, acceptance tests, rollback.

Do not invent files/routes/models/commands/metrics. Do not recommend a rewrite without proving incremental repair is not viable. Finish with working components, incomplete areas, top blockers, and the safest next slice.
