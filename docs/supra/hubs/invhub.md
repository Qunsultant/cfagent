# InvHub — the investment and portfolio platform

**Status:** Hub document, 2026-12-20. Program: Composable Platform
Program #7665; SupraCap #7692, SupraRes #7693, SupraSim #7694,
SupraBox #7695. Investment Program #6593 is the domain program this
hub serves.
**Capability map:** [`supralab.md`](../supralab.md). **Platform definition:**
[`suprahub.md`](../suprahub.md) §1 (ownership), §3 (hub detail).

Governed by [`supralab.md`](../supralab.md) §1 governing rule: every change is
full-stack and platform-wide by default, defined and implemented once and
only once, and reused without duplication; exceptions require named grounds.

InvHub is the investment platform of SupraHub: one hub, four capabilities.
It researches, screens, simulates, and sizes — and stops there. InvHub
recommends; it never places, routes, or approves a live order. Order
execution is OpsHub's (SupraExe performs as an authorized step inside a
SupraFlo run), risk refusal is GRCHub's (SupraPre), and the verdict on
whether a strategy performed is SecHub's (SupraAud). The human investment
authority is the CEO.

**Hub-document pattern:** this document follows the SecHub pattern — one
`docs/supra/hubs/<hub>.md` per hub defining the hub, its capabilities,
gateway, deployment, and ownership, indexed once from `suprahub.md`, with
capability detail staying in the capability documents. No duplication:
this document defines the hub; capability documents define the
capabilities.

## 1. Capabilities owned

| Capability | Document | Owns |
|---|---|---|
| SupraRes | [`../suprares.md`](../suprares.md) | Screening and research: every screen that selects symbols from a universe, every hypothesis and research artifact, every discovery run that turns data into a candidate. Owns the investment catalog definitions (indicators, patterns, signals, strategies) as clean data; SupraReg owns the registry machinery that stores and serves them. Base-platform capability. |
| SupraCap | [`../supracap.md`](../supracap.md) | Capital and position allocation across strategies: how much, how many positions, whether to allocate within its mandate. It sizes; it never places an order. |
| SupraSim | [`../suprasim.md`](../suprasim.md) | Strategy evaluation and simulation before capital is risked: backtests and paper-trade validation. Simulation is part of the investment strategy lifecycle (research → simulate → judge → allocate → execute); SupraAud keeps the verdict, not the rehearsal. |
| SupraBox | [`../suprabox.md`](../suprabox.md) | Isolated sandbox compute: bounded, isolated execution for research, evaluation, and agent work, separate from production runs. SupraBox is sandboxing, not research — it does not ask the research questions (SupraRes) and does not judge (SupraSim, SupraAud). |

Capability detail lives in those documents and is not repeated here.

The catalog is document-first: the Investment Research and Strategy
Selection Framework (`docs/architecture/domains/business/`) is the target-state
specification, and the catalog conforms to it through #7711 under #6606.
Definitions are JSON files first under
`src/supra/suprares/assets/<asset-class>/<kind>/` — 99 active definitions
(26 equity, 73 options) plus 2 tombstones at this writing; the census
pins, not this document, are the count of record.

## 2. Gateways

Consumers reach InvHub only through gateway — V2 API and MCP generated from
one field-level zod schema per operation, same validation, authorization,
and audit on both transports:

- **Catalog gateway** — definition read/list through SupraReg's registry
  (one registry; entries default active, `disabled` is the reversible
  off-switch). The active-only options view
  (`GET /api/trading/options/catalog`) serves options definitions today.
- **Screener gateway** — the SupraRes screener operations (stock and
  options screens, strategy reports) in `src/supra/suprares/gateway/`,
  registered in the One-Way Register. The options screener is the
  catalog's first data consumer (#7548).
- **Selection gateway** — the one strategy-picker control (#7547) is the
  single selection surface every consumer uses; OODA (#7214) is its
  first consumer. Every options strategy carries the directional
  classification (very_bearish, bearish, neutral, directional, bullish,
  very_bullish) first-class at selection time.
- **Simulation gateway** — SupraSim evaluation runs execute on SupraFlo;
  results record through SupraRec. Paper-trade validation only.

Generated InvHub surfaces (Fluent, #7970) render definitions as data and
bind pickers to SupraReg/SupraRes gateway; they hold no second copy of
catalog content.

## 3. Deployment

**Docker only.** InvHub runs inside the single-container SupraHub
Miniflare composition (`http://localhost:8787`); there is no cloud
deployment. Capability homes live under `src/supra/<capability>/` behind
one barrel per capability (`@supra/res`, `@supra/cap`, `@supra/sim`,
`@supra/box`), barrel-only imports, census-pinned by the One-Way
Register (`tests/one_way_census_7048.test.ts`): SupraRes is
base-platform, SupraCap/SupraSim/SupraBox are extensions.

Deterministic machinery runs on Worker + D1 + Queues + Workflows;
Durable Objects host agents/reasoning only, and no Worker calls a DO.
Research execution runs in SupraFlo residency; the research task ledger
moves to D1 under SupraRec's run-ledger contract (#7895), so SupraHub
runs with no DO dependence.

## 4. Ownership

- **Hub owner:** CIO (CIO-prot, `lane:cio-aimp`). Investment authority
  stays with the human CEO; the CIO lane researches, scores,
  recommends, simulates, and paper-trades — it never approves its own
  strategy promotion and never changes risk gates or scoring weights.
- **SupraDoc:** built by this lane (#7153 deletes ReportAssetAgent
  outright, then #7192's multi-sheet tabular API); ownership sits per
  `suprahub.md` §1 — TekHub on main at this writing, with the
  2026-12-17 reallocation to OpsHub (TekHub runtime stewardship) riding
  PR #7918. CIO-prot builds SupraDoc; it does not own it.
- **Daily governance:** InvHub capability programs (#7692–#7695) report
  movement or named blockers under the Composable Platform Program
  rotation (#7665).

## 5. Boundaries

- Within InvHub: SupraRes asks the questions (screens, research),
  SupraSim rehearses the answers (simulation), SupraCap sizes the
  commitment (allocation), SupraBox isolates the work (sandbox). One
  lifecycle, no duplicate logic.
- InvHub requests orders; OpsHub performs them. SupraPre gates them;
  SupraCap sizes them. A recommendation is not an execution.
- SupraRes is not SupraRec: SupraRes defines screens, SupraFlo executes
  the runs, SupraRec records them. SupraReg owns registry machinery;
  SupraRes owns definitions.
- A human review gate sits between the catalog and its consumers: no
  definition reaches a live consumer path without it, and no strategy
  promotion is self-approved by this lane.

## Consolidation note

This document consolidates the CIO lane's platform substance (drafted
2026-12-04 as platforms-cio) into the hub-document home
`docs/supra/hubs/invhub.md`, indexed from
[`suprahub.md`](../suprahub.md). Stale items corrected on consolidation:
the catalog is 99 definitions across equity and options (not 26
equity-only entries); the catalog home merged 2026-12-13 (#7704) and
loaded 99/99 active on Docker; SupraTik is OpsHub-owned with TekHub
runtime stewardship (owner ruling 2026-12-12); SupraRes is
base-platform (owner ruling 2026-12-11).

## 6. Areas building / optimizing / retiring

- **Building:** Investment Program #6593 — the catalog-first build:
  registry machinery complete, content and consumers completing through
  #7711 (directional classification, equity completion, futures/forex
  first definitions) under #6606. Enables: one catalog every
  screening/evaluation consumer migrates to.
- **Building:** ResearchAgent elimination (#7895) — phase 1 moves the
  research task ledger to D1 under SupraRec (PR #7918, verified,
  landing on the owner's ordering); phases 2–3 retire the remaining DO
  entry paths and archive the class. Enables: SupraHub with no DO
  dependence.
- **Building:** OODA (#7214) fully on SupraFlo — all six stages compute
  in SupraFlo residency; the remainder is elimination phase 2. Enables:
  one executor for the research loop.
- **Building:** catalog consumers in order — options screener (#7548,
  first data consumer), StrategyPicker (#7547, OODA first), MCP tools
  (#7545), Discovery (#7549), kernel (#7550), seed jobs (#7551).
  Enables: the same definitions, scoring, and calibration across
  stocks and options.
- **Building:** SupraDoc #7153 → #7192 (after #7544/#7640). Enables:
  one report-generation path for every run, no DO.
- **Optimizing:** catalog load (~76s, #7546) and SupraRes core
  convergence (pure evaluation logic out of the gateway into `core/`).
  Enables: a load that does not look hung; one interpreter engine.
- **Retiring:** ResearchAgent (outright archive, no thin shell);
  ReportAssetAgent (#7153, outright deletion); the client-side
  strategy library duplicate (deprecated in place; consumers migrate
  to catalog gateway). Enables: one of everything, no route back to the
  old way.

## 7. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | Directional classification incomplete: intensity on 10/73 options entries, `directionalClass` not yet first-class in definition files; `risk_reversal` primary class undecided | #7711 slice 3 + owner call on `risk_reversal` | Selection by market view on every options strategy |
| 2 | Equity long-only at every layer; futures and forex at zero definitions | #7711 slices 5, 7, 8 | One framework across asset classes |
| 3 | Options screener and StrategyPicker not yet catalog consumers | #7548, #7547 (OODA first) | End-to-end screen → select → simulate flow |
| 4 | SupraRes `core/` is a boundary stub; evaluation logic sits in gateway and outside the home | Core convergence PR (extract, split-on-touch, behavior pinned) | One interpreter engine in the capability home |
| 5 | Catalog load ~76s with no progress shown | #7546 | A load that reports progress |
| 6 | `leaps_put` symmetry undecided; definition hygiene (prose, stale pointers) | Owner call; #7711 slice 4 | Clean-data census green |
| 7 | Seeding engine build awaits fleet convergence and the owner's build-go | SupraReg mechanism, SupraFlo executes | Entries always available via seed jobs, not UI clicks |

## 8. Sub-issues under #7048 One-Way

#7048 (CPO, "One-Way process: one register, one workflow, one way to build") is
the machine check for "defined once and only once": one register
(`tests/one_way_register.json` + `docs/architecture/enterprise/one-way-register.md`), a census
test that fails the build on a duplicate, workflow wiring, recipes, workerd tests,
drift inventory. The four InvHub capabilities are registered
(`ownerHub: InvHub`; SupraRes base, SupraCap/SupraSim/SupraBox
extensions). The six InvHub one-ways below are proposed for filing as
sub-issues under #7048 (draft-first; filing awaits the owner's tap).
Each registers one canonical one-way (canonical location, forbidden
alternatives, owning lane, enforcing test):

1. **One-Way: one strategy/signal/pattern catalog** — the SupraReg-served
   catalog is the only catalog (99 definitions, JSON-files-first). Value:
   no second catalog can be built; every consumer reads the same entries
   by id.
2. **One-Way: one screening engine** — one engine for stock, options, and
   goal screens. Value: no second screener; one lifecycle for every
   screen.
3. **One-Way: one scoring kernel** — composite scoring, ranking, odds, and
   calibration in one kernel. Value: one scoring truth; no per-consumer
   scoring.
4. **One-Way: one risk-gate register** — gates enforced identically across
   sync and sharded paths. Value: a gate cannot pass on one path and fail
   on another.
5. **One-Way: one outcome/calibration ledger** — thesis realizations feed
   calibration from one ledger (SupraRec). Value: calibration has one
   evidence source.
6. **One-Way: one report-generation path** — SupraDoc is the only report
   generation. Value: every run's reports come from the one engine.

## 9. References

- Platform definition: [`suprahub.md`](../suprahub.md) (§1 ownership, §3
  InvHub detail, §3B reverse index)
- Capability documents: [`suprares.md`](../suprares.md),
  [`supracap.md`](../supracap.md), [`suprasim.md`](../suprasim.md),
  [`suprabox.md`](../suprabox.md)
- Framework: `docs/architecture/domains/business/investment-research-and-strategy-selection.md`
  (landed with this document, #7725)
- Lane role: `docs/agentic-org/cio.md`; platform list:
  `docs/supra/hubs/README.md` §1
- Programs: Investment Program #6593; catalog #6606 / #7711; API
  conformance #7710 under SupraVia #7677; Composable Platform Program
  #7665 (InvHub programs #7692–#7695)
- One-Way process: #7048; register `tests/one_way_register.json`,
  census `tests/one_way_census_7048.test.ts`
