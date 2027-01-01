# SupraSku — the product-management capability

**Status:** Capability document, 2026-12-01. Issue: #7019.
**Capability map:** [`supralab.md`](supralab.md). **Product listing:**
§2 of this document (combined from the former product master,
2026-12-30, #9159).

## 1. Purpose

SupraSku owns the platform's products as managed items: the product master,
product codes (`PRD-<shortcode>`), the product lifecycle
(propose → build → optimize → retire), and the product↔capability mapping.
It answers **what** products exist and **which** capabilities each product
exercises. It executes nothing: SupraFlo executes, SupraTik decides when,
SupraQue carries signals.

**Boundary (owner, 2026-12-28): SupraSku only lists products offered.**
This document is that listing. It never carries planning, delivery or
tracking state; planning and delivery live in their own plans and issues,
and listing state never drives them.

- Issue titles validate `[Product: …]` against the product master (gitops
  title-governance amendment, in flight).
- A product without a code does not exist for planning purposes; a code
  without evidence is marked door-only or governance-only, never live.

## 2. Products and features — the product listing

SupraSku's product is the product listing itself, carried in this
section: 23 products with codes, evidence, features, capabilities
exercised, and lifecycle status. Features: code assignment, status
tracking (live / door-only / governance-only / retired),
product↔capability mapping, and title validation input.

### Product master — every SupraHub product, by code

**Status:** Product master, 2026-12-01. Issue: #7019.
**Capability:** SupraSku (this document owns the listing).
**Capability map:** [`supralab.md`](supralab.md).

Every product carries one product code (`PRD-<shortcode>`). Issue titles
validate `[Product: …]` against this master. Status is honest: **live**
(job/tab/door evidence on main), **door-only** (a door exists, no job or
tab), **governance-only** (governance surface evidence only).

Verified against `origin/main` `9b3ee8530` (2026-12-01 census).

| Code | Product | Evidence | Features | SupraStack capabilities | Status |
|---|---|---|---|---|---|
| PRD-STKSCR | Stock Screener | job `screener`/`stockscr`; door `mcp_screener_screen_run`; Stock Hub | feed→store→enrich→store→analyze→store→generate→store→deliver→store; PDF/XLSX/CSV | SupraRes, SupraFlo, SupraTap, SupraRec, SupraPub, SupraTik, SupraWho | live |
| PRD-FEED | Feed Pull (market data) | job `feed`; 25+ feed jobs (quotes/fundamentals/sentiment/technicals/sectors across providers) | scheduled/manual provider pulls per universe | SupraTap, SupraFlo, SupraTik | live |
| PRD-GOALSCR | Goal Screen | job `goalScreen`/`goalscr`; goal-screen tab | feed→enrich→analyze(goal)→store→serve→deliver; quota/plan/ledger legs | SupraRes, SupraFlo, SupraCap, SupraPub, SupraRec | live |
| PRD-OPTSCR | Options Strategy Screen | door `run_options_strategy_screen`; `optionsPipelineJobs`; premium route `/premium/options-scan` | strategy screens, options reports, premium path | SupraRes, SupraFlo, SupraTap, SupraPub, SupraPay | live |
| PRD-OPTCHN | Options Chains | `optionsChainPipelineJobs`; `*-options-chains` feed jobs; door `alpaca_get_option_chain` | chain pulls per broker | SupraTap, SupraFlo | live |
| PRD-OPPHUNT | Opportunity Hunt | job `opportunity-hunt`/`opphunt` | feed→evaluate→generate→deliver | SupraRes, SupraFlo, SupraAud, SupraPub | live |
| PRD-OODA | OODA Research | job `research`/`oodares`; ooda tab | `analyze.ooda` + evaluate stage | SupraRes, SupraFlo, SupraAud | live |
| PRD-DISC | Setup/Strategy Discovery | `discoveryService` | setup discovery runs | SupraRes, SupraFlo | live |
| PRD-COPILOT | Stock Copilot | doors `stock_copilot_*`; StockCopilotPanel | paper trading cycles, evaluate, control, learnings | SupraFlo, SupraExe, SupraPre, SupraCap | live |
| PRD-RISK | Risk Management | PortfolioRiskPanel; door `trading_limits`; CVaR optimizer | portfolio risk, limits, kill switches | SupraPre, SupraCap | live |
| PRD-EVAL | Evaluation / Backtest | door `run_quant_backtest`; `stockCopilotEvaluation`; evaluate stage | quant backtests, copilot evaluation | SupraSim, SupraAud | live |
| PRD-TRADE | Broker Trading | doors `broker_order_*`; Orders/Positions panels | preview/execute/cancel/replace orders | SupraExe, SupraPre, SupraWho | live |
| PRD-PAY | Payments / Premium | `paymentsWorkerApi`; payment doors | budgets, drafts, premium screens, receipts | SupraPay | live |
| PRD-KNO | Knowledge / AI Search | doors `knowledge_search`, `query_platform_knowledge` | report/knowledge search | SupraKno | live |
| PRD-NLQ | NLQ (deprecated/archived, #8523) | — | replaced by Copilot+MCP through Hono gateway | SupraRSI, SupraExp | deprecated |
| PRD-SCHED | Schedules & Workflow Catalog | schedules tab; job-definitions API | define/schedule/run control | SupraTik, SupraReg, SupraFlo | live |
| PRD-SANDBOX | Sandbox | sandbox tab; door `run_sandbox_command` | research sandbox commands | SupraBox | live |
| PRD-PROP | Proposals (governance) | BootstrapProposalsPanel, PolicyProposalsPanel | bootstrap/policy proposals | SupraSec, SupraExp | live |
| PRD-HUBS | Marketing / Assets hubs | marketing-hub, assets-hub tabs | hub surfaces (tab evidence only) | SupraMkt, SupraRes, SupraExp | live |
| PRD-MKTSCR | Market Screen | door `etrade_market_scan` only — no job, no tab | market scan door | SupraRes, SupraTap | door-only |
| PRD-EQRES | Autonomous Equity Research Report | premium route `/premium/market-research`; premium family `market-research` $10 PROPOSED seed | per-symbol equity research report; valuation, fundamentals, trade signals with DID proof | SupraRes, SupraFlo, SupraPub, SupraPay, SupraRec | live |
| PRD-STKSIG | Real-Time Quant Anomaly Signals | premium route `/premium/stock-signals`; premium family `stock-signals` $2 PROPOSED seed; sync screen via `runStockScreenViaEngine` | live capital-flow anomaly detection, unusual volume, momentum breakouts over a symbol list | SupraRes, SupraFlo, SupraTap, SupraPub, SupraPay | live |
| PRD-TRDPROP | Trade Proposals | governance proposal panels only — no trade-proposal job/door | proposal review surface | SupraSec, SupraExp | governance-only |

## Rules

- One product, one code. A new product gets its code here before its first
  issue title references it.
- Status changes land with the evidence that changed them (job/tab/door on
  main), in the same PR that changes the evidence.
- Retired products keep their row, marked retired — codes are never reused.

## 3. Cloudflare mapping

| Concern | Cloudflare surface today |
|---|---|
| Master document | Repository docs (`docs/supra/suprasku.md` §2, this document) |
| Product evidence | Worker routes + job catalogue (`src/supra/supraflo/core/jobDefinitionCatalog.ts`), D1 job stores |
| Runtime product state | D1 (definitions, schedules); R2 bucket for report bodies |

SupraSku is independently configurable (master content is data, edited by
PR) and independently deployable as documentation; any future runtime
registry surface ships as its own Worker route set under SupraVia
discipline, reading the same listing.

## 4. ADD alignment

Aligned with `docs/architecture/enterprise/ADD.md` §7.2/§7.3: SupraSku is
a SupraHub capability with a named owner surface (the master); it does not
execute jobs (execution invariant preserved — SupraFlo remains the one
executor).

## 5. Governing rule

Every SupraSku change follows the platform governing rule: full-stack,
platform-wide, defined and implemented once and only once, reused without
duplication. One product, one code, one master row.

Commercial doors (Phase B batch 1, #7388): 27 operations live in `src/supra/suprasku/doors/commercialRoutes.ts` behind the barrel, categorized as SupraSku in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md).

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprasku/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasku/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
