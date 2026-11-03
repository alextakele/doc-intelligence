# AI Document Review Platform — Claude Code Pack

Designed for an existing, partially implemented repository. The repository is the source of truth; these files define the target state, not permission to rebuild.

## Use
1. Merge this pack into the repository root. Review existing `CLAUDE.md`, `docs/`, and `.claude/` before merging.
2. Start Claude Code from the repository root.
3. Paste `prompts/01_REPOSITORY_AUDIT.md` first. This is read-only.
4. Review `docs/implementation/REPOSITORY_AUDIT.md` and `IMPLEMENTATION_BACKLOG.md`.
5. Approve one bounded backlog item, then use `prompts/02_IMPLEMENTATION_EXECUTION.md`.
6. Run security and release reviews before deployment.

Use a clean Git branch. Never provide real applicant documents, credentials, or secrets to Claude. Use synthetic or explicitly approved/de-identified fixtures. Production readiness requires evidence, not a successful build alone.
