<!-- superseded-by: docs/supra/suprasku.md -->
> **Deprecated and archived 2026-12-30 (#9159, owner direction).** Product master combined losslessly into the SupraSku document §2 (listing only).
> Archived path-mirrored; original preserved verbatim below.
> superseded-by: docs/supra/suprasku.md

# Product master — every SupraHub product, by code

**Status:** Product master, 2026-12-01. Issue: #7019.
**Capability:** [`suprasku.md`](suprasku.md) (SupraSku owns this master).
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
