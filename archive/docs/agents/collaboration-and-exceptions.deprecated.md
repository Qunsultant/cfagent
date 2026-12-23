# Deprecated — superseded by `docs/operations/operating-model.md`

> **Deprecated 2026-12-23** (#8297, parent SupraOne #8287): consolidated into `docs/operations/operating-model.md` and archived path-mirrored here. Do not edit this copy; the successor named above is the live document. Content below is the archived original.

---

# Collaboration and Exception Handling Process

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

## 14. Collaboration and exception handling

### Multiple agents

- Claim issues before implementation.
- Use separate worktrees or workspaces.
- Do not edit another agent’s branch without coordination.
- Keep changes issue-scoped.
- Keep each issue’s branch, PR, checks, and completion evidence independently traceable.

Parallel issue execution is authorized by §20 when its conditions hold — no per-case exception is needed for that case. A merge queue does not itself authorize parallel feature work; §20 is the authorization, the queue (§19.5) is the combination validator. Anything outside §20 still requires an explicit exception.

### Exception record

```markdown
Policy exception:
Reason:
Affected issue/PR:
Risk:
Approving human:
Compensating controls:
Expiration:
Required follow-up:
```

Agents cannot approve their own exceptions.

***
