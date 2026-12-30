# COBIT balanced scorecard

Owner-approved 2026-10-27 (G3 issue #1875, epic #1872, workflow #1893).

Location: `docs/operations/` — the scorecard is an operations report, so its
definition lives with operations docs, not with agent policy.

Source: G3 issue #1875 (perspectives + domain sketch) + governance-v2.md measurement
definitions. Every number traces to a repo source, every perspective names its
consumer and the decision it feeds (no-field-without-a-consumer).

## Perspectives × COBIT domains

### 1. Financial — value for governance effort

- COBIT: EDM02 (benefits delivery), EDM04 (resource optimization), APO (planning).
- Owner lane: human accountable owner (decides); CEO-aimp coordinates.
- Consumer / decision: the owner — is governance effort proportionate to value?
  Feeds phase keep/kill/adjust decisions (the program's kill criteria).
- Metrics (repo-sourced only):

  - Merged count by type label in window — MEASURED TODAY (script: label counts).
  - First-pass gate rate — MEASURED TODAY (script: first-pass classification).
  - CI minutes in window — TO ADD (script does not collect run timings today;
    source: workflow-run timings via API, summed per month).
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

  - Merged value: merged count by type label — MEASURED TODAY.
  - User-journey coverage: share of merged PRs/issues in window carrying a
    User journey field — TO ADD (script does not scan bodies today; source:
    PR/issue body text in window, presence of the journey section).

### 3. Internal process — how well the machine runs

- COBIT: BAI (build/acquire/implement — the delivery pipeline), MEA01
  (performance/conformance monitoring).
- Owner lane: CTO-mbshr (pipeline) + COO-spr9 (operations readiness).
- Consumer / decision: owner + CTO/COO — does the pipeline need a change?
  Feeds gate/labeler/pipeline adjustments.
- Metrics:

  - First-pass gate rate — MEASURED TODAY.
  - Follow-up ledger compliance (share of closed issues with a complete §15
    ledger) — MEASURED TODAY (script: parseLedger).
  - Post-merge red rate: share of merges followed by a red post-merge run —
    TO ADD (script does not track post-merge runs today; source: check-runs
    on main per merge commit).
  - Time-to-merge (issue open → merge, median) — TO ADD (source: issue/PR
    timestamps in window).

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

  - ADR count in window (new ADRs under docs/architecture/adr/) — TO ADD
    (script does not count ADRs today; source: files added under that path).
  - Template adoption: share of PRs in window using the v2 template shape
    (Agent/Summary/Type/Linked issue/Checklist) — TO ADD (source: PR body
    structure in window).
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

## What changes to produce this (done in the collector script)

- The workflow YAML does NOT change for the format — it just runs the script. The balanced format comes from the collector script
  (`scripts/metrics/scorecard/governance-scorecard.mjs`), which outputs the four perspectives above and, with `--html-dir`, versioned HTML history (`scorecard-<date>.html`,
  `scorecard.html`, `index.html`) for GitHub Pages, alongside the #1872 comment. The workflow change that passes `--html-dir` and publishes to the `gh-pages`
  branch follows as an owner web-UI step after #1911 merges.

- Gaps stay visible: Financial costs "not recorded" until recorded; backfill
  count until the manual audit runs; incident metrics (G6) join only once the
  incident/problem/known-error labels exist and carry data.
- Limits (unchanged): metrics don't prove causation — report PR mix alongside;
  numbers are small, so counts always accompany percentages.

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
`collect.mjs` (GitHub scorecard/open-PR collection plus local census,
estate, door/NLQ artifacts, capability ownership, canonical terms),
`render.mjs` (markdown scorecard and exact dashboard template), and
`core.mjs` (shared helpers; required checks read from
`config/ci/enrollment.json`). The workflow
`.github/workflows/cobit-scorecard.yml` archives daily and posts the
monthly scorecard, uploading `docs/operations/artifacts/workflow-output-archive` containing immutable
`org-dashboard-YYYY-MM-DD.html`, `org-dashboard-YYYY-MM-DD.json`, latest
`org-dashboard.html`, and `index.html`. OrgHub/CEO owns the dashboard
definition in `docs/supra/hubs/orghub.md` section 6; terminology lives in
`docs/architecture/foundations/terminology/README.md`.

## Automation — exact daily trend sources

`.github/workflows/cobit-scorecard.yml` (Governance scorecard) runs daily at 13:00 UTC, monthly on the 1st at 14:00 UTC, and on `workflow_dispatch`. It runs `node scripts/metrics/scorecard/governance-scorecard.mjs --window-days 30 --html-dir docs/operations/artifacts/workflow-output-archive` (dispatch may override `window_days`; `post_comment=true` also posts to epic #1872).

Daily trend sources, exactly:

1. Live collection from the GitHub API via `GH_TOKEN` (epic #1872) over the `--window-days` window.
2. Prior snapshots already committed in `docs/operations/artifacts/workflow-output-archive/`: `org-dashboard-YYYY-MM-DD.html` plus the sibling `.json`, read as history by `scripts/metrics/scorecard/collect.mjs` and rendered by `render.mjs`.

After generation the workflow uploads `docs/operations/artifacts/workflow-output-archive` as a 90-day artifact and, on `main` only, force-adds and commits the `docs/operations/artifacts/workflow-output-archive/` folder back to `main` (`git add -f`, because the folder is gitignored for local runs), so the next daily run's trend history includes today's snapshot. No second dashboard, script, or workflow is created.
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

Daily census shrink-or-zero with immutable dated archive; monthly
scorecard; quarterly OKR review per hub and C-suite; annual
self-assessment and framework review. Trend every KPI to 100%
conformance and zero census; a day with an increase or an unnamed failure
is a failed day, root-caused the same day.

### Inputs consumed, outputs produced, value of each output

| Input consumed | Output produced | Value | Helps measure | Helps improve |
|---|---|---|---|---|
| Capability file residency census | Conformance % per capability/hub/platform with denominator | Distance to one-home goal, comparable across hubs | Files in owning folder / total | Move code to owning home, archive originals |
| Gateway/definition surface inventory | Gateway and generation conformance % | Hand-built surface residue visible | Generated surfaces / total surfaces | Generate from one definition, retire hand surfaces |
| Archive/convergence census baseline | Shrink-only census deltas to zero | Convergence progress or regression, daily | successorLess, unmarked, nonResident, manualTest and peers | Proof-based deprecation, generated test equivalence |
| Merged/open pull requests, reviews, checks | Delivery/defect audit per lane | Claims checked against diffs, defects named | Defects per merged PR, open PRs to zero, first-attempt merge | Fix mechanisms, owner review on final head, serial queue |
| Closure proof bundles | Proof PASS/FAIL, stayed-closed status | Superseded work honestly closed or held | Absorption, reopened count | Harvest real delta, fix closure mechanism |
| Docker/journey/live proof | Live-proof owed list | Merged separated from delivered | Journeys green, scanned count, live evidence | Produce Docker proof per merged change |
| Optimization before/after records | Measured optimization deltas | Optimization claimed only with numbers | Cost, latency, size, reliability, cycle time | Target worst measured bottleneck next |
| Goals/OKRs, scorecard perspectives | Per-hub/C-suite scorecard, goal distance | What goals are, how close, what next | KPI vs target/threshold, trend | Prioritize vehicles closing largest gap |
| Immutable dated archive | Trend series by date/capability/hub/C-suite | Progress provable over time, corrections supersede | Daily/monthly/quarterly movement | Root-cause increases same day |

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

| Goal | Leading indicator | Lagging indicator |
|---|---|---|
| One home per capability | Files moved to owning folder per day, nonResident delta | Residency conformance % at 100, duplicateHome zero |
| Generated surfaces | Definitions joined, hand surfaces retired per cycle | Hand surface census zero, drift gate green |
| Delivery quality | First-attempt merge rate, owner review on final head | Escaped defects, reopened closures |
| Optimization | Bottleneck measured, before baseline recorded | Cost/latency/size delta achieved |
| Customer value | Journey coverage of merged work | Live proof green, user outcome recorded |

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
