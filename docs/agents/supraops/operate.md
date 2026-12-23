# SupraOps — operate

Moved from docs/agents/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

## 13. Workflow and supply-chain security

Repository policy SHOULD require:

- Minimal workflow token permissions.
- Approved third-party actions.
- Full commit-SHA pinning for external actions where compatible.
- Dependency update automation.
- Short-lived deployment identity where supported.
- Protected deployment environments.
- Restricted secret access.
- Artifact retention and integrity controls.

Agents MUST NOT:

- Execute untrusted PR code with privileged secrets.
- Treat branch names or PR titles as safe shell input.
- Expose tokens in logs.
- Copy production secrets into local fixtures.
- Modify CI to hide security findings.
- Grant broad token permissions merely to make a job pass.

Workflow changes are security-sensitive and require appropriate review.

***

## 14. Collaboration and exception handling

Collaboration substance lives in
[`../../collaboration/`](../../operations/operating-model.md) (operating
model); channel cadence in
[`../../communication/`](../../operations/operating-model.md). Claiming,
parallel streams, and the exception record moved to
[`../../operations/operating-model.md`](../../operations/operating-model.md)
under #7724 — process document indexed in
[`../process-index.md`](../process-index.md). This section is a pointer
only; those documents govern their domains.

## 16. Agent execution checklist

Moved to [`agent-execution-checklist.md`](agent-execution-checklist.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

## 21. Lane labels (issue #1360)

Every issue and PR carries its lane label, so lane ownership is filterable,
not just visible in prose.

- Scheme: `lane:<agent-id>`. Current labels: `lane:ceo-aimp`,
  `lane:ciso-bhdm`, `lane:caio-quns`, `lane:cpo-dhmp`, `lane:cdo-mha7`,
  `lane:cto-mbshr`, `lane:coo-spr9`. Finance has no lane agent ID on record;
  no finance label exists until one does. A new lane gets its label by the
  mechanism below — never by inventing a name for an agent that has none.
- At creation: the creating agent applies its lane label to the issue or PR,
  alongside the `## Agent #` hashtag (the hashtag stays the human-readable
  attribution; the label is the filterable one). The hashtag rule is not
  replaced by labels.
- Mechanics: labels are applied with the issue-update call's labels
  parameter. Applying a name that does not exist yet auto-creates the label
  (default grey, no description) — there is no separate label-creation step.
  A label update MUST preserve existing labels: always pass the existing
  label set plus the lane label, never the lane label alone, or topic labels
  (`bug`, `security`, `epic`, ...) are wiped.
- Backfill rule: the lane signal is the first `Agent #` hashtag in the
  issue/PR body, matched case-insensitively against known agent IDs. No
  hashtag in the body → the item stays unlabeled; never guess a lane from
  title, author, or topic. Tags matching no known lane agent (`autoclaw`,
  `muse-cpo-dhmp`, `muse`) stay unlabeled.
- PRs are labeled exactly like issues (same issue-update path). A PR's lane
  label is its author's lane, not its reviewer's.
- Backfill record (2026-10-24): 311 of 1,358 items carried a body hashtag
  and were labeled; 1,047 stay unlabeled by this rule, not by omission.

## 23. Process decisions are recorded in the repository, not in chat

Moved to [`process-decisions.md`](process-decisions.md) under #7724 — process document indexed in [`process-index.md`](process-index.md). This section is a pointer only; the process document governs.

