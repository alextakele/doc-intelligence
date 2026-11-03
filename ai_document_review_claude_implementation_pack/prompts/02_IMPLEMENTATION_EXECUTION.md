Use only after the owner approves a bounded backlog item.

Read `CLAUDE.md`, relevant specs, audit, backlog, and affected code/tests. Check Git status. Before editing, state behavior, scope/files, dependencies, security/privacy impact, migration impact, tests, and rollback. If destructive migration or conflict with existing behavior is needed, stop and explain.

Implement the smallest complete vertical slice. Preserve working code/contracts. Add tests; never weaken/delete tests to pass. Validate inputs and enforce authorization server-side. Preserve tenant boundaries across requests/jobs/storage/exports. Make jobs idempotent; keep originals immutable and provenance intact. LLM output stays schema-constrained and non-authoritative. Avoid unnecessary dependencies and unrelated cleanup. Never use real applicant data/secrets.

After editing, run targeted then relevant broader checks. Inspect diff for accidental changes, secrets, PII, debug code, unrelated formatting. Update docs/backlog. Report files, behavior, exact commands/results, migration/deployment steps, risks, limitations, and next item. Do not claim unrun checks passed.
