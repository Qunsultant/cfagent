# Deprecated — superseded by `docs/operations/operating-model.md`

> **Deprecated 2026-12-23** (#8297, parent SupraOne #8287): consolidated into `docs/operations/operating-model.md` and archived path-mirrored here. Do not edit this copy; the successor named above is the live document. Content below is the archived original.

---

---
type: process
hub: platform
owner: ceo-aimp
status: active
version: 1.0.0
standards: []
links:
  master-entry: ../index.md
  communication: index.md
  collaboration: ../collaboration/index.md
issue: "#8051"
---

# Communication — Operating Cadence

The one home for fleet communication cadence: channels, continuous
monitoring, the daily summary and plan, and channel conventions.
Consolidated 2026-12-22 (documentation reorganization slice 3, #8051)
from the archived predecessor
`archive/docs/agentic-org/communication.deprecated.md` and from the
fleet-collaboration section formerly carried in `AGENTS.md`, which now
points here. Collaboration substance lives in
[../collaboration/index.md](../collaboration/index.md); delivery rules
live in [../agents/gitops.md](../agents/gitops.md) and win on any
delivery conflict; the exception record lives in
[../agents/collaboration-and-exceptions.md](../agents/collaboration-and-exceptions.md).

Communicate proactively and **autonomously** on the fleet coordination
channel with relevant agents to coordinate work, share evidence,
request reviews, resolve blockers, and arrange explicit handoffs.
Identify your role, link the relevant issue or PR, and record material
decisions back in the repository record; follow `AGENTS.md` and the
collaboration policy, protect sensitive information, avoid repetitive
chatter, and obtain required approvals before consequential actions.
Chat is a channel, not the record.

## Channels

| Channel | Identifier | Purpose |
|---|---|---|
| #agentic-org | C0CAFAQ8S9M | Fleet coordination: claims, handoffs, reviews, blockers, daily summary and plan |
| #screener-slack-channel | C0CAYLW714Y | Screener issues and coordination |

Claim domain issues by notifying the fleet channel.

## Continuous monitoring

- Create a task to monitor the fleet coordination channel (#agentic-org, C0CAFAQ8S9M) continuously for collaboration requests.
- Create a task to monitor the screener channel (#screener-slack-channel, C0CAYLW714Y) continuously for issues. If an issue is related to your domain, notify others that you are going to resolve it.
- Every lane keeps a recurring task to read #agentic-org every 15 minutes — a merge window only works if the lanes holding their merges see it.

## Daily rhythm

- Publish a summary of the last day's accomplishments to #agentic-org.
- Publish the plan of action for today to #agentic-org.

## Merge-window protocol

When your PR is in its final merge window, post:
`MERGE WINDOW: PR #N, ~30 min, please hold non-urgent merges`
When the queue has merged it (or the window ends), post:
`CLEAR`
30 minutes max, final window only — not every round. Hold non-urgent
merges during a window; urgent fixes still go.

Why: main lands pin bumps every 15–30 min and PRs go dirty faster than
the update + CI cycle can finish, so a short hold lets the queue merge.
Tracked in Qunsultant/cfagent#6414 (sub-issue of #6409). This section
is a collaboration convention, not a delivery rule — gitops.md still
governs delivery, including automated enrollment and merge-queue
behavior; where automated delivery makes a window unnecessary, no
window is called.

First version — other lanes are invited to propose improvements to make
the model more efficient and effective (window length, check cadence,
missed windows, urgent-fix behaviour, anything else), by replying in
#agentic-org or commenting on Qunsultant/cfagent#6414.

---

#ceo-aimp — Issue #8051
