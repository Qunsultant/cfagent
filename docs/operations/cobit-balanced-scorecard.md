# COBIT balanced scorecard

Owner-approved 2026-10-27 (G3 issue #1875, epic #1872, workflow #1893).

Location: `docs/operations/` — the scorecard is an operations report, so its
definition lives with operations docs, not with agent policy.

Source: G3 issue #1875 (perspectives + domain sketch) + governance-v2.md measurement
definitions. Every number traces to a repo source, every perspective names its
consumer and the decision it feeds (no-field-without-a-consumer).

## Implementation status and regression record

The prior scorecard specification overstated implementation status: target
percentages and completion claims were presented without matching registry
records or complete source evidence; several named collector and renderer
modules were absent from the baseline tree; and the OrgHub chart surface was
hand-built rather than ECharts. The root cause was a static dashboard baseline
and specification that asserted outcomes instead of deriving them from a
registered measure and complete collector evidence.

The implementation is in `scripts/metrics/scorecard/measures.mjs`,
`collect.mjs`, `executive-render.mjs`, and the existing dashboard entry in
`render.mjs` / `governance-scorecard.mjs`. Values without complete evidence,
unrecorded maturity, unregistered targets, and missing sources render as
`not recorded`; they are not converted to zero or estimated. The only targets
registered by the current measures registry are the recorded 100% residency
target and zero targets for the two convergence measures. Production
deployment, complete capability maturity assessments, full
generation/gateway denominators, and full framework conformance remain not
recorded. The rendering regression came from JavaScript coercing structured
provenance into `[object Object]`; the renderer now serializes that evidence as
JSON, with a generated contract regression test.

The ECharts renderer and collectors are repository code; production
publication and live behavior are not claimed here. Dashboard evidence and
verification status are read from the generated snapshot, not this narrative.

Exact-head review found a reporting regression in the dashboard change: the
PR body claimed door retirement while the collector still counted files under
`src/supra/*/doors/`, cited renderer source instead of rendered output, and
reported a manual-test census that did not shrink below current `main`. The
root cause was stale, manually maintained verification text not being
recomputed against the merged base and rendered evidence. On 2027-01-01, the
collector counted 153 existing door files across 32 directories; this change
does not retire them. The correction moves the calibration-dashboard and
calibration-route manual tests into generated contracts with all titles
preserved, lowering `manualTest` from main's 2554 to 2552; the baseline is
regenerated from that census. The exact-head local render was checked for
provenance and unknown values, but its screenshot could not be attached because
the current GitHub credential lacks repository attachment write access. A
post-merge workflow dispatch remains pending while this PR is kept draft; no
production-live claim is made.

## ECharts build-versus-adopt record

- Consumer: `scripts/metrics/scorecard/executive-render.mjs` owns the executive
  model and options for the existing OrgHub Operational Excellence Dashboard
  entry consumed by `governance-scorecard.mjs`.
- Adoption rationale: ECharts provides the chart runtime and canvas
  initialization already required by the dashboard family. The previous
  hand-built OrgHub chart surface cannot own chart interactions or provenance
  consistently across the executive model.
- Bundle impact: the workflow packages `echarts/dist/echarts.min.js` beside
  each generated HTML snapshot and does not require an external CDN.
- Live proof: dispatch `.github/workflows/cobit-scorecard.yml` on `main`;
  verify the workflow run, generated HTML/JSON provenance, and the dated
  snapshot landing pull request before an exact-head PASS can be recorded.

## Perspectives × COBIT domains

### 1. Financial — value for governance effort

- COBIT: EDM02 (benefits delivery), EDM04 (resource optimization), APO (planning).
- Owner lane: human accountable owner (decides); CEO-aimp coordinates.
- Consumer / decision: the owner — is governance effort proportionate to value?
  Feeds phase keep/kill/adjust decisions (the program's kill criteria).
- Metrics (repo-sourced only):

  - Merged count by type label in window — collected from GitHub pull requests.
  - First-pass gate rate — collected from required-check results; unavailable
    or incomplete check evidence is reported as not recorded.
  - CI minutes in window — collected from completed workflow-run durations
    when the run list and timestamps are complete; otherwise not recorded.
  - Paid-service costs where known — GAP, not invented: costs live outside the
    repo (e.g. Cloudflare bills). Reported only when recorded; otherwise the
    scorecard states "not recorded" rather than estimating.
  - CFO operating plan tracking — TRACKED 2026-10-30 (issue #2474): cost drivers
    audited from `wrangler.jsonc` and `package.json` — Workers AI / LLM Judge
    calls, 15 Durable Object classes, ticker/quote polling, Workflows + queues
    - 30-minute ScheduledAgent tick, 100% invocation-log sampling, R2 + D1 +
      Vectorize + AI Search, and Browser Rendering. Paid-service costs remain
      GAP / not recorded until actuals are recorded from Cloudflare billing;
      no estimate is recorded here.

### 2. Customer — delivery serving users

- COBIT: DSS (deliver/service/support), EDM05 (stakeholder transparency).
- Owner lane: CPO-dhmp (customer outcomes) + COO-spr9 (operations).
- Consumer / decision: owner + CPO — is merged work reaching users with a
  stated journey? Feeds prioritization of user-facing work.
- Metrics:

  - Merged value: merged count by type label, collected from GitHub pull
    requests.
  - User-journey coverage: currently counted for closed issues with a
    non-empty User journey field; merged-PR journey coverage is not recorded
    by this measure.

### 3. Internal process — how well the machine runs

- COBIT: BAI (build/acquire/implement — the delivery pipeline), MEA01
  (performance/conformance monitoring).
- Owner lane: CTO-mbshr (pipeline) + COO-spr9 (operations readiness).
- Consumer / decision: owner + CTO/COO — does the pipeline need a change?
  Feeds gate/labeler/pipeline adjustments.
- Metrics:

  - First-pass gate rate — collected from required-check results, with
    cancelled-only or incomplete evidence classified as unknown.
  - Follow-up ledger compliance (share of closed issues with a complete §15
    ledger) — MEASURED TODAY (script: parseLedger).
  - Post-merge red rate: collected from decisive check results on main
    commits in the window; no decisive or incomplete evidence is not recorded.
  - Time-to-merge: median elapsed time from pull-request creation to merge;
    issue-open-to-merge duration is not recorded.

### 4. Learning & growth — is the system itself improving

## Dashboard archive retention and size bound

Committed path: `docs/operations/artifacts/workflow-output-archive/` — the single non-root folder for all workflow outputs. Bound: one dated HTML+JSON snapshot per day in that folder, permanent archive by owner direction. Size growth is monitored as a dashboard KRI; archive review is triggered when the folder exceeds the stated threshold `archiveReviewThresholdMB=500` (500 MB), at which point owners review retention before further growth.

Delivery: direct pushes to `main` are rejected by the protectmain ruleset (GH013), so each run lands its dated snapshot through a branch pull request with auto-merge (the workflow-output-archive landing pattern); the snapshot is persistent only once that pull request merges through the merge queue and the dated HTML/JSON are verified in the folder on `main`.

- COBIT: MEA (monitor/evaluate/assess), BAI08 (knowledge), EDM01 (governance
  framework).
- Owner lane: CEO-aimp (coordination) + CISO-bhdm (assurance).
- Consumer / decision: owner + CEO — is governance compounding or just
  accumulating? Feeds retrospective actions recorded on the epic.
- Metrics:

  - ADR activity: collected as commits touching `docs/architecture/adr/`;
    this is not a count of unique ADR documents.
  - Template adoption: collected by checking merged pull-request bodies for
    the recorded template fields; incomplete pull-request collection is not
    recorded.
  - Audit closure rate: G2 backfill count + ledger compliance — PARTIALLY
    MEASURED (ledger compliance today; backfill count is the manual audit,
    reported when done, never estimated).

## Domain ownership summary (per #1875)

- EDM (evaluate/direct/monitor): owner decisions, epic acceptance — owner + CEO.
- APO (plan/organize): architecture + resource planning (G4) — CTO + CDO.
- BAI (build/acquire/implement): delivery pipeline, gitops — CTO.
- DSS (deliver/service/support): ITIL operations (G5) — COO (+ CPO for customer).
- MEA (monitor/evaluate/assess): audits, G2 ledger + this scorecard — CISO + CEO.
- Evidence artifact for every metric: the scorecard comment on #1872 + the
  linked PR/issue/gate run it traces to. A number without a link does not ship.

## Collection, rendering, and remaining evidence

The existing workflow runs `scripts/metrics/scorecard/governance-scorecard.mjs`.
The measures registry is `scripts/metrics/scorecard/measures.mjs`; collectors
are in `collect.mjs`; the executive model, ECharts options, and HTML/table
fallback are in `executive-render.mjs`. The workflow archives generated HTML
and snapshot JSON under `docs/operations/artifacts/workflow-output-archive/`;
publication succeeds only after the archive landing pull request is merged.
ECharts is packaged beside the archived dashboard, so chart rendering does
not depend on an unrecorded external CDN.

Paid-service actuals, audit backfill counts, incident/problem/known-error
metrics, complete capability maturity, complete residency ownership
denominators, generation coverage, gateway operation coverage, and full
framework/process conformance are not recorded until their evidence sources
exist. Framework coverage reports registered exact references against the
catalogued COBIT objectives and Balanced Scorecard perspectives; it is not a
compliance or maturity assessment.

Limits: metrics do not establish causation; delivery counts are reported with
their provenance, and percentages are shown only with their recorded
denominator and source.

## Acceptance (mirrors #1875)

- Mapping + cadence merged and referenced from gitops §5 (separate step).
- First balanced scorecard posted with all four perspectives, sourced numbers
  only, gaps stated not filled.
- All open epics mapped to milestones or explicitly unmapped with reason
  (separate step).

## OrgHub dashboard generation and archive

The scorecard is rendered inside the OrgHub Operational Excellence
Dashboard by the one modular mechanism:
`scripts/metrics/scorecard/governance-scorecard.mjs` (entry),
`measures.mjs` (validated measure registry),
`collect.mjs` (GitHub and available local evidence collection),
`executive-render.mjs` (executive model, ECharts options, and accessible
tables), `render.mjs` (markdown scorecard and dashboard entry), and
`core.mjs` (shared helpers; required checks read from
`config/ci/enrollment.json`). The workflow
`.github/workflows/cobit-scorecard.yml` archives daily and posts the
monthly scorecard, uploading `docs/operations/artifacts/workflow-output-archive`
containing dated HTML/JSON snapshots, latest `org-dashboard.html`,
`index.html`, and the ECharts runtime. OrgHub/CEO owns the dashboard
definition in `docs/supra/hubs/orghub.md` section 6; terminology lives in
`docs/architecture/foundations/terminology/README.md`.

## Automation — exact daily trend sources

`.github/workflows/cobit-scorecard.yml` (Governance scorecard) runs daily at 13:00 UTC, monthly on the 1st at 14:00 UTC, and on `workflow_dispatch`. It runs `node scripts/metrics/scorecard/governance-scorecard.mjs --window-days 30 --html-dir docs/operations/artifacts/workflow-output-archive` (dispatch may override `window_days`; `post_comment=true` also posts to epic #1872).

Daily trend sources, exactly:

1. Live collection from the GitHub API via `GH_TOKEN` (epic #1872) over the `--window-days` window.
2. Prior snapshots already committed in `docs/operations/artifacts/workflow-output-archive/`: `org-dashboard-YYYY-MM-DD.html` plus the sibling `.json`, read as history by `scripts/metrics/scorecard/collect.mjs` and rendered by `render.mjs`.

After generation the workflow uploads `docs/operations/artifacts/workflow-output-archive` as a 90-day artifact and, on `main` only, opens a born-draft pull request containing the dated snapshot and changelog fragment. The snapshot PR carries only the lane label, unchecked CI/review gates, and no auto-merge label or enrollment; it enters `main` only after exact-head duty-reviewer PASS and required checks are green. The GitHub workflow YAML is the hand-authored canonical source for its triggers, permissions, credentials, and PR-landing orchestration; no generator emits this workflow file. This is the explicit generation boundary: `scripts/metrics/scorecard/generate-dashboard-test.mjs` generates the contract test that pins the born-draft, lane-only, no-auto-merge, duty-roster textual fields, and workflow-command behavior; it does not generate the workflow. No second dashboard or workflow is created. Live proof is a manual dispatch on `main` (Actions -> Governance scorecard -> Run workflow -> main) because the Codespaces GitHub App token lacks `actions=write` (dispatch returns HTTP 403); verify the run, the born-draft snapshot PR, the snapshot/index files, and the ECharts dashboard before treating the snapshot as live. Merged is not live.

## SupraHub Daily Platform Dashboard — purpose, value, inputs, outputs

### Why it exists, value it provides

The dashboard exists to answer, every day, in evidence: what are we doing,
what are we optimizing, how are we making progress, what are our goals,
how close are we to those goals, and what needs to happen to achieve
them. Its value is one trusted picture instead of lane assertions: goals
against actuals, distance to target with denominators, trend over time,
defects named beside claims, and the next vehicles that close the gap.
It measures conformance to the one architecture, convergence to one home
per capability, generation from one definition, and optimization with
before/after proof — so progress is a shrinking census and rising
conformance percentage, not merged-pull-request volume. Merged is not
live, and merged is not complete; completion is census zero, generated
journeys green in Docker, and live proof.

The daily dashboard is the OrgHub/CEO-owned publication of this scorecard:
one dashboard, one scorecard, one archive (definition:
`docs/supra/hubs/orghub.md` section 6). It reports a daily verdict —
achieved / not achieved — against four pillars: conformance, convergence,
generation, optimization, with census deltas, defects, and merged pull
requests in window. Merged is not live, and merged is not complete.
Completion is census zero, generated journeys green in Docker, and live
proof. Every input below carries definition, formula, source, cadence,
owner, baseline, target, threshold, and archived series; counts accompany
percentages; unknown is "not recorded", never estimated; a number without
an evidence link does not ship.

### Conformance inputs

- Residency conformance % = files inside the owning capability folder /
  total capability files, reported per capability, per hub, and platform
  (worked examples: platform 42.5% = 1,370/3,220 inside; security about
  57% = 227 inside, about 172 outside). Target 100%; denominator named on
  every publication.
- Gateway conformance % = operations served through the one Hono gateway /
  total operations; hand-built surface files and directories counted to
  zero.
- Definition conformance % = surfaces generated from the one full-stack
  capability definition (API, MCP, catalogue, UI, tests, docs) / total
  surfaces; hand-written surfaces counted separately, never relabelled
  generated.

### Convergence inputs

Shrink-only census, daily, any increase a defect, target zero live:
successorLess, unmarked, missingSuccessor, duplicateHome, duplicateExtra,
nonResident, manualTest (example census 2,608; each retirement proves
generated equivalence before the manual test leaves), handDoor,
deprecatedSuccessor, archiveEqualsLive, doubleArchive, and deprecated
terminology occurrences across docs, source, and tests. Census baseline
ships in the same diff that moves a count; a claim without a baseline in
the diff is not proof.

### Generation inputs

Definitions joined across registry, schema, and gateway; generated versus
hand-written surfaces and tests with generator provenance; drift-gate
status; hand-validation deprecation proof. Hand-renamed or
hand-committed artifacts count as hand-written.

### Optimization inputs

Before/after measurement with unit for every optimization claim:
duplication removed, cost, latency, throughput, size, reliability
(SLI/SLO/error budget), cycle time, first-attempt merge, escaped defects,
reopened closures. Unmeasured optimization is reported as not recorded,
never as achieved.

### Delivery and defect inputs

Merged pull requests in window, defects per merged pull request, open
pull requests per lane trending to zero, superseded predecessors
proof-closed and stayed closed, closure proof PASS/FAIL with exact
reason, Docker/live proof owed per merged change, owner reviews on the
exact final head.

### Per-hub and C-suite template

One comparable template per hub and C-suite: goals/OKRs; capability
identity (name, owner, hub, definition home); completion against end
state; conformance % with denominator; convergence census delta;
generation provenance; optimization before/after; reliability; delivery;
quality; risk/compliance; cost. Hub ownership and capability counts live
only in `docs/supra/suprahub.md` section 1.

### Cadence

Daily census with immutable dated archive; monthly scorecard; quarterly
OKR review per hub and C-suite; annual self-assessment and framework review.
Trend only against a target explicitly recorded for that measure. Where a
target is absent, goals-distance is not recorded; no universal 100% target is
assumed.

### Inputs consumed, outputs produced, value of each output

| Input consumed                             | Output produced                                            | Value                                              | Helps measure                                                | Helps improve                                            |
| ------------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| Capability file residency census           | Conformance % per capability/hub/platform with denominator | Distance to one-home goal, comparable across hubs  | Files in owning folder / total                               | Move code to owning home, archive originals              |
| Gateway/definition surface inventory       | Gateway and generation conformance %                       | Hand-built surface residue visible                 | Generated surfaces / total surfaces                          | Generate from one definition, retire hand surfaces       |
| Archive/convergence census baseline        | Shrink-only census deltas to zero                          | Convergence progress or regression, daily          | successorLess, unmarked, nonResident, manualTest and peers   | Proof-based deprecation, generated test equivalence      |
| Merged/open pull requests, reviews, checks | Delivery/defect audit per lane                             | Claims checked against diffs, defects named        | Defects per merged PR, open PRs to zero, first-attempt merge | Fix mechanisms, owner review on final head, serial queue |
| Closure proof bundles                      | Proof PASS/FAIL, stayed-closed status                      | Superseded work honestly closed or held            | Absorption, reopened count                                   | Harvest real delta, fix closure mechanism                |
| Docker/journey/live proof                  | Live-proof owed list                                       | Merged separated from delivered                    | Journeys green, scanned count, live evidence                 | Produce Docker proof per merged change                   |
| Optimization before/after records          | Measured optimization deltas                               | Optimization claimed only with numbers             | Cost, latency, size, reliability, cycle time                 | Target worst measured bottleneck next                    |
| Goals/OKRs, scorecard perspectives         | Per-hub/C-suite scorecard, goal distance                   | What goals are, how close, what next               | KPI vs target/threshold, trend                               | Prioritize vehicles closing largest gap                  |
| Immutable dated archive                    | Trend series by date/capability/hub/C-suite                | Progress provable over time, corrections supersede | Daily/monthly/quarterly movement                             | Root-cause increases same day                            |

### Executive frameworks — why dashboards exist, how SupraHub maps

Executive dashboards exist for strategy execution: translating strategy
into measurable objectives, showing leading indicators before lagging
outcomes move, assigning accountability per measure, enabling drill-down
from verdict to evidence, and forcing decisions — continue, correct,
stop — on a fixed cadence. SupraHub applies that pattern with its
existing Balanced Scorecard and COBIT layers above, plus:

- McKinsey 7S (Strategy, Structure, Systems, Shared Values, Style,
  Staff, Skills): Strategy — goals/OKRs and goal distance per hub;
  Structure — hub/capability ownership, one home per capability,
  residency conformance %; Systems — gateway, generation pipeline,
  census, closure proof, archive mechanism health; Shared Values —
  evidence over assertion, merged is not live, shrink-only census;
  Style — serial queue, owner review by duty colleague, daily verdict
  cadence; Staff — lane accountability, open pull requests to zero,
  duty roster coverage; Skills — generated tests, mechanical QA,
  first-attempt merge and escaped-defect rates. Each 7S element carries
  the same input, output, value, measure, improvement discipline as the
  table above; misalignment between elements is itself a reported defect.
- BCG strategy execution practice: strategy cascaded to objectives,
  initiatives, and accountable owners, tracked with leading indicators
  and initiative milestones beside lagging financial/customer outcomes;
  SupraHub maps initiatives to capability programmes and vehicles, with
  census/conformance movement as leading indicators and live proof,
  customer journey coverage, and cost as lagging outcomes.
- Deloitte performance management practice: enterprise performance
  dashboards linking strategy, planning, forecasting, and reporting in
  one governed data model, with drill-down from executive KPI to
  operational driver and named data owner per measure; SupraHub maps
  this to one measures registry, one collector/renderer mechanism,
  immutable archive, and evidence link per number.
- Common executive-dashboard requirements across these frameworks:
  purpose and decisions named per measure, leading and lagging pairs,
  target/threshold/trend on every KPI, drill-down to source evidence,
  single accountable owner per measure, fixed review cadence, and
  exceptions/root-cause recorded the same cycle. A dashboard output
  without a decision it informs is removed.

### Leading versus lagging indicators

Leading indicators move before the outcome and are controllable this
cycle; lagging indicators confirm the outcome after it happens. Every
goal carries at least one of each, reviewed together: leading movement
without lagging confirmation is activity, lagging movement without
leading drivers is luck.

| Goal                    | Leading indicator                                       | Lagging indicator                                  |
| ----------------------- | ------------------------------------------------------- | -------------------------------------------------- |
| One home per capability | Files moved to owning folder per day, nonResident delta | Residency conformance % at 100, duplicateHome zero |
| Generated surfaces      | Definitions joined, hand surfaces retired per cycle     | Hand surface census zero, drift gate green         |
| Delivery quality        | First-attempt merge rate, owner review on final head    | Escaped defects, reopened closures                 |
| Optimization            | Bottleneck measured, before baseline recorded           | Cost/latency/size delta achieved                   |
| Customer value          | Journey coverage of merged work                         | Live proof green, user outcome recorded            |

### Residency conformance — formula and denominator

Residency conformance % = files resident in the owning capability
folder / total files owned by that capability, where total = resident
files + owned files outside the folder (services, client, server routes,
data, agents, shared). Code outside the capability folder is the
non-resident numerator of the gap: gap % = owned files outside / total.
Reported per capability, rolled to hub and platform with the same
formula and named denominator on every publication; a percentage
without its denominator does not ship. Generated files count by their
source definition home, never by output location.

### Per-capability measures template — every capability

One template, every capability in `docs/supra/suprahub.md` section 1,
no capability exempt: identity (name, owner, hub, definition home);
residency conformance % and non-resident count; definition joined
(registry/schema/gateway) yes/no with evidence; generated versus
hand-written surfaces and tests; census counts owned, delta, target
zero; leading indicator, lagging indicator, goal, distance to goal;
optimization before/after; delivery (open pull requests, cycle time,
first-attempt merge); quality (escaped defects, reopened closures);
reliability SLI/SLO/error budget; risk/compliance; cost recorded or not
recorded; live proof state; next vehicle and accountable owner.

## Dashboard completion specification (consolidated)

> This section is the consolidated dashboard completion specification. This
> document is its **one home**: other pages (including the Zensical docs site)
> link here instead of restating it. Technology choices below are governed by
> ADR-0049 and registered in
> `docs/architecture/foundations/technology/technology.md`.

### Purpose and decision rules

- The dashboard exists to support named executive decisions, verdict first:
  every view leads with the verdict, then the evidence behind it.
- **Merged is not live.** A merged pull request is delivery evidence, not
  proof that a capability is live for users; live state requires its own
  proof.
- **Unknown is `not recorded`.** Missing data is shown as not recorded, never
  as zero, green, or assumed compliant.
- A measure with no decision it informs, no accountable owner, or no
  provenance is removed or shown as not recorded until it earns its place.

### Executive format

Each executive publication follows the same order:

1. **Verdict** - the decision-ready conclusion first.
2. **Goals-distance** - distance only to an explicitly recorded target, with
   denominator and target provenance; otherwise `not recorded`.
3. **Gap inventory** - the named gaps behind the distance (see below).
4. **Per-capability** - the per-capability measures template above, no
   capability exempt.
5. **Delivery** - what shipped, first-attempt merge quality, cycle time.
6. **Backlog flow** - inflow, outflow, ageing, and blocked work.
7. **Framework** - computed COBIT/framework mapping (below), not hand-asserted.
8. **Trend** - movement over time with the same definitions each cycle.
9. **Provenance** - source, owner, timestamp, and evidence link per number.

### Measures registry (typed fields)

Every measure is registered once with validated typed fields before it is
displayed: `id`, `label`, capability/framework references, `unit`, `direction`,
nullable `target`, `source/provenance`, `collector`, and `freshness`.
Unregistered measures do not appear on the dashboard. Percentages always
carry their denominator; absent targets and costs are shown as `not recorded`.

### Visualisation and the lightweight trading exception

- Visualisation uses **Apache ECharts** (ADR-0049), pinned in the dashboard
  manifest on first release.
- **Lightweight trading exception:** trading-adjacent measures may be shown
  as governance reporting only. No order placement, execution controls, or
  trading-terminal behaviour belongs on this dashboard; that would require
  its own ADR and controls.
- The documentation site uses **Zensical 0.1.8 in Docker** and links to the
  dashboard; **MkDocs is rejected** (end-of-life risk). See ADR-0049 and the
  technology register.

### Gap inventory

The gap inventory names, per capability and rolled up, at least:

- **Residency** - owned files outside the owning capability folder
  (residency conformance formula above).
- **Deprecated / manual** - deprecated technologies and manual,
  unprovenanced reporting still in use; target zero.
- **Generation** - hand-written surfaces not yet generated from a joined
  definition.
- **Gateway** - definitions not yet joined through registry/schema/gateway.
- **Agentic** - agent surfaces without owner, definition home, or live proof.
- **Conformance** - framework/process conformance gaps with evidence.
- **Convergence** - duplicate homes, duplicate measures, and divergent
  definitions awaiting consolidation to one home.
- **Optimization burn** - measured optimisation debt; the burn-down target
  is **zero**, with before/after evidence per item, not assertion.

### COBIT and board-briefing reference

- Framework mapping covers the **40 COBIT objectives** and is **computed**
  from registered measures, not hand-asserted per publication.
- Reference: _Board Briefing on IT Governance_, 2nd edition, Appendices A-H
  (Drive link recorded in the source dashboard completion spec; keep the
  link with the spec's provenance record rather than copying the text here).
- Traceability uses the **V / A / M / R / P** markers from that reference;
  each appendix item is marked **incorporated** or **not incorporated** with
  a reason, so silence is never read as coverage.

### CFO / CEO feedback loop

- CFO and CEO feedback on each publication is recorded against the verdict
  and measures it concerned, with the resulting decision or change.
- Feedback that changes a definition, target, or measure updates the
  measures registry in the same change; the dashboard never silently
  redefines a number.

### Completion criteria

The dashboard is complete for a cycle when: the verdict and goals-distance
are published with denominators; every capability reports through the
template or shows not recorded; the gap inventory (including optimization
burn toward zero) is current; framework mapping is computed; trend uses
unchanged definitions or restates history; and every number carries
provenance and a live-proof state distinct from merged state.

The workflow installs locked dependencies (`actions/setup-node` with `.nvmrc`, then `npm ci --ignore-scripts --no-audit --no-fund`) before running the scorecard, because the collector copies the ECharts bundle via `require.resolve("echarts/dist/echarts.min.js")`; without the install step the live run fails with `Cannot find module echarts/dist/echarts.min.js`.

## Land-step completeness (echarts.min.js + archive index)

Cause: the collector (`scripts/metrics/scorecard/collect.mjs`) writes `echarts.min.js`, `org-dashboard.html`, and `index.html` into the archive directory beside the dated HTML/JSON, but the workflow Land step only moved and `git add`ed the dated HTML/JSON plus changelog. Snapshot #9240 therefore referenced a missing `./echarts.min.js` (charts fell back instead of rendering) and the archive index had no entry for the new report. The Land step now also lands `echarts.min.js` and the regenerated `index.html` listing every report, rewriting index links from the collector's date/latest filenames to the committed dated filenames, and the generated workflow contract pins that `git add` line plus the snapshot body Scope definition. The vendored bundle is excluded from the formatter via `config/prettierignore`.
