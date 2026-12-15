# Agent Execution Checklist

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

## 16. Agent execution checklist

```text
[ ] Read repository instructions
[ ] Verify repository, branch, and safe working tree
[ ] Fetch and fast-forward main
[ ] Verify main health
[ ] Find or create issue with required authorization
[ ] Confirm acceptance criteria
[ ] Create issue-scoped branch
[ ] Define tests
[ ] Observe meaningful failure
[ ] Implement smallest correct change
[ ] Refactor and rerun tests
[ ] Review diff and security implications
[ ] Push and open PR with required authorization
[ ] Agents must continue to work in parallel while CI/CD does its job — start the next independent issue (§20), never idle waiting for checks
[ ] Resolve review and CI failures
[ ] Synchronize or use merge queue as configured
[ ] Obtain merge authorization
[ ] Merge to main
[ ] Verify the post-merge Deploy run and applicable CD
[ ] Verify the feature works end-to-end (§17)
[ ] Confirm §18/§19 regression coverage (pins bite-proofed; detection covers the changed surface; fix + coverage where a defect was fixed)
[ ] Update issue and completion evidence
[ ] Synchronize local main
[ ] Only now begin the next dependent issue (independent issues already started in parallel under §20)
```
