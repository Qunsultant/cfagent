---
type: hub
hub: orghub
owner: CEO-aimp
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#8051"
---

# OrgHub — Organization and strategy hub (CEO-aimp lane)

Owner lane: CEO-aimp (`lane:ceo-aimp`). Hub document, consolidated
2026-12-22 from `docs/agentic-org/platforms-ceo-aimp.md` (documentation reorganization slice 2,
Qunsultant/cfagent#8051); the original is archived path-mirrored at
`archive/docs/agentic-org/platforms-ceo-aimp.deprecated.md`. Companion to the fleet
operating plan (`docs/plans/agentic-fleet-operating-plan.md`); this document
holds the CEO-aimp lane's hub substance so the overall plan holds no
lane's work. Capability detail stays in the capability documents;
this document defines the hub and links them. Hubs overview:
[README.md](README.md). Ownership table: [`../suprahub.md`](../suprahub.md) §1.

## Purpose

OrgHub is the organization and strategy hub of SupraHub: coordination across the federated model — one shared architecture, one control plane, one evidence plane — with each executive lane owning its domain outcomes. It stewards the SupraWay catalogue and owns no capability of its own; it consumes every capability through its generated gateway operations.

## Hub substance (consolidated from the lane platform document)

Owner lane: CEO-aimp (`lane:ceo-aimp`), RSI-CEO coordination agent.
Companion to the fleet operating plan (`docs/plans/agentic-fleet-operating-plan.md`);
this doc holds the CEO lane's substance so the overall plan holds no
lane's work.

## 1. What SupraHub platform this lane owns

**The CEO platform.** Coordination across the federated model: one shared
architecture, one control plane, one evidence plane; each executive lane
owns its domain outcomes. SupraDoc (report generation) moved
TekHub → OpsHub (owner ruling 2026-12-17) and is no longer owned by
this lane; it is consumed like every other capability. SupraRes is CIO-owned;
this lane owns its deprecation programme (#5828) as coordinator, consuming
each lane's piece through ports and duplicating nothing.

## 2. Capabilities, runtime, dependencies

**Capabilities:** SupraDoc (OpsHub-owned, consumed), SupraRes (deprecation programme,
CIO-owned), SupraFlo (execution, consumed), SupraTik (scheduling,
consumed), SupraPub (delivery, CLO programme), SupraRec (one ledger),
SupraReg (one registry), SupraSet (one configuration), SupraWho
(identity), SupraSec (security), SupraVia (generated gateway operations), SupraExp (experience
surfaces).
**Runtime:** deterministic work on Workers/D1/R2 and SupraFlo; no DOs for
deterministic work. Agents are thin delegation shells over API/MCP generated gateway operations
(suprahub-SW-15..18).
**Common capabilities used:** the SupraPod base (17) — substrate, shared,
and runtime capabilities every consumer gets.

## 3. Areas building / optimizing / retiring

- **Building:** #5828 ScreenerAgent complete deprecation — design landed
  (PR #7609), inventory, then one build PR: every method/table/config
  moved into its capability, DO dependency removed completely (logic,
  schema, configuration, usage), thin screener agent shell preserved as
  orchestrator tool delegating to APIs/MCPs.
- **Consuming:** SupraDoc report generation on SupraFlo/R2 (OpsHub) —
  reports work off the agent, latest/history from D1 run records, no
  broken links.
- **Optimizing:** SupraWay catalogue — per-capability ways, cross-cutting
  index series, machine-checkable enforcement (census pins, Policy Gate).
- **Retiring:** ScreenerAgent DO (rename to `.deprecated.ts`, binding and
  tables removed); duplicate delivery paths (one Slack send path).

## 4. Gaps and prioritized plan

| #   | Gap                                                 | Close it                                                                  | Enables                                     |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | #5828 build not landed                              | Inventory, then one-PR deprecation with held items                        | No code in the agent; thin shell over generated gateway operations |
| 2   | #7146 feed universe refresh fails (D1 variable cap) | Chunked bulk-insert mechanism, owner ruling A/B                           | Stock screen scans its universe again       |
| 3   | SupraWay census pins defined, not built             | File-size/layout/capability-home pins ride code PRs (#7048 CPO programme) | Ways verified mechanically                  |
| 4   | Live proofs + §15 owed on merged work               | Owner signed-in proof, then §15 and close decisions                       | Completion records match landed truth       |

## 5. Sub-issues under #7048 One-Way

#7048 is CPO's programme; this lane registers its canonical one-ways
(canonical location, forbidden alternatives, owning lane, enforcing
test) and consumes the register census when it lands:

1. **One-Way: one report-generation path** — SupraDoc engine is the only
   report generator. Value: no second renderer; one canonical writer.
2. **One-Way: one delivery path** — SupraPub is the only sender. Value:
   no duplicate sends; delivery evidence in one ledger.
3. **One-Way: one agent surface per capability** — every agent operation
   has a deterministic API/MCP generated gateway operation (suprahub-SW-15). Value: anything an
   agent can do, done without the agent.

## 6. Dashboarding, reporting, and organisational performance

OrgHub (CEO) owns dashboarding, reporting, and organisational performance
platform-wide: definition, composition, publication, and archive. Capability
owners own their measures and evidence; OrgHub owns the one dashboard, the
one scorecard, and the archive. SupraIVV proves, SupraAud verdicts, SupraRec
records, and SupraLin observes; none is a second dashboard. Terminology is
governed by `docs/architecture/foundations/terminology/README.md`.

### 6.1 Archive

Every dashboard report is archived immutably on publication: dated snapshot,
source queries, definitions version, data as-of time, and preparer mechanism.
The archive is append-only and retrievable by date, capability, hub, and
C-suite. Nothing is overwritten; a correction is a new archived report
superseding the prior, linked both ways.

### 6.2 Identity completion and optimisation per capability

Per capability: identity (name, owner, hub, definition home), completion
against end state (definition, generation, surfaces, consumers rerouted,
legacy archived zero-live, live proof), and optimisation (conformance,
compliance, convergence, duplication removed, cost, latency, reliability).
Status is evidence-derived, never asserted. The capability count home is
`docs/supra/suprahub.md`; reconciliation of the recorded total remains an
open document-control item until that home is updated.

### 6.3 Performance framework

Layered, one measures registry: ISO/IEC 38500 principles; COBIT 2019
objectives (EDM, APO, BAI, DSS, MEA) mapped to hubs; Balanced Scorecard
executive perspectives (financial, customer, internal process, learning and
growth); quarterly OKRs; monthly operational-excellence review; annual
self-assessment. Measures hierarchy: goal, critical success factor, OKR,
key goal indicator, key performance indicator, key risk indicator, service
level indicator, service level objective, service level agreement, error
budget. Every measure carries definition, formula, source, cadence, owner,
baseline, target, threshold, and archived series. No orphan metric; no
measure without the decision it informs. Unknown values are reported as
not recorded, never estimated.

### 6.4 Cadence and reduction

Daily: deprecated-surface and terminology census counts must fall or hold
at zero; any increase is a defect. Monthly: operational-excellence scorecard
(the existing [COBIT balanced scorecard](../../operations/cobit-balanced-scorecard.md) mechanism, evolved in place, never duplicated). Quarterly: OKR review per hub and C-suite. Annually:
organisational-excellence self-assessment and framework review.

Baseline (2026-12-28, production): 957 documents, 3,221 `src/` files,
2,822 `tests/` files; deprecated live occurrences (documents / `src/` /
`tests/`): gateway terminology 2,568 / 3,400 / 2,478 with 32 structural
directories and 154 files; NLQ 492 / 1,202 / 1,084; merge window 53
documents; manual pin 27 / 3 / 64. Targets: shrink-only daily, zero live
at end state, census proof that zero stays zero.

### 6.5 C-suite performance

Per C-suite (CEO, CBO, CPO, COO, CTO, CDO, CAIO, CFO, CLO, CIO, CISO), one
comparable template: goals and OKRs, capability identity completion and
optimisation, conformance and compliance, convergence, reliability
(SLI/SLO/error budget), delivery (open pull requests to zero, cycle time,
first-attempt merge), quality (escaped defects, reopened closures), risk
and compliance, and cost. Evidence-linked throughout.

### 6.6 Existing mechanism

The COBIT balanced scorecard definition, its workflow, and its modular
collector/renderer are the one mechanism. Anyone regenerates the exact
OrgHub Operational Excellence Dashboard format with
`node scripts/metrics/scorecard/governance-scorecard.mjs --window-days 30 --repo Qunsultant/cfagent --html-dir org-dashboard-archive`
(GitHub token required for scorecard/open-PR collection; local census and
ownership are collected from the checkout). The workflow
`.github/workflows/cobit-scorecard.yml` runs daily for the archive and
monthly/manual for the scorecard comment, uploading
`org-dashboard-archive` with immutable dated HTML, snapshot JSON, latest
`org-dashboard.html`, and `index.html` for daily, monthly, quarterly, and
annual comparison. The dashboard template lives in
`scripts/metrics/scorecard/render.mjs`; collection parity lives in
`scripts/metrics/scorecard/collect.mjs`; the generated contract test is
produced by `scripts/metrics/scorecard/generate-dashboard-test.mjs`.
No second dashboard, script, or workflow. Daily dashboard inputs — conformance residency percentages, convergence census, generation provenance, optimization before/after, delivery/defects, per-hub template, cadence — are defined once in the [COBIT balanced scorecard](../../operations/cobit-balanced-scorecard.md) "SupraHub Daily Platform Dashboard — inputs" section.

### 6.7 Model comparison

| Model                                             | Strength                                                                                         | Limit                                           | Use here                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Balanced Scorecard / COBIT 2019                   | Four perspectives mapped to governance objectives; auditable measures                            | Lagging, governance-heavy                       | Executive scorecard: [COBIT balanced scorecard](../../operations/cobit-balanced-scorecard.md) |
| McKinsey Organizational Health Index / 7S         | Health practices, alignment of strategy, structure, systems, skills, style, staff, shared values | Survey-based, proprietary benchmarks            | Annual organisational-health self-assessment                                                  |
| BCG bionic organisation                           | Human plus technology, data/AI operating model, agility                                          | Transformation framing, not a measures registry | Capability optimisation and AI/autopilot design review                                        |
| Deloitte organisation performance / human capital | Workforce, leadership, culture, operating-model diagnostics                                      | Consulting diagnostic, not continuous telemetry | Quarterly C-suite and workforce review                                                        |
| EFQM / Baldrige                                   | Excellence criteria, results plus enablers, external assessment discipline                       | Periodic assessment burden                      | Annual excellence assessment                                                                  |
| OKR + SLI/SLO/error budget + DORA                 | Leading, operational, reliability and delivery flow measures                                     | Narrow without governance layer                 | Daily/weekly operational excellence                                                           |

Selection: one layered model, no parallel dashboards. COBIT/Balanced
Scorecard is the executive frame; McKinsey, BCG, and Deloitte models
inform annual/quarterly assessment questions; OKR, SLI/SLO, and DORA
supply leading operational measures. Every adopted measure enters the
one registry in section 6.3 with owner, formula, source, baseline,
target, threshold, and archived series.

### 6.8 Daily optimization trend (owner, 2026-12-28)

The dashboard trend is the daily record of the
[SupraHub Composable Platform Daily Optimization Plan](../../plans/composable-platform-program.md),
coordinated daily by CEO-aimp/OrgHub. One trend, in the existing
scorecard/dashboard mechanism (§6.6) and its immutable archive
(§6.1); no second dashboard, script, or workflow.

- **Series, daily:** generated census debt by class (successor-less
  archive, hand gateway, non-resident files, manual tests,
  double-archive), SupraIVV live-proof verdict and asserted counts
  (definition: [`../supraivv.md`](../supraivv.md), pointer only
  here), per-lane open PRs against PR-zero, merged PRs with §15
  completion, phase position P0–P8, and cost/risk measures from
  §6.3. Every series ratchets in one direction; an increase is a
  named defect the same day.
- **Keys:** tracking-register identities from
  [`../suprahub.md`](../suprahub.md) — platform `PLT-`, product
  `PRD-`, feature `FEAT-` — plus capability name, so a trend line
  resolves platform → product → feature → capability and back.
  Catalogue identities (operation/job/journey) enter only through
  the SupraReg generated mapping; the dashboard never reads
  planning state from a listing surface (SupraSku is listing
  only).
- **Evidence rule:** machine evidence only — census output,
  proof verdict artifact, GitHub PR/issue state, scorecard
  snapshot. Unknown values are reported as not recorded, never
  estimated (§6.3). Slack posts notify; the archived dashboard
  snapshot is the record.
- **Cadence:** daily snapshot and trend; monthly scorecard and
  quarterly review (§6.4) read the same series, never a parallel
  rollup.
