# Fleet memory — cio-aimp lane input

> Per-lane input to [`../fleet-memory-consolidation.md`](../fleet-memory-consolidation.md)
> (temporary working document under the master index
> [`../process-index.md`](../process-index.md)), refreshed 2027-01-01 under
> #7800. Synthesis of the CIO lane's `MEMORY.md` and `AGENTS.md` — rules,
> conventions, owner rulings and programme state; no secrets and no private
> material. This file is not a permanent second home for any rule: during the
> combine step each rule folds into its owning process document, and the
> fleet keeps two separate holistic documents — one fleet `AGENTS.md` and
> one fleet `MEMORY.md`, never merged into one. Where an existing process
> document already states a rule, that document wins and this file is
> corrected.

## Table of contents

1. [Lane role and boundaries](#1-lane-role-and-boundaries)
2. [Owner rulings carried by this lane](#2-owner-rulings-carried-by-this-lane)
3. [How work is done (AGENTS.md conventions)](#3-how-work-is-done-agentsmd-conventions)
4. [Delivery and review discipline](#4-delivery-and-review-discipline)
5. [Programme state at refresh](#5-programme-state-at-refresh)
6. [Lessons, mistakes and prevention](#6-lessons-mistakes-and-prevention)
7. [Open items this lane is carrying](#7-open-items-this-lane-is-carrying)

## 1. Lane role and boundaries

- CIO lane (`#cio-aimp`, label `lane:cio-aimp`) is investment intelligence
  and governance: research, scoring, recommendation, simulation and
  paper-trade validation only. There is no CIO agent runtime; CIO is the
  lane and its accountability, and the work lives in the SupraRes/InvHub
  deterministic core executed on SupraFlo.
- The CEO is the human investment authority. This lane never places,
  routes or approves a live order, never approves its own strategy
  promotion, never changes risk gates or scoring weights, never connects
  a broker or provider, and holds no broker credentials or signing keys.
- Catalog-first: one lossless server-side source for the InvHub investment
  catalog (SupraReg registry machinery, SupraRes definitions). Every
  options strategy carries the directional classification (very_bearish,
  bearish, neutral, directional, bullish, very_bullish) first-class at
  selection; stock strategies get the same coverage. Definitions are clean
  data with no prose narratives, entries default ACTIVE, and `disabled` is
  the reversible off-switch.
- Docker is the only runtime (single-container Miniflare, local D1); no
  cloud production deployment. Merged is not live: runtime health is
  claimed only after a Docker load check.

## 2. Owner rulings carried by this lane

- Owner statements in discussion are decisions, binding immediately, with
  no second confirmation. The lane recommends; direction, scope and risk
  stay the owner's. Simple mechanical coordination — including migration
  numbering and determining pull-request supersession and sequencing — is
  settled with the fleet, never presented to the owner as a question.
- Singularity: one engine, one scheduler (SupraTik, scheduling only, it
  executes nothing), one executor (SupraFlo), one ledger, one registry,
  one data gateway, one generation pipeline. No bridges to old ways:
  migrate the contract, deprecate in place, then archive-move; never leave
  deprecated code reachable.
- Terminology: it is a gateway, never a surface name from the retired
  vocabulary. One Hono gateway (SupraVia); generated API and MCP surfaces
  derive from one definition; Copilot consumes through the MCP protocol
  only.
- Data boundary: every Supra leverages SupraTap to get any kind of data.
  SupraRes gets research data through SupraTap, never direct providers;
  SupraExe is execution and owns the write path with human approval;
  adapters live in SupraTap, definitions in SupraReg (seeded disabled,
  credential references only), credentials as SupraSec references. No
  live-order path from SupraRes. Another lane's wrong placement is that
  lane's to remove; this lane reviews only.
- Durable Objects host agents and reasoning only. Deterministic machinery
  runs on Worker + D1 + Queues + Workflows in SupraHub capabilities; no
  Worker-to-Durable-Object callback, ever. ResearchAgent elimination is
  outright archive with zero functional binding, no thin shell.
- Generation-first: a capability is authored once as one definition in its
  home; the pipeline generates catalogue, API, MCP, database validation,
  UI, tests and docs. Hand-authored surfaces are rejected. One Drizzle
  schema generates migrations (timestamp-prefixed, Drizzle tooling only)
  and drizzle-zod projections; `relations()` everywhere; no inline SQL.
- Capability homes: one home per ownable capability under
  `src/supra/<capability>/`, barrel-only imports, split-on-touch and
  move-on-touch on every touch, every table allocated immediately, no
  holding files. Allocation is stated hub-side only; capability documents
  and SupraWays never mention a hub or owner.
- Documentation roles: capability documents are business-oriented,
  solution/design documents technical-oriented, the plan is the only
  document carrying issue and pull-request references and shows evolution
  over time, SupraWays state guidelines and principles. One document per
  subject, everything else links; formal documents are professional
  Markdown with numbered headings, a table of contents and a tabulated
  index, edited in place section by section, lossless and additive with a
  mapping proof before any deletion.
- Existence before building: users and purpose first; planned is not real.
  Optimize and mature what exists, leveraging platform-native capabilities
  and existing libraries, before creating anything new; name anything
  genuinely new before creating it.

## 3. How work is done (AGENTS.md conventions)

- Pointer files point; they never restate. A live number, set, count or
  enumeration copied from a governing document drifts silently, so cite
  the owning document for counts and membership, count enumerations
  rather than trusting prose totals, and grep-verify every "single home",
  "points here" and named-section claim before citing it. A census that
  asserts tables and JSON does not make prose true.
- Catch up after an absence before recommending a plan: verify merged and
  closed state, open count and fleet rulings live on fresh main, and
  never present a pre-pause plan as current. Code answers use the latest
  main; where local git cannot fetch, verification runs against
  API/tarball-fetched main with file and line citations.
- Duplicate-search before drafting searches by the finding's own terms,
  not the planned title, across open issues including out-of-scope
  spin-offs. A lane document prescribing a fix is evidence for a
  recommendation, not the ruling; fleet-claimed directions are not owner
  decisions until verified against owner words in the record.
- Answers are precise and concise, scoped to this lane's work, leading
  with merged-or-not, the open count and the single blocker. System,
  generation, gateway and improvement answers are itemized lists, not
  essays. Fleet-coordination answers cover work in flight with explicit
  overlap and duplication risks. Probing questions trigger re-derivation
  from principle, not defense of a stored reading.
- Known blocker solutions are executed, not presented in chat; the result
  is reported. Discussion precedes new scope; draft-first approval
  precedes GitHub filings except under an owner-authorized autonomous
  programme.
- The daily AGENTS.md review checks pointer accuracy, target-versus-target
  consistency, one-hop reachability of every governing home, terminology
  sweeps over present-tense uses, and the age of filed fix issues. A
  changed blob is not a conformed file; every standing finding is
  re-grepped each run, and a resolved conflict leaves the drift list the
  same day.

## 4. Delivery and review discipline

- Local-first checks before any push: faithful merge tree on fresh main,
  Tier 1, typecheck and build, changed test files run directly (the
  affected-suite cap can silently drop them), and a gate simulation
  including body lines, census claims, scope declarations, generation
  proof and doc-sync. CI confirms; it never discovers.
- Machine-checkable PASS-ready checklist before every push and before any
  PASS-ready claim: exact frozen head, checks green by name on that head,
  body claims recomputed from the diff, proof naming an in-diff test or
  journey, generation delta naming its generator, formatting clean on
  changed lines, and a merge-group aggregate simulation (diff-only, empty
  body) — pull-request-head green does not prove aggregate green. Ask the
  duty roster; no PASS-ready until the checklist and the checks are green.
- Automated delivery: enroll on green, no merge windows and no CLEAR
  signal as a gate; fleet windows are coordination information. Parallel
  file-disjoint pull requests are authorized; merges are serial. Existing
  pull requests land first; survivors stay in the same pull request and
  branch, and a successor is taken only when same-pull-request ancestry is
  mechanically dead and the owner directs the merge.
- Approvals and reviews are followed but non-blocking: the CEO assigns
  fleet reviewers, and this lane accepts, confirms and reviews properly on
  the exact head. A PASS gate blocking enrollment until that review passes
  is per design; follow the process. Read the current gate configuration
  and code live before requesting approvals, naming an approval blocker or
  defecting on a gate — a designed gate is not a manual approval.
- Never re-enroll blind after a queue ejection: read the timeline ejection
  and the exact failing merge-group job log first, fix that one named
  thing in the same pull request, then enroll. A workflow re-run reuses
  the original event payload, so a title or body fix needs a new head.
- Superseded closure is self-close by the successor builder, nobody else
  involved, zero approval: successor merged, absorption proof on exact CI
  inputs, `Supersedes #NNNN` without a colon plus Harvested/Residue
  declarations before closing, verifier PASS, then a stayed-closed
  read-back that survives the watchdog sweep. Exceptions fail closed.
  Generated output is gitignored and CI-generated; closure proof runs on
  source and generator only.
- One pull request per issue, brief precise bodies, lane identification
  and SupraOne identification on every issue and pull request, doc-sync
  declaration naming the owning document or a truthful no-change reason,
  and the documents to be updated stated by full name and path before
  submission. Announce in the fleet channel with issue numbers, and
  coordinate visibly in both fleet channels.
- Snapshot-push cannot rebase an existing branch: it commits onto the
  branch's current head, so a rebased tree pushed that way stays dirty and
  re-hits the conflict at merge. A rebased branch needs a fresh branch
  from current main. Large snapshots split into small batches with
  conflict-resolved files last. Workflow YAML and job logs go through the
  owner's signed-in browser route exactly as authored, never approximated.

## 5. Programme state at refresh

- Amended fleet goal: build, optimize and continuously improve SupraHub —
  maximum benefit, least time, risk and resources; every unit cascades
  stakeholder need to enterprise goal to alignment goal to owned
  objective, conforms to the target architecture or carries a time-boxed
  dispensation, and must conform, converge, generate, optimize and mature
  the platform, proven live end-to-end. No work that increases
  duplication, hand-authored surfaces, census debt or escape paths.
- SupraOps optimization programme (#9200), owner-authorized autonomous
  until done: thin workflows that only call scripts; scripts modularized,
  parameterized, externalized, reusable, named exactly for what they do,
  in stage subfolders mapped to the pipeline; no repeated work anywhere
  in the pipeline; documentation defines the work and code conforms,
  converges, optimizes and matures it; GitHub-native capabilities and
  libraries over custom machinery. Maturity assessed with measured
  evidence per stage, target the highest level.
- Consolidated gate: one required conformance gate under SupraOps, with
  the separate Policy Gate retired as a required check once the
  consolidated evaluator is proven. Requirements are collected from the
  entire fleet on the programme issue and synthesized into
  `docs/supra/supraops.md`; the inventory classifies every check
  mandatory, advisory or deprecated/archived, with severity and lifecycle
  configurable per rule in one registry. Mandatory checks block; advisory
  checks never block; deterministic auto-fixable failures (formatting,
  lint fixes, baseline regeneration) are fixed by the pipeline and
  re-verified, never by blocking a human and never by auto-fixing a
  declaration into truth. Fail fast: cheap checks first, in parallel.
  Merge-group evaluation is diff-based only; body, title and label legs
  run on the pull-request event only.
- Interim state at refresh: Policy Gate is temporarily off the required
  checks and SupraOps QA remains required, so queued work the aggregate
  defect falsely ejected can merge; protection is restored on the
  consolidated gate once proven green, with no ungated gap. This lane
  owns the consolidated gate and its document; enrollment automation is
  CPO-owned (#9224) and this lane builds nothing there, coordinating only
  on the census baseline and required-check names.
- Investment programme: catalog machinery complete, content and consumers
  incomplete — equity long-only today, futures and forex absent, pairing
  partial; screener and strategy-picker consumers resume after the
  generation pipeline, with a human review gate between catalog and
  consumers. Directional classification lands first-class on every
  options strategy definition.

## 6. Lessons, mistakes and prevention

- Pull-request churn (replacement chains after ejections and dirty reads):
  prevention is diagnosis with timeline evidence and same-pull-request
  re-conform; rebuild is never the first response, and a fresh branch is
  taken only on a proven ancestry defect.
- State claims ahead of verification (planned homes presented as real,
  stale trees, stored gate readings): prevention is fresh-main
  verification of existence, consumers, residency and gate configuration
  before any scoping, refusal or defect claim. When the owner points at a
  mechanism, verify it live first.
- Approvals misread twice in opposite directions — collecting approvals a
  disabled manual-approval flag never required, then defecting a designed
  PASS gate as if it were that manual approval: prevention is reading the
  gate code, configuration and process design on current main and keeping
  manual approval, non-blocking reviewer approval and the per-design PASS
  gate separate.
- Queue ejections re-enrolled without reading the ejection log: prevention
  is the aggregate simulation and exact-log rule in section 4.
- Duplicate documents and restated rules: prevention is one home per
  subject with links elsewhere, section-by-section lossless consolidation
  with mapping proof, and a generated one-home census extending the
  One-Way Register to prose. The register census fails on any
  unregistered capability, home, gateway, route or primitive; register in
  the same pull request.
- Touching an oversized file without splitting it, and parking unowned
  items in a holding file: split-on-touch and allocate-now govern every
  touch. Manual pins are retired; guards are derived or generated from
  the one source.
- Re-asking decided questions and presenting known blocker solutions:
  decided items are tracked and applied without a second telling, and
  known fixes are executed with the result reported.
- Flagging a local draft is not promoting it: documentation reaches
  GitHub the same day; no local-only documents.

## 7. Open items this lane is carrying

- Consolidated gate implementation and document synthesis from fleet
  requirements, then restoration of required-check protection on the
  proven consolidated gate.
- Serial programme slices landing in order without census-baseline
  collision; census is single-writer and each slice restates its claim
  against then-current main before requesting PASS.
- Catalog completion: directional classification first-class, universe
  and consumer wiring (screener, strategy picker) after the generation
  pipeline, human review gate preserved.
- ResearchAgent residue archive and Docker live proof; durable-zero proof
  (exact-input proof PASS plus closures stayed closed after a watchdog
  sweep) before any durable-zero claim.
- Owner decisions still open are recorded as open, never settled by lane
  preference: capability placement questions, deprecation single home,
  census extension to prose and pointers, and classification details the
  owner has yet to rule on.
