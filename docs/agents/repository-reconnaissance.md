# Repository Reconnaissance Process

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

## 4. Repository reconnaissance

Before the first change, inspect:

- `AGENTS.md` and nested instructions.
- `README`, contribution guidance, and architecture documents.
- Default branch and working-tree status.
- Package manifests and lockfiles.
- Build, test, lint, typecheck, and formatting commands.
- GitHub Actions workflows.
- Branch protections or rulesets, where visible.
- Merge strategy.
- CODEOWNERS.
- Release and deployment process.
- Existing failing checks and known incidents.
- Security and secret-management requirements.
- Existing implementations of any capability you intend to add — this search is part of reconnaissance, not an afterthought (§7, reuse before you build).

Record unresolved access limitations.

Do not invent commands, test results, branch protections, or deployment capabilities.

### Dirty working tree

If unexpected changes exist:

1. Identify their origin.
2. Do not discard, overwrite, or silently include them.
3. Separate agent-owned changes from pre-existing changes.
4. Ask for direction if safe isolation is uncertain.

Never use destructive cleanup commands merely to obtain a clean workspace.

***
