# Process Decisions Recording

> Process document under the master index [`process-index.md`](process-index.md) (#7724). Moved verbatim from `gitops.md`; gitops keeps a pointer. This document wins its own domain; gitops wins GitHub-delivery conflicts.

## 23. Process decisions are recorded in the repository, not in chat

Chat, agent memory files, and issue threads are working notes, not
the record. A decision about how work is done is not recorded until
it lands in a repository document. An agent's local memory is a
working cache that points at repository documents; it is never a
parallel record, and where the two disagree, the repository document
wins.

### What counts

A process decision is any owner or lane decision that changes how
future work is done: sequencing, reuse (which system a capability
rides on), scope (what a slice does and does not touch), alignment
between lanes or tracks, defaults and thresholds, and changes to
this delivery policy itself. Routine slices, bug fixes, and
configuration changes with no process consequence do not count —
the same carve-out as the §5 architecture-decision rule.

### Where it lands

- A decision that is hard to reverse or cross-cutting — including
  a process decision that meets that bar — lands as an ADR under
  the §5 rule (`docs/architecture/adr/`, one file, Status /
  Context / Decision / Consequences / Alternatives considered,
  superseded never rewritten). The consolidated #1819 process doc
  is an index and a synthesis, not a decision record: it links to
  ADRs and process docs, it does not replace them.
- A delivery-process rule lands in this document. A security-process
  rule lands in `docs/architecture/domains/security/`. A program-scan record
  lands in `docs/compliance/`.
- The PR body and the §15 report are pointers to the record, not a
  second record (§9 principle): they name the document and the
  commit, they do not restate the decision.

### When it lands

In the same PR when the decision rides a code slice; as a
standalone doc PR before the originating issue closes when it does
not. An issue whose thread contains a process decision is not Done
with the decision still only in chat or in an agent's notes.

### Templates

- §9 PR checklist gains: `- [ ] Process documentation impact:
  none / updated <file> (<commit>)`.
- §15 completion report gains a `Process docs updated:` field
  (file + commit, or `none` with the reason).

### Enforcement

- The Policy Gate (§22) fails any PR whose body lacks the §9
  process-documentation checklist line. The gate checks presence
  of the field, not the quality of the decision — a script cannot
  judge whether a decision was correctly recorded, and this
  section does not pretend otherwise. (The Main Audit job that used
  to flag, as a read-only `[audit]` issue, any issue closed in its
  window whose §15 report lacked the `Process docs updated:` field
  was retired with the workflow's deprecation in #7096; the Policy
  Gate is the remaining enforcement.) The label and the §15 field —
  both agent-applied — are the detection mechanism, not thread reading.
- Out of scope for this section: chat-scraping watchers (the
  cancelled 2026-10-22 watchers are not rebuilt for this), a new
  scheduler, and any new merge path. Aggregation over records
  that already exist in the repository may ride ScheduledAgent;
  origination from chat cannot, and this section does not claim
  it.

***
