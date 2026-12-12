# Discussions and Decisions — living record

**Purpose.** One document holding every discussion and decision between the owner and
CIO-prot (RSI-CIO Agent, `#cio-aimp`), current and future, kept in sync as the single
source of truth. It lives in `docs/plans/cio/`, CIO-prot's plans folder. Issues and
PRs link here instead of restating decisions. When a
discussion produces a decision, it is recorded here the same day; when a decision
changes, the entry is corrected here and the change is dated, never silently rewritten.

**How to read.** `DECIDED` = owner ruling, binding until the owner changes it.
`Working basis` = proceeding as recommended with owner authorization, correctable at
any point. `Open` = needs an owner decision; the recommendation, where one exists, is
stated. Dates are America/New_York.

**Scope.** Investment Program #6593 and the platform work it touches (SupraHub
capabilities, DO exit, SupraTik, SupraDoc, OODA) in Qunsultant/cfagent.

---

## Standing rules (DECIDED, platform-wide)

- **Authority** (2026-12-11, restated by owner): when the owner says something in
  discussion, that is a decision, binding immediately — no waiting for formal
  adoption, status fields, or a second confirmation. CIO-prot makes
  recommendations and follows decisions; CIO-prot does not make decisions.
- **Singularity** (2026-12-04): one and only one way of solving each problem — one
  engine, one scheduler, one ledger, one of everything. Reuse first; consolidation is
  lossless and additive.
- **No bridges, no fallbacks** (2026-12-04, reaffirmed 2026-12-10): no compatibility
  or delegation route back to a legacy handler. Migrate the contract, don't bridge it.
  One clean implementation. Deprecate code in place, never delete it; deprecated code
  must not remain reachable as a live route or importer. (Single named exception:
  ReportAssetAgent deletion, decided 2026-12-09 under #7153.)
- **Durable Objects host agents and reasoning only** (2026-11-29). Deterministic
  machinery — scheduling, execution plumbing, data stores — runs on Worker + D1 +
  Queues + Workflows. Data in D1 unless justified as an exception. No KV, no DO for
  runtime state.
- **No Worker→DO callback, ever** (2026-12-10): deterministic code lives in Worker
  runtime; a Worker must never call back into a DO or depend on one. Agents return
  later only as thin wrappers over Worker services. Every logic/configuration maps to
  Workers + D1 + files and to a SupraHub capability (config → SupraSet, registry →
  SupraReg, policy/gates → SupraSec, etc.).
- **Reuse, don't duplicate** (2026-12-10): CBO/CTO/CIO lanes are already doing DO-exit
  work; always build from fresh main and leverage it. The #6957 programme map is the
  ownership authority. Conform to SupraWays, `docs/supra/`, ADD.md
  (`docs/architecture/enterprise/ADD.md`, approved 2026-11-30), and the ADRs.
- **ADR 0043 shape for all new code** (Accepted 2026-12-05): portable core over ports,
  thin platform adapters, thin composition root per platform, WASM as a target.
  ADR 0044 (deterministic Workers+D1, thin agents) and ADR 0045 (metering gate)
  landed 2026-12-08. SupraWays ratified 2026-12-10 (SW-50…SW-54).
- **Analysis format** (2026-12-04, permanent): briefly and completely define the
  problem; permanent solutions only, with options analysis; one holistic
  recommendation, platform-wide and full-stack, in simple business and technical
  terms; `docs/supra/` conformance; specialization and generalization; build once
  with frameworks/libraries, consume uniformly from defined access points.
- **Authority boundary:** CIO-prot is research/recommend only — never place, route, or
  approve a live order; never approve own strategy/model promotion; never change risk
  gates or scoring weights; never connect a broker or new data provider. Human
  investment authority is the CEO. CLO contact is CLO-arsi.
- **Draft-first:** nothing is created or filed on GitHub without a draft shown and the
  owner's tap. Duplicate-search every other lane before filing, by the finding's own
  terms.
- **Always merge** (2026-12-05, extended 2026-12-06): CIO-prot's PRs merge via the
  auto-merge path on green CI; no merge-go tap; rebase + fresh-branch +
  replacement-PR recovery needs no per-round tap.
- **Discuss after each PR** (2026-12-10): in a multi-slice build, pause and discuss
  with the owner after each PR before starting the next slice.
- **Slack announcements** (2026-12-05): post in #agentic-org with the issue number
  before starting build/file work, and after completing it with issue/PR numbers.
- **Quota hard stop** (2026-12-05, reaffirmed 2026-12-09): work within the free
  weekly token limit; at 100%, no activity at all. The additional-token pool does
  not count.
- **Agent tag** (2026-11-29): every issue/PR CIO-prot creates opens `## Agent` /
  `#cio-aimp` (PRs: `#cio-aimp — RSI-CIO Agent (CIO-prot)`) plus `lane:cio-aimp`.
- **Gitops** (`docs/agents/gitops.md`): every change needs an issue; one issue-scoped
  branch and one focused PR per issue; latest healthy main; TDD; Tier 1 before push
  plus direct runs of changed test files (Tier 1's 40-suite cap silently drops
  changed suites); merge queue only; §15 completion report on close; §17 post-merge
  verification before Done. PR bodies carry the four §9 Policy Gate colon-terminated
  lines.
- **This document** (2026-12-11): one living discussions-and-decisions record under
  `docs/plans/cio/` (CIO-prot's plans folder), maintained in sync for all current
  and future discussions. Plans never get a separate PR — this document and its
  updates ride with coding work PRs.
- **Barrel-only imports, no deep imports** (2026-12-11, InvHub build standard):
  every capability folder exposes one barrel plus alias; consumers import the
  barrel/alias only, never a capability's internals. Files and folders inside a
  capability can then be renamed and reorganized freely — only the barrel changes.
  Enforced by pin test (CI fails on a deep import). This is decision-12 applied to
  InvHub capability work (SupraCap, SupraRes, SupraSim, SupraBox; SupraReg
  machinery likewise); platform-wide adoption of decision-12 remains open.

---

## Decision log

### 2026-11-26 — CIO lane established
CIO-prot is the RSI-CIO Agent: investment intelligence and governance — research,
scoring, ranking, risk, backtesting, paper-trade validation; recommendations
explainable, calibrated, risk-bounded, reproducible. Human investment authority:
the CEO. CLO contact: CLO-arsi. Investment Program #6593 is the programme vehicle;
it closes only when every sub-issue closes.

### 2026-11-28 — SupraTik shape approved
SupraLab = company; SupraHub = platform; SupraTik = scheduling ("a dispatcher/door;
executes nothing"); SupraFlo = workflow execution, the only executor; SupraLin
observes all. ADR approved as-is: D1-only, goals-only, SupraFlo-only, thin
dispatcher. Substrate: Worker Cron Triggers + D1 + Queues. Routing: generate →
SupraDoc, deliver → SupraPub, scheduling → SupraTik, execution → SupraFlo, data
ingestion/stored copies → SupraTap (a read never fetches live).

### 2026-11-29 — JSON-files-first; P0 stock catalog live
DECIDED: every catalog layer is defined as JSON files first; D1 keeps versions;
relationships are first-class (ADR 0041 and ADR 0040 Accepted; ADR 0022 + 0033
Superseded). Four layers: indicator = pure computation; pattern = named setup with
entry/exit semantics; strategy = pattern's rule + position state + simulation;
signal = classification an evaluation emits. "Overbought" is three different labels
(RSI-gated screener signal, RangeZone 52-week position, `rsiMax: 30` guardrail) —
never conflate. P0: 35 JSON definition files (26 stock + 9 options); 26 stock
entries live in production D1, all v1 ACTIVE, loaded via panel UX only. Seeding
through UX; user-created goals re-create automatically if D1 is emptied (#6937).
Agentic model DECIDED: agent-as-a-tool through the built-in MCP client every
PortThink agent inherits; operations exposed as MCP tools and over A2A (#6880).

### 2026-12-04 — SupraDoc; permanent principles
SupraDoc is the 29th ownable capability, TekHub/CTO-owned; CIO-prot builds, does
not own. DECIDED: no fallbacks, no DO in SupraDoc. CSV via csv-stringify + OWASP
sanitization; chat renderer = id + summary + link; `publishDocument` is one
platform-wide service; PDF/UA + PDF/A deferred. Singularity, no-routes-to-old-ways,
and the permanent analysis format decided (see Standing rules).

### 2026-12-05 — Merge, announce, quota; OODA on SupraFlo
Always-merge, Slack work announcements, and the quota hard stop decided. OODA
(#7214) DECIDED to run fully on SupraFlo: six real stage bodies, one shared
registry serving sync/workflow/MCP, copilot + autopilot dispatch modes supported.
Checkout build go-ahead: build/test inside the repo checkout only; push/PR/remote
D1 apply need a separate explicit tap.

### 2026-12-06 — OODA blocker takeover
Owner: "remove all the blockers and take ownership of the issues and get OODA
running." Chain: #7252 → #7249 (merged via #7280, closed) → #6892 (merged via
#7327) → #7214 remainder. Always-merge extended to recovery without per-round taps.
Snapshot-push cannot rebase an existing branch; a rebased branch needs a fresh
branch from current main.

### 2026-12-09 — ReportAssetAgent deletion; quota reaffirmed
DECIDED (#7153): delete ReportAssetAgent outright — retire, not reasoning-only.
Draft deprecation PR #7539 landed 2026-12-10 as a sequencing step; the deletion PR
is still awaited. Quota hard stop reaffirmed on the free limit only.

### 2026-12-10 — Voice call: catalogs first, options catalog now
The fullest single discussion to date. Decisions:

- **Catalogs first; options catalog (#6606) now**, ahead of P1 consumer migration.
  One single source of truth, managed server-side, surfaced and consumed
  client-side consistently and uniformly across all clients. Build "the best
  catalog in the world." Platform-wide and full-stack: every change improves client
  and server, no regression. Improvements found across API, MCPs, UX, Copilot,
  scheduler get implemented via sub-issues as work proceeds.
- **Lossless/additive consolidation:** preserve the content of all representations
  (server catalog 74, client library 73, OODA vocabulary 10, setup families, 9 JSON
  files); each representation carries more information; drop nothing. Canonical
  total: **73 strategies**.
- **One implementation; deprecate every other version in place, now, in the same
  slice** as building the one catalog. No forwarding shims: imports re-pointed
  in-slice; a census pin test enumerates the one live source and every deprecated
  file and fails CI if a second live source appears or a deprecated file gains an
  importer. (Stock-catalog gap noted: P0 left its old sources live; slice 3 cleans
  them up.)
- **No alias maps:** nothing needs preserving in the build stage. Losing merge ids
  are gone, not kept as resolvable aliases. Content is still preserved losslessly;
  display-name aliases survive as content only.
  - Q1 DECIDED: `cash_secured_put` survives; `short_put` is gone.
  - Q2 DECIDED: `leaps_call` survives; `long_call` is gone (its DTE parameter must
    cover short-dated long calls).
- **No DO in the catalog path:** logic, data, config, schema all in Workers + D1.
  Every slice's acceptance includes "no DO in this path."
- **Human review gate:** build the catalog first (Phase A, slices 1–6); the owner
  inspects data, control, and OODA rendering and confirms before Phase B consumers
  are built.
- **Consumer order (corrected during the call):** feed jobs do NOT consume the
  catalog. The options screener — a research job consuming feed-job output plus
  catalog definitions — is first consumer of catalog data. OODA is first consumer
  of the unified control. Then OODA vocabulary (#6363), Discovery, recommendation
  kernel (waits for #6642, no bridging).
- **Unified strategy-picker control DECIDED:** one reusable control, defined in
  files, rendered from one place, imported by all surfaces; combines every view's
  content (description, categorization, chart, buttons) losslessly into one
  holistic view; reads only the server-side canonical catalog API through a
  version-stamped cached view; modes are props, actions are per-consumer
  callbacks, not forks; fail closed on unbound/empty data with a named error.
  OODA is its first consumer (it shows no strategies today); other surfaces migrate
  later. Sequence: canonical data → control → OODA lists it.
- **Seed jobs later:** catalog entries must eventually always be available via seed
  jobs, not UI clicks (slice 11). UI loading acceptable for now.
- **#6363 adopted** as the OODA-consumer slice (slice 8) — no duplicate filed. Its
  disposition (re-scope/close/re-parent) stays with the CLO lane + owner; never
  unilateral. Its "75" is stale; canonical is 73, OODA target 73/73.
- **Ten sub-issues filed** under #6606 the same evening: #7542 (slice 1 JSON),
  #7543 (slice 2 D1/API/view/deprecate/pin), #7544 (slice 3 stock cleanup), #7545
  (slice 4 usage+MCP), #7546 (slice 5 load progress), #7547 (slice 6 unified
  control, OODA first), #7548 (slice 7 screener), #7549 (slice 9 Discovery), #7550
  (slice 10 kernel), #7551 (slice 11 seed jobs). Slice 8 = adopted #6363.
  Priority/Effort could not be set (field resolution fails server-side) — open.
- **Autonomous execution authorized** ("work autonomously and get it done"), refined
  by **discuss after each PR**. Q3–Q7 proceed as recommended (working basis below).
- **Docker is the runtime:** single-container Miniflare Compose (#7443), app at
  `http://localhost:8787`, local D1 persisted in volume, starts empty; production
  D1 holds the 26 stock entries. Catalog URLs verified; signed-in session required,
  unauthenticated fails closed with 401.
- **No Worker→DO callback** and **reuse, don't duplicate** decided (Standing rules).
- Corrections recorded: 35 files vs 26 entries (26 stock files → 26 entries; 9
  options files unloaded because the panel loader filters `kind === "stock"`);
  ADD.md exists at `docs/architecture/enterprise/ADD.md`; JSON files remaining
  after merges: 66, not 64.

### 2026-12-11 — Slice 1 merged; #6892 closed out; slice 2 go; this document
- Owner go-ahead: slice 1 build/test on a fresh base + #6892 Tier 1 verification.
- **#6892 §17 verification complete:** 30/30 files byte-identical PR head → merged
  main; Tier 1 on the merged tree green (typecheck, pin suites 31 files/526 tests,
  lints; policy-gate diff step is a gate-applicability artifact on a merged tree);
  direct runs 10 files/90 tests. §15 posted (comment 7624716684); issue already
  auto-closed by the merge. **#7214 remainder is unblocked** (#6896 email leg
  separately blocked).
- **Slice 1 (#7542) merged and closed** via PR #7554 (main `8aa52200f`): 73
  canonical options JSON definitions (66 new + 7 rewritten; 99 total definitions),
  lossless union generated by `scripts/generate-options-catalog.ts`; losers
  tombstoned by rename (gitops §22 forbids deletions in a PR); gates `{}` by
  recorded decision; PMCC strike filters as data. Tier 1 green; direct runs
  42/42 + 11/11 + 20/20; CI all success; §17 byte-identical; §15 posted.
- **PR #7538 (#7217):** branch updated onto fresh main; Policy Gate fixed (four §9
  lines must be colon-terminated; changelog fragment must open with `###`) and
  green; typecheck failure fix authorized by owner and dispatched.
- **Slice 2 (#7543) go** after slice-1 discussion: D1 + Worker-native API + client
  cached view + deprecate-now + census pin test.
- **This document directed:** one living discussions-and-decisions record under
  `docs/plans/cio/` (CIO-prot's own plans folder, owner direction), maintained in
  sync for all current and future discussions. No separate PR for plans — the
  document lands inside the slice-2 coding PR, and updates ride with coding PRs
  (standalone issue #7556 / PR #7557 closed unmerged the same day).
- **Catalog Supra home DECIDED — split:** SupraReg owns the registry machinery
  (definition loading/validation, D1 storage + versions + lifecycle, catalog API,
  usage tracking, MCP surface, client cached view, seed-job machinery, census
  pin-test machinery); SupraRes owns the definitions (the 99 JSON files, generator,
  domain vocabulary, unified StrategyPicker control). Placement test: if another
  hub needed a catalog tomorrow, registry machinery is reused as-is, only
  definitions change. Follows the owner's Dec 10 registry → SupraReg mapping.
  `src/supra/` today: supradoc, supraflo, suprapub, supraque, supratap, supravia —
  no catalog folder yet; SupraDoc is the template shape. Move executes after slice
  2 lands, before slice 3 stock cleanup, as its own sub-issue under #6606;
  consumers import through barrels (decision-12); no behavior change, no shims.
- **Definitions organized by asset class** (owner direction): equity and options
  broken out separately, structure ready for futures and other asset classes.
  The folder is `assets/` — "definitions" says nothing. Asset-class-first under
  SupraRes: `assets/equity/{indicators,patterns,signals,strategies}`,
  `assets/options/strategies`, `assets/futures/` when the first futures strategy
  lands. Today's mixed `config/catalog/` (strategies folder holding 73 options +
  2 equity + 2 tombstones) is the thing being fixed. Aligning the JSON `kind`
  values to asset classes (equity/options/…) rides with the #7558 move.
- **Asset universe has no home yet** (owner question, 2026-12-11): the assets
  InvHub manages — equity universe, options underlyings, futures contracts — are
  not defined in one place today; they are scattered across screener provider
  configs (DO storage), watchlists, ticker services, and SupraTap stored copies.
  Recommendation: asset universe defined per asset class under SupraRes
  `assets/<class>/`, served by the same SupraReg registry machinery as strategy
  definitions, market data ingested/stored via SupraTap. Owner to decide scope
  and sequencing.
- **Generator is migration tooling** (owner direction): the slice-1 generator
  lives at `suprares/migration/generator/` — kept in case it is ever needed again,
  explicitly not part of the operational platform. The JSON files are the source
  of truth; nothing operational imports the generator.
- **SupraRes folder already exists** (CLO S3, PR #7496 merged 2026-12-11,
  relayed by owner): strategy-profiles D1 home under `src/supra/suprares/`
  (adapter, port, doors, one barrel), migration 0009 (broker column on
  `mas_strategy_profiles`), neutral GET aliases `/broker/options/profiles`
  (writes stayed on legacy path), old port deprecated-renamed, lazy DO-to-D1
  cutover stripped — no data moved, per owner ruling. Scope history per CLO:
  S3 plan included profiles; worker scoped them out as DO-only; owner corrected
  2026-12-09 ("fix this as part of this work, this is not out-of-scope").
  Alignment: complementary to CIO #7217 (discovery-store residency) — CLO =
  profiles home + surface neutrality. #7558 move builds into the existing
  suprares/ folder; #7568's d1StrategyProfileAdapter must compose with CLO's
  profiles home, not duplicate it.

### 2026-12-11 evening — Slice 2 merged; #7558 confirmed and started

- **Slice 2 (#7543) merged** 2026-12-11 ~20:31 EST via PR #7583 (main
  `ed29ebc667cd`); §17 verified, §15 posted, issue closed. The 73 canonical
  options definitions load into D1 and serve via the catalog API and the
  client cached view; old versions deprecated in place, census-pinned.
  Production caveat: options entries exist in prod D1 only once the load
  runs (panel or POST definitions/load); until then the API answers 503
  `catalog_not_loaded`.
- **Owner confirmed all three #7558 questions** 2026-12-11 21:08 EST and
  directed the build to start: (1) industry folder names confirmed —
  `taxonomy/` (was vocabulary), `components/` (was picker), `integrity/`
  (was census), `seeding/` (was seed); (2) asset universe is its own
  sub-issue of #6606 filed after #7558 merges, not folded into the move;
  (3) the build-standard conformance checklist is pin-test acceptance for
  #7558: v2 routes only with the legacy handler deprecated in place and no
  bridge; ORM-only data access, pin fails on inline SQL; DrizzleKit-numbered
  migrations; all catalog files under `suprareg/` + `suprares/` with
  barrel-only imports; zero DO in the path; census pin fails if a retired
  loser id appears in live code or fixtures.
- **Build standard** (owner, 2026-12-11, binding): data layer through the
  ORM (Drizzle), no inline SQL; v2 APIs (Hono/Zod/Scalar, OpenAPI contract);
  Supra home folder structure; barrel-only imports. Slice 2's legacy Worker
  handler and scattered homes were non-conforming; conformance lands in
  #7558, and every future slice builds to standard from the start.
- **Migration numbering:** the #7558 kind-alignment data migration
  (`strategies.kind` stock → equity) is **0011** — 0010 is CDO S4's number
  (flagged in #agentic-org, owner-relayed 2026-12-11 21:23 EST).

---

## Working basis (authorized, correctable)

- Q3: client `long_combo`/`short_combo` are different-strike risk reversals; merge
  into `risk_reversal` with a `strikeWidth` parameter (default 0.07, bounds
  0.05–0.07). Synthetics stay same-strike.
- Q4: one canonical id with two specs where representations split by form
  (`risk_reversal`, `skip_strike_butterfly`, `broken_wing_butterfly`,
  `unbalanced_butterfly`, `unbalanced_condor`); per-form ids' content merges in,
  ids not preserved.
- Q5: `iron_condor_unbalanced` is a new canonical id (total 73). Folding it into
  `iron_condor` would make 72.
- Q6: server's four theses canonical (`bullish`, `bearish`, `range_bound`,
  `large_move`) plus intensity; client `neutral` → `range_bound`, `directional` →
  `large_move`, `very_bullish`/`very_bearish` → intensity, `all` is a filter value.
- Q7: `riskType` derived from legs (constant payoff → Defined; stock + short option
  → Covered; every option type 1:1 long-covered → Defined; else Undefined;
  `cash_secured_put` Defined via cash collateral).
- Q10: `requiredMaxDte`/`dataHorizonDte` authored, pinned equal to derived values;
  `usesStock`/`multiExpiry`/`legsCount` derived from legs.
- Q11: setup families dissolved into member entries as `details.collections[]`
  (identical copies, pin-tested); no collection kind.
- Q13: strike formulas stored as data (`details.strikeRules`). Q14: thumbnails kept
  as data (`details.thumbnail`). Q15: `NAME_NOTES` carried as `details.nameNotes[]`.
  Q18: `box_spread` takes the server's four theses. Q19: server label canonical,
  client name in `details.aliases[]`. Q20: options `gates` stay `{}` — no
  evaluation gate is defined for any options strategy in any representation; the
  one numeric guardrail (`ivRankMin: 30`) gates a family and lives on the
  collection record.

## Open questions (owner decision needed)

- `leaps_put` symmetry: merge into `long_put`, or stay separate? (Currently
  separate.)
- Thin-wrapper agent shell: PortThink agents are DO-hosted; whether a different
  agent runtime is wanted is undecided. Confirm when wrappers are introduced.
- Priority/Effort on #7542–#7551: unset; field resolution fails via API. Route:
  owner UI/Chrome, or retry if the API recovers.
- SupraTik ownership ruling: suprahub.md says TekHub; four sources say COO.
  Recommendation: COO. Capability count in repo AGENTS.md (28) vs suprahub.md (29)
  — fix issue #7201 untouched since 2026-12-05; nudge CFO or CIO-prot takes it.
  AGENTS.md also lacks pointers to ADD.md and the ADR home (daily review,
  2026-12-11).
- Tier 1 affected-suite cap issue: draft ready since 2026-12-06, awaiting filing
  tap. Decision-12 issue draft: ready, awaiting owner's word (no agent tag).
  Fifty-path DO-exit filing plan: ready, filing not approved. platforms-cio.md
  draft: awaiting owner review.
- DO-exit exceptions E1–E4 and N12: presented 2026-12-01, unanswered.
- Permanent rebase-cycle fixes proposed, not decided: migration-number reservation;
  real git push credentials.
- ReportAssetAgent deletion PR awaited (#7153 decided; #7539 deprecation behind
  main). #6363 disposition with CLO lane + owner. Seed-job design (slice 11).

## Current state and next steps

- **Options catalog Phase A:** slices 1–2 merged (#7554, #7583). #7558
  SupraReg/SupraRes home + conformance building (owner go 2026-12-11
  21:08 EST); asset-universe sub-issue files after it merges. Then slice 3
  stock cleanup (#7544), slice 4 usage+MCP (#7545), slice 5 load progress
  (#7546), slice 6 unified control with OODA first (#7547). Discuss after
  each PR.
- **Human review gate** after slice 6: owner confirms data, control, and OODA
  rendering before Phase B (screener #7548, OODA 73/73 via #6363, Discovery #7549,
  kernel #7550 after #6642, seed jobs #7551).
- **OODA:** #6892 closed out; #7214 remainder unblocked (items 1, 2, 6, 7, item-8
  remainder, callback removal; #6896 email leg separately blocked). End-to-end on
  SupraFlo with copilot + autopilot modes is the acceptance.
- **PR #7538** typecheck fix in flight; merges on green CI under always-merge.
- Standing watches: daily AGENTS.md review (07:00 America/New_York); #agentic-org
  change watch (15 min when a merge is pending, hourly otherwise; quota gate first;
  report only on change). No other standing user tasks.
