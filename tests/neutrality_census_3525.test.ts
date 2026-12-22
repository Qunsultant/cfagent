// @vitest-environment node
/**
 * #3525 S6 — the shrink-only provider-brand census pin (the
 * neutrality programme's final slice).
 *
 * The 2026-11-06 census (issue #3525, comment 6683077178)
 * counted provider-brand mentions over src/, docs/,
 * wrangler.jsonc and README.md with the exact grep patterns
 * reproduced below, and dispositioned every file x term row:
 * PLATFORM (neutralize), INTEGRATION (the provider's own
 * adapters/registries/routes — naming the provider is their
 * job), HISTORICAL (dated records), NOT-PROVIDER (Nasdaq the
 * exchange/index, listed-company names) and FALSE-POSITIVE
 * (the English word "fidelity", SVG <polygon>, "pre-trade").
 * Slices S1-S5 then neutralized the PLATFORM framing rows and
 * pinned the rest as accounted deferrals (provenance naming
 * the actual serving source/route, provider-subject surfaces,
 * data-bearing identifiers, dated records, and landing.ts,
 * which is reserved for the owner's accuracy decision).
 *
 * This pin re-runs that measurement over the same trees and
 * holds the result SHRINK-ONLY against the baseline recorded
 * below, seeded from main at 89f6df7 (2026-11-07, post-S1-S5;
 * reconciliation vs the original census is in the slice's
 * design record):
 *
 *  - a file x term row that is NOT in the baseline fails;
 *  - a row whose matching-line count EXCEEDS its baseline
 *    count fails;
 *  - decreases and vanished rows pass — that is the shrink
 *    the programme wants, and retiring a mention means
 *    lowering or removing its baseline entry in the same PR.
 *
 * Adding or raising a baseline entry is a deliberate,
 * reviewed act: it requires the new row's census disposition
 * and reason, stated in the PR that does it. Integration
 * growth (a new adapter, a new provider route) updates the
 * INTEGRATION section that way; a new PLATFORM row should
 * normally be neutralized instead of baselined.
 *
 * Hermeticity: the pin reads FILES only — never env, never
 * the network, never git — so CI's injected ET_* variables
 * cannot move it. Files with a NUL byte in their first
 * 8,000 bytes are treated as binary and skipped, mirroring
 * git grep (the two .docx files in docs/ count no rows).
 * Baseline update (#2363, 2026-12-11): fifteen held CEO-aimp
 * surveys/designs/ADR promoted into docs/ verbatim as dated
 * records, renamed for their SupraHub capability. They name the
 * providers they surveyed; neutralizing would falsify the
 * record, so all rows are dispositioned HISTORICAL: 16 new rows
 * across 11 files (supraflo-pipeline-aop-fitgap etrade 20 /
 * nasdaq 5 / yahoo 7; supratik inventories etrade 9+9;
 * supraset-6528-recount etrade 6; pin design etrade 5 / alpaca 2 /
 * fidelity 2 / public.com 1; suprares-7047-diagnosis etrade 5;
 * suprapub-rca etrade 4; supraset-phase5 etrade 4;
 * supralin-aop-trace-design etrade 3; supralin-aop-next-slices
 * etrade 1; suprasec-2280 etrade 1).
 * Baseline update (#2363, 2026-12-11): SupraWay catalogue refactored
 * per capability (docs/supra/supraways/); the data-layer way's
 * token-boundary sentence naming the provider moved verbatim from
 * supraway.md to suprarec-supraway.md — 1 new row, dispositioned
 * INTEGRATION (the sentence names the provider whose tokens move).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Census section 1 patterns, verbatim semantics. */
const TERM_PATTERNS: Array<[string, RegExp]> = [
  ["etrade", /etrade|e-trade|e\*trade/i],
  ["public.com", /public\.com|publiccom/i],
  ["alpaca", /\balpaca\b/i],
  ["schwab", /\bschwab\b/i],
  ["fidelity", /\bfidelity\b/i],
  ["robinhood", /\brobinhood\b/i],
  ["webull", /\bwebull\b/i],
  ["thinkorswim", /\bthinkorswim\b/i],
  ["interactive brokers / ibkr", /interactive brokers|ibkr/i],
  ["tradier", /\btradier\b/i],
  ["tastytrade", /tastytrade|tasty/i],
  ["yahoo", /\byahoo\b/i],
  ["nasdaq", /\bnasdaq\b/i],
  ["polygon", /\bpolygon\b/i],
  ["finnhub", /\bfinnhub\b/i],
  ["twelvedata", /twelvedata|twelve ?data/i],
];

const SCOPE_FILES: string[] = [];
function walk(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path); // entry: the directory entry being classified
    else SCOPE_FILES.push(path);
  }
}
walk("src");
walk("docs");
SCOPE_FILES.push("wrangler.jsonc", "README.md");
SCOPE_FILES.sort();

/** Measured rows: "file<TAB>term" -> matching-line count. */
function measure(): Map<string, number> {
  const rows = new Map<string, number>();
  for (const file of SCOPE_FILES) {
    const buf = readFileSync(file);
    if (buf.subarray(0, 8000).includes(0)) continue; // binary, as git grep
    const lines = buf.toString("utf8").split("\n");
    for (const [term, pattern] of TERM_PATTERNS) {
      let n = 0;
      for (const line of lines) if (pattern.test(line)) n++;
      if (n > 0) rows.set(`${file}\t${term}`, n);
    }
  }
  return rows;
}

/**
 * The baseline: [file, term, matching lines at seed time],
 * grouped by census disposition. PLATFORM rows are the
 * S1-S5 slices' accounted deferrals, by territory:
 *  - S2 client copy (src/client/**): provenance naming the
 *    actual serving provider, provider-subject panels,
 *    code identifiers/types, the data-bearing storage key,
 *    per-provider workflow/copilot entries, and landing.ts
 *    (owner-reserved accuracy decision);
 *  - S3 defaults/onboarding: the fail-to-legacy tenant
 *    default contract and the order ticket's selected-broker
 *    provenance (incl. the #3669 selected-broker growth);
 *  - S4 services (platformKnowledge.ts, trading-agent.ts,
 *    interfaces.ts): provenance data-source lists, route
 *    paths, per-provider execution entries;
 *  - S5 live docs (docs/**, README.md): provenance
 *    enumerations, integration-subject docs, dated records
 *    in substance, data-bearing names, identifier
 *    inventories, the landing-mirrored disclaimer;
 *  - S1 corpus: the seed manifest's remaining entries.
 * Post-census rows (new files since bd81ecd7) were
 * dispositioned at seed time: the pipeline/job-system
 * provider-id registries and provider wiring are
 * INTEGRATION; docs/plans completion records are
 * HISTORICAL; "Nasdaq-100" in a port comment is
 * NOT-PROVIDER.
 * Baseline repair (#3761, 2026-11-08): the MCP server
 * inventory (docs/architecture/agentic/
 * mcp-server-inventory.md, landed in cd76eba2) names the
 * providers its servers integrate — provenance naming of
 * the serving integration — dispositioned INTEGRATION
 * (3 rows / 11 lines: alpaca 4, etrade 5, yahoo 2). The
 * seed pin totals move 1092/8522 -> 1095/8533 with it.
 * Baseline update (#3782, 2026-11-08): the Stock Copilot fix adds
 * two Alpaca MCP tools (alpaca_get_quote, alpaca_preview_order) and
 * routes the copilot to Alpaca, so provider-brand mentions grow in
 * the provider's own adapters/registries/routes and in the copilot
 * steering — all dispositioned INTEGRATION (naming the provider is
 * their job): 3 new rows (chatPrompt.ts/alpaca 1, marketDataCommands
 * .ts/etrade 3, mcpPermissionPorts.ts/alpaca 3) and 10 raises
 * (chatPrompt.ts/etrade 6->7, mcpEndpointsData.ts/alpaca 11->13,
 * commands.ts/alpaca 1->3, commands.ts/etrade 22->23,
 * etradeCommands.ts/etrade 118->119, marketDataCommands.ts/alpaca
 * 29->43, mcpPermissionPorts.ts/etrade 8->9, etrade.ts/etrade
 * 121->123, marketDataResearch.ts/alpaca 104->106, alpaca/platform
 * .ts/alpaca 109->111). Seed pin totals move 1095/8533 -> 1098/8568.
 * Baseline repair (#3798, 2026-11-08): the code standards set
 * (PR #3793, issue #3791) landed 16 files under
 * docs/architecture/code/ and took main red on this pin: two of
 * the new files carry etrade rows the census had never seen.
 * Both are dispositioned INTEGRATION - standards documents
 * naming the provider their subjects integrate: the MCP file
 * quotes the mcp-security.md S5 gate question verbatim
 * ("inherited gates - E*TRADE, keys, memberships, audit"), and
 * the structure file cites the provider's own file-budget
 * precedent tests/identifiers (etrade_routes_resplit_995,
 * etrade_broker_portfolio_risk_split_2943, etradeOptions.ts).
 * Neutralizing either would falsify a quote or a test name.
 * 2 new rows (10-mcp-standards.md/etrade 1,
 * 13-structure-and-file-organization.md/etrade 6). Seed pin
 * totals move 1098/8568 -> 1100/8575.
 * Baseline update (#3788, 2026-11-09): the schedule watchdog wraps
 * the four internal-only callbacks so their firings leave a per-run
 * record, and the wrapper names the callback it records — the
 * token-renewal callback's own name is the provider brand, so two
 * code rows grow and cannot be neutralized without renaming the
 * callback (out of scope, behavioral): 1 new row
 * (scheduleCallbacks.ts/etrade 1, the RECORDED_SCHEDULE_CALLBACKS
 * list) and 1 raise (orchestrator.ts/etrade 19->20, the new string
 * literal passed to the recorder in the token-renewal wrapper).
 * Three prose mentions were neutralized instead (the wrapper
 * comments, the inventory answer, the durable doc's table). Seed
 * pin totals move 1100/8575 -> 1101/8577.
 * Baseline update (#3812, 2026-11-09): the AAPL bracket RCA makes Alpaca
 * the default broker and adds percent exits, provider connect links, and
 * a trading-run trace. Provider-brand mentions grow only where naming
 * the provider is the job — the Alpaca connect URLs, the trace's broker
 * field, and the RCA document itself — all dispositioned INTEGRATION:
 * 4 new rows (docs/architecture/survey/rca-aapl-bracket-order-3812.md alpaca 16 /
 * etrade 7, src/services/providerUxLinks.ts alpaca 11,
 * src/services/tradingRunOutcome.ts alpaca 2). Seed pin totals move
 * 1101/8582 -> 1105/8641.
 * Baseline update (#3787, 2026-11-09): the screener-chain repair's
 * durable doc names the feed jobs by their provider ids
 * (`yahoo/alpaca/etrade/public-quotes`) — naming the
 * provider is the feed integrations' job, so the doc's 3 provider
 * rows are dispositioned INTEGRATION and its NASDAQ-100 index row
 * NOT-PROVIDER (the index name, per the post-census precedent).
 * The two prose enumerations that named the same providers in code
 * comments were neutralized instead (the `feed` catalog blurb in
 * src/orchestrate.ts and the feed-goal comment in src/schedule.ts:
 * "provider quotes + fundamentals"), so no code rows are added.
 * 4 new rows (docs/architecture/security/
 * screener-chain-stuck-repair-3787.md alpaca 1 / etrade 1 /
 * yahoo 1 / nasdaq 1). Seed pin totals move 1105/8641 -> 1109/8645.
 * Baseline update (#3866, 2026-11-09): the portfolio-read RCA normalizes the
 * Alpaca base URL and makes the status name the URL in use, so the provider's
 * market-data module gains one Alpaca mention — INTEGRATION, the adapter's own
 * name for its own host.
 *
 * Baseline update (#6690, 2026-11-26): the batch-quotes shape fix names the
 * provider in its own module's new error strings and feed-selection comments
 * (marketDataResearch.ts/alpaca 130->133) and declares the ALPACA_STOCKS_FEED
 * env field beside ALPACA_OPTIONS_FEED (types.ts/alpaca 15->16) — INTEGRATION,
 * the adapter's own name for its own endpoint, errors, and config.
 *
 * Baseline update (#6799, 2026-12-01): the index-refresh slice replaces the
 * standalone nasdaq100 universe job with three group universe jobs
 * (wikipedia / holdings / listings) in the feed pipeline catalog — one
 * raise (feedPipelineJobs.ts/nasdaq 23->25). The file is the provider-id
 * registry (INTEGRATION at seed: naming the provider is its job), and the
 * only growth is the three group entries' own `sourceId: "nasdaq"` lines:
 * the catalog's sourceId is the closed 5-provider union, and the universe
 * step's lineage already names "nasdaq" for every universe run.
 *
 * Baseline repair (#3866, 2026-11-09): the platform lifecycle document added by
 * the CPO lane (`docs/architecture/agentic/…-lifecycle.md`, #3864/#3868) landed
 * with five provider-brand rows and no disposition, so `main` was red on this
 * pin before this branch existed. They are baselined as INTEGRATION — a
 * lifecycle table that names the brokers it covers — instead of being edited
 * from another lane's branch.
 *
 * Baseline update (#3876, 2026-11-09): the S&P 500 universe joins
 * the feed workflow as a Yahoo quotes feed job - one registry
 * definition in the feed-job registry and one entry in the feed
 * pipeline catalog. Both files are the provider-id registries
 * (INTEGRATION at seed: naming the provider is their job), and
 * the only growth is the new job's own id/label lines: 2 raises
 * (feedJobs.ts/yahoo 10->12, feedPipelineJobs.ts/yahoo 15->19).
 * Recorded-seed totals move 1121/8729 -> 1121/8735.
 * Baseline update (#3838, 2026-11-09): externalize Stock Copilot prompts
 * into src/agents/prompts/stockCopilotPrompt.ts (dispositioned INTEGRATION:
 * names the provider its agent tools integrate — Alpaca Paper trading for
 * Stock Copilot and steers away from E*TRADE tools on copilot turns).
 * 2 new rows (stockCopilotPrompt.ts alpaca 11 / etrade 4). Seed pin
 * totals move 1109/8645 -> 1111/8660.
 * Baseline update (#3905, 2026-11-09): the Dow universe joins
 * the feed workflow as a Yahoo quotes feed job - one registry
 * definition in the feed-job registry and one entry in the feed
 * pipeline catalog. Both files are the provider-id registries
 * (INTEGRATION at seed: naming the provider is their job), and
 * the only growth is the new job's own id/label lines: 2 raises
 * (feedJobs.ts/yahoo 12->14, feedPipelineJobs.ts/yahoo 19->23).
 * Recorded-seed totals move 1121/8735 -> 1121/8741 on this slice's own
 * base; composed with #3883's cancellation-surface update (1124/8745)
 * and #3884's cancel-ticker record (+5 lines, 1124/8750) the merged
 * recorded seed is 1124 rows / 8756 lines.
 * Baseline update (#3796, 2026-11-09): the surface-parameterized
 * voice routes put the trading-desk surface's #3429 broker gate
 * in the voice route family (src/server/routes/handlers/copilotChannels
 * .ts): the gate compares the tenant's selected broker against
 * the desk's broker because refusing BY NAME is the gate's job
 * (the refusal it composes names the selection and the surface
 * to use instead). Dispositioned INTEGRATION — the gate is part
 * of the desk integration's own enforcement, in its route.
 * 1 new row (copilotChannels.ts/etrade 1). Composed on the
 * 1124 rows / 8756 lines seed: totals move 1124/8756 -> 1125/8757.
 * Baseline update (#3911, 2026-11-09): the pipeline stage-order rule names the
 * feed/chain job ids the copilot must invoke verbatim, so the steering gains one
 * Yahoo row in stockCopilotPrompt.ts — dispositioned INTEGRATION (data-bearing
 * identifiers, not framing). The rule's prose comment was neutralized instead
 * (the incident sentence names the fundamentals feed job and the quotes dataset
 * without the provider brand), so the row is the rule line alone. Seed pin
 * totals move 1125/8757 -> 1126/8758.
 * Baseline update (#3931, 2026-11-10): the parameterized Yahoo technicals job
 * joins the feed workflow — one registry definition in the feed-job registry,
 * one entry in the feed pipeline catalog, the persisted-first read in the
 * screener's history deps, the ATR field in the technicals computation, and
 * the ATR column + persisted-source labels in the screener results view.
 * All six files are the provider-id registries / the provider's own
 * history-and-technicals modules (INTEGRATION at seed: naming the provider
 * is their job), and the only growth is the new job's own id/label lines,
 * the persisted-read wiring, and the source labels: 6 raises
 * (feedJobs.ts/yahoo 14->18, feedPipelineJobs.ts/yahoo 23->27,
 * feedPipelineJobs.ts/nasdaq 18->19, platformHistory.ts/yahoo 21->24,
 * technicals.ts/yahoo 9->12, ScreenerResultsView.tsx/yahoo 5->8).
 * Recorded-seed totals move 1131/8832 -> 1131/8850.
 * Baseline update (#3932, 2026-11-10): the parameterized Yahoo sentiment job
 * joins the feed workflow — one registry definition in the feed-job registry,
 * one entry in the feed pipeline catalog, the `news` capability declared on
 * the Yahoo adapter (with the Yahoo News search fetch + conformance probe),
 * the persisted sentiment dataset definition, and the sourced-sentiment
 * column + Day action column + source labels in the screener results view
 * (and the sourced definition in the XLSX field catalog). All ten files are
 * the provider-id registries / the provider's own news-and-sentiment modules
 * (INTEGRATION at seed: naming the provider is their job), and the only
 * growth is the new job's own id/label lines, the news-capability wiring,
 * the dataset definition, and the source labels: 1 new row
 * (feedDatasetPorts.ts/yahoo 3) and 10 raises (feedJobs.ts/yahoo 18->26,
 * feedJobs.ts/nasdaq 9->10, feedPipelineJobs.ts/yahoo 27->31,
 * feedPipelineJobs.ts/nasdaq 19->20, adapters.ts/alpaca 8->10,
 * adapters.ts/yahoo 15->28, contract.ts/yahoo 8->12,
 * screenerPipeline.ts/yahoo 77->79, ScreenerResultsView.tsx/yahoo 8->11,
 * screenerReportXlsx.ts/yahoo 4->7).
 * Recorded-seed totals move 1134/8850 -> 1135/8894.
 * Baseline update (#3751, 2026-11-09): ProviderIdentity — the display-name
 * data of the tenant-provider server module is restructured into the ONE
 * identity map (INTEGRATION: naming the provider is that module's job) and
 * the context module resolves names from it, so the two server modules
 * gain alpaca lines while their stale pre-#3812 default comments retire
 * etrade lines (tenantProviders.ts alpaca 7->10 / etrade 13->11;
 * optionsProviderContext.ts alpaca 3->5 / etrade 16->14). The providers
 * route serves the resolved identity, naming the default broker in its
 * corrected comment (1 new row: routes/reports.ts alpaca 1). On the
 * client, the tenant state module gains the identity-projection prose
 * (tenantProviders.ts alpaca 8->9 / etrade 5->4) and stockCopilotApi.ts
 * DELETES its private broker-name copy for the projection
 * (alpaca 2->1; its etrade row retires outright). Composed onto the
 * post-build main: #3857's correction of the same tenantProviders.ts
 * header comment adds one etrade line back (11->12), and #3885's
 * cancel-all rows landed on main after this slice's base (brokerOrders
 * .ts alpaca 5->6, cancelOrderCommands.ts alpaca 3->5, 1 new row
 * CancelAllControl.tsx alpaca 8 - #3885's own disposition).
 * Net composed vs the ship-time main (1127 rows / 8769 lines on the
 * tip's own baseline): rows 1127 -> 1127, lines 8769 -> 8770.
 * Baseline update (#3050, 2026-11-10): the hub's last four inline
 * sub-tabs move into shell panels (PortfolioPanel, LedgerPanel,
 * OmnichannelPanel, VoicePanel). The moved markup is the Hub's, so its
 * 11 provider-brand lines relocate with it (Hub etrade 114->103, an
 * INTEGRATION shrink) and the panels carry exactly those 11 lines
 * (PortfolioPanel 5, OmnichannelPanel 3, VoicePanel 3; LedgerPanel none)
 * — provider-subject panels and code identifiers, the S2 client-copy
 * PLATFORM deferral territory per the OrderTicketPanel precedent, not
 * framing. The panels' props interfaces were neutralized instead of
 * baselined: the Broker* aliases (BrokerAccount, BrokerPosition,
 * BrokerQuote, BrokerOrderDraft — the ETrade* names are deprecated
 * aliases for them) and onTradeOrder/onNavigateOrder props, so no new
 * identifier rows are added. Net zero on the census population
 * (11 moved, 11 new); the platform slice grows 186 -> 189 rows and its
 * total 1039 -> 1050 lines, the integration total 6526 -> 6515.
 * Baseline update (#3937, 2026-11-10): cancel-ticker / cancel-all serve
 * the selected broker, so the route dispatches the cancel port by broker
 * id — one more comparison (the helper dispatch) while the two retired
 * alpaca-only gates are replaced by the two ledger conditionals, net
 * brokerOrders.ts alpaca 6->7. Dispositioned INTEGRATION (the #3883
 * note above the row): selecting the engine by broker id is the
 * route's job. The surrounding comments were neutralized instead
 * (five prose mentions), and the cancel engine's own rows do not move.
 * Baseline update (#3937, 2026-11-10): the hub's diagnostics fallback is
 * the platform default (alpaca), not the legacy etrade fallback, so
 * TradeHub.tsx alpaca 23->24 while etrade 114->103 shrinks via
 * #3050's move. Dispositioned INTEGRATION — the fallback names the broker
 * the diagnostics run against, which is the hub integration's job. The
 * panel itself shrinks (BrokerPanel.tsx alpaca 38->8, etrade 4->3)
 * and needs no baseline change. The broker panel mount moved to
 * PortfolioPanel.tsx (#3050); the selected broker is passed there.
 * Baseline update (#4002, 2026-11-10): the feed-job monitoring rule
 * names the sentiment job id the copilot must check verbatim, so the
 * steering gains one Yahoo row in stockCopilotPrompt.ts — dispositioned
 * INTEGRATION (a data-bearing identifier, not framing), the #3911
 * precedent: the rule's prose comment was neutralized instead (it names
 * the sentiment job without the provider brand), so the row is the rule
 * line alone. One raise (stockCopilotPrompt.ts/yahoo 1->2).
 * Baseline update (#3990, 2026-11-10): Public.com joins as a live broker
 * and the data-provider/broker taxonomy splits (defaults alpaca/alpaca,
 * Alpaca optionsChains in the data adapter, Public trading platform +
 * five copilot tools, public-mode screening). 17 new rows, all
 * dispositioned INTEGRATION — the provider's own adapters, command
 * modules, registry entries, trading client, platform, outcome code
 * and token card name the provider they serve, which is their job
 * (the copilot commands name their Alpaca/E*TRADE mirrors in their
 * header, the #3782 precedent): BrokerDynamicMenu nasdaq 1,
 * PublicTokenCard public.com 15 / alpaca 1, commercialPorts yahoo 2,
 * commands.ts public.com 2, publicCommands.ts etrade 3 / public.com 12
 * / alpaca 4, publicTradingMcp.ts public.com 1, outcomeCatalog.json
 * public.com 1, publicTrading.ts public.com 4, brokerCatalog.ts
 * public.com 4, brokerPresentation.ts public.com 4, public/platform.ts
 * public.com 11 / alpaca 2, screenerPipeline.ts public.com 3. 21 raises
 * in the same modules (capability-matrix comments, the taxonomy kind
 * map, the Alpaca options extraction, the Public catalog entry):
 * copilotTradingMode alpaca 8->9, brokerConnect alpaca 21->22,
 * screener-agent etrade 69->71 / alpaca 15->18, BrokerDynamicMenu
 * etrade 24->25 / yahoo 6->7, client tenantProviders alpaca 9->10,
 * commercialPorts alpaca 3->8, optionsProviderContext alpaca 5->7 /
 * yahoo 3->4, services tenantProviders public.com 1->2 / alpaca 10->11,
 * optionsData etrade 2->5 / alpaca 14->23, brokerCatalog alpaca 18->19,
 * adapters alpaca 10->20 / yahoo 28->32, contract etrade 19->22 /
 * alpaca 5->9 / yahoo 12->14 / nasdaq 3->5. The MCP inventory doc
 * gains its first public.com row (2 lines: the Public.com tool row
 * and the read-scope mention) and the scope table's Alpaca comments
 * grow it 3->6 — same INTEGRATION disposition (the inventory names
 * the providers its servers integrate; the scope table is the
 * registry). The PLATFORM slice is
 * untouched (still 189 rows / 1050 lines). Totals move 1135/8912 ->
 * 1152/9045.
 * Follow-up in the same PR (mesh family + OASF map + audit doc):
 * registry.ts public.com 1->5 / alpaca new (1), oasfRecords.ts
 * public.com new (1), ADR 0028 new (etrade 10 / public.com 7 /
 * alpaca 24 / yahoo 11 / nasdaq 4), adr README public.com new (1) /
 * alpaca 1->2, data-provider-platform.md etrade 1->8 / public.com
 * 1->3 / alpaca 1->13 / yahoo 1->8 / nasdaq 1->5 (the #3990 section
 * written after the first baseline update). Totals move 1152/9045 ->
 * 1160/9141.
 *
 * Baseline update (#3992 PR-5, 2026-11-11): the feed-run residency
 * decision doc names the #3976 incident job by its exact id
 * (`yahoo-quotes`) — a data-bearing identifier, the job's
 * registered name, not platform framing; the #3911/#4002 precedent
 * (a job id named verbatim is baselined, its prose neutralized, never
 * the id rewritten). One new row, dispositioned INTEGRATION:
 * feed-run-residency-and-scheduled-silence-3992.md yahoo 1. The rest
 * of the doc and its companion fragment name no provider brand.
 * Baseline update (#4065, 2026-11-11): the options-chains feed
 * jobs land — one options-chains job per optionsChains-serving
 * source (etrade, alpaca, public), each a parameterized
 * definition on the #3930 idiom, with a persisted
 * options-chains dataset. 0 new rows, 7 raises, all
 * dispositioned INTEGRATION — the pipeline/job-system
 * provider-id registries and provider wiring name the provider
 * they serve, which is their job (the seed-time disposition):
 * the growth is the new jobs' own id/label/sourceId/alias
 * lines only (feedJobs.ts alpaca 5->7 / etrade 5->7 / nasdaq
 * 10->11; feedPipelineJobs.ts alpaca 5->9 / etrade 4->8 /
 * nasdaq 20->23 / public.com 2->3). The prose brand mentions
 * were neutralized instead: the registry comment names the
 * three serving sources without brands, the runner's evidence
 * note drops its brand parenthetical, and the dataset
 * definition uses the neutral BrokerOptionChain /
 * BrokerOptionExpireDate aliases (the non-deprecated names) —
 * so no feedDatasetPorts.ts etrade row is created and the
 * feedJobs.ts yahoo row does not move. The PLATFORM slice is
 * untouched (still 189 rows / 1050 lines). Totals move
 * 1161/9142 -> 1161/9159.
 * Baseline update (#4190, 2026-11-12): the screener substrate (#3550 S1)
 * adds six ScreenerAgent stage methods that duplicate runScreenInner's
 * per-stage provider branches (the live path is untouched in S1; the
 * stage methods name the provider their branch serves, exactly as the
 * bodies they mirror do) — dispositioned INTEGRATION, the provider
 * branches' own names: 4 raises (screener-agent.ts etrade 71->85 /
 * alpaca 18->22 / yahoo 58->66 / nasdaq 7->10). The counts fall back
 * when S2 repoints the live path at the engine and the duplicated
 * branches are retired. Totals move 1161/9142 -> 1161/9171.
 * Baseline update (#4193, 2026-11-12): the S&P 400 universe joins
 * the feed workflow as a Yahoo quotes feed job - one registry
 * definition in the feed-job registry and one entry in the feed
 * pipeline catalog. Both files are the provider-id registries
 * (INTEGRATION at seed: naming the provider is their job), and
 * the only growth is the new job's own id/label lines: 2 raises
 * (feedJobs.ts/yahoo 26->28, feedPipelineJobs.ts/yahoo 31->35).
 * Baseline update (#4216, 2026-11-12): the four GICS sector universes join
 * the feed workflow as Yahoo quotes feed jobs (Energy, Materials,
 * Industrials, Consumer Discretionary) - one registry definition per
 * sector in the feed-job registry and one entry each in the feed
 * pipeline catalog. Both files are the provider-id registries
 * (INTEGRATION at seed: naming the provider is their job), and
 * the only growth is the new jobs' own id/label/alias lines: 2 raises
 * (feedJobs.ts/yahoo 28->34, feedPipelineJobs.ts/yahoo 35->52).
 * Totals move 1175/9224 -> 1175/9247.
 * Baseline update (#4066, 2026-11-12): per-stage chat control of
 * options stages lands — the control module, its mesh door, and the
 * extracted canonical-record-builder leaf. 3 new rows + 1 raise, all
 * dispositioned INTEGRATION — the E*TRADE client is the control
 * path's own provider (the stage ports are built over it), and the
 * builder's fail-open provenance names the provider pair it
 * resolves: meshOptionsStageControlDoor.ts etrade 8 /
 * optionsStageControl.ts etrade 5 / manualOptionsRecordBuilder.ts
 * etrade 1 / execution.ts etrade 77->82 (the NLQ dispatch branch
 * naming the E*TRADE client it threads to the control). The prose
 * brand mentions were neutralized instead: the control refusals
 * name the stage + reason with no provider brand, and the leaf
 * extraction keeps the builder's provider naming in the one leaf
 * that owns it. The manualOptionsScreen.ts etrade row shrinks
 * 4->3 (the builder moved out) and is left at its seed count.
 * Baseline update (#4225, 2026-11-12): the next four GICS sector universes join
 * the feed workflow as Yahoo quotes feed jobs (Consumer Staples,
 * Health Care, Financials, Information Technology) - one registry definition per
 * sector in the feed-job registry and one entry each in the feed
 * pipeline catalog. Both files are the provider-id registries
 * (INTEGRATION at seed: naming the provider is their job), and
 * the only growth is the new jobs' own id/label/alias lines: 2 raises
 * (feedJobs.ts/yahoo 34->40, feedPipelineJobs.ts/yahoo 52->71).
 * Totals move 1178/9266 -> 1178/9291.
 * Baseline update (#4250, 2026-11-12): the last three GICS sector universes join
 * the feed workflow as Yahoo quotes feed jobs (Communication Services,
 * Utilities, Real Estate) - one registry definition per
 * sector in the feed-job registry and one entry each in the feed
 * pipeline catalog. Both files are the provider-id registries
 * (INTEGRATION at seed: naming the provider is their job), and
 * the only growth is the new jobs' own id/label/alias lines: 2 raises
 * (feedJobs.ts/yahoo 40->45, feedPipelineJobs.ts/yahoo 71->85).
 * Totals move 1178/9291 -> 1178/9310.
 * Baseline update (#4192, 2026-11-12): the screener cutover
 * (#3550 S2) moves runScreenInner's platform quote/history
 * binding into shared agent methods (bindScreenerQuoteDeps /
 * bindScreenerHistoryDeps) so the stage methods bind the deps
 * themselves when the step handler omits them — the blocks move
 * verbatim, and the only growth is the binding's own names:
 * the method signature + guard + return legs + call sites:
 * 3 raises (screener-agent.ts etrade 85->94 / alpaca 22->24 /
 * yahoo 66->68), dispositioned INTEGRATION — the binding names
 * the provider its leg serves, which is its job (the #4190
 * precedent). Recounted at ship: the etradeService parameter
 * threading at the stage call sites added two more named lines
 * after the first count (92->94). The counts fall back when the
 * duplicated runScreenInner branches are retired.
 * Totals move 1178/9310 -> 1178/9323.
 * Baseline update (#4279, 2026-11-12): the goal stock leg's engine
 * runner (#3550 S4) shares the options-leg deps builder with the
 * direct runGoalScreen — the builder takes the trade client as a
 * parameter, so the threading names the provider at the builder's
 * signature: 1 raise (screener-agent.ts etrade 94->95),
 * dispositioned INTEGRATION — the binding names the provider its
 * leg serves, which is its job (the #4193 precedent: etradeService
 * parameter threading). The two goal runners share ONE trade-client
 * construction (tradeService), so the trading-extraction ledger
 * stays at 3. The Yahoo rows this slice first added were
 * neutralized instead of baselined (the leg's provider literal is
 * reused from the goal command's type, and the engine runner's doc
 * comment no longer names the provider). The counts fall back when
 * the direct runGoalScreen (chain-mode only after S4) is retired
 * by S5 #4280.
 * Totals move 1178/9323 -> 1178/9324.
 * Baseline update (#4289, 2026-11-13): the options workflow host
 * composes the options steps into the workflow residency, binding
 * the chain source to the provider's client in
 * optionsStepDepsForWorkflow — 1 new row
 * (jobPipelineWorkflow.ts etrade 2: the import + construction),
 * dispositioned INTEGRATION — the binding names the provider its
 * leg serves, which is its job (the #4192/#4279 precedent). The
 * prose around it is neutralized (no brand in the comments), the
 * shared rebuild module carries no brand row, and the count falls
 * back when provider selection (#3960) replaces the direct binding.
 * Totals move 1178/9324 -> 1179/9326.
 * Baseline update (#4430, 2026-11-13): the hub's broker-gate 409 offers a
 * user-invoked switch to the workflow-backed variant, so two user-facing
 * labels name the provider they switch to — the switch button in
 * EquityHub.tsx and the 409 remediation message in paidScreenSubmit.ts —
 * dispositioned PLATFORM (S2 client copy: the action's label names the
 * provider it switches to, so the user can choose knowingly; the label
 * is the action's subject, not framing). The variant's registry id is
 * named verbatim in its own module (screeningAdapters.ts/yahoo 3->4),
 * dispositioned INTEGRATION — a data-bearing identifier, the #3911
 * precedent (an id named verbatim is baselined, its prose neutralized,
 * never the id rewritten). The surrounding prose was neutralized
 * instead (the switch-action comments, the 409-refusal comments'
 * provider names), and the two E*TRADE comment lines retire outright,
 * leaving EquityHub.tsx/etrade and screeningAdapters.ts/etrade at their
 * seed counts. 2 new rows + 1 raise. (The header's last recorded
 * totals were stale: counted 1181 rows / 9333 lines before this change.)
 * Totals move 1181/9333 -> 1183/9334.
 * Baseline update (#2373 S1b, 2026-11-14): the paid seam carries the
 * tenant-resolved provider into the paid flow and the premium
 * fulfilment resolves it instead of hardcoding "yahoo" — 2 raises,
 * both dispositioned INTEGRATION, both data-bearing provider-id
 * literals naming the engine-default provider (the #3911 precedent:
 * an id named verbatim is baselined, its prose neutralized, never
 * the id rewritten): paidStockScreenSeam.ts etrade 7->8 (the
 * route-implied provider default, `spec.provider ?? "etrade"`) and
 * premium.ts etrade 7->8 (the stored-selection comparison
 * `storedProvider !== "etrade"`). The surrounding prose was
 * neutralized instead (the premium fulfilment comment names no
 * brand; the seam's comments name none either), and the premium
 * "yahoo" row does not move (hardcoded literals removed as fast as
 * the resolved-provider comparisons arrive). Totals move
 * 1183/9334 -> 1183/9336.
 * Baseline update (#4282 P3, 2026-11-14): the IvHistory broker
 * DEFAULT 'etrade' ALTER moved to the remainder catalogue — the
 * adapter row drops 2->1 and a new INTEGRATION row
 * `remainderCatalogue.ts / etrade / 1` is added at the end of the
 * baseline. Totals move 1183/9336 -> 1184/9336 (one new row, lines
 * unchanged: -1 on the adapter, +1 on the catalogue).
 * Baseline update (#4532 S1, 2026-11-14): the ledger's per-broker tabs
 * resolve each stored row to its broker id, and rows recorded before
 * the broker stamp carry none — the table module names the legacy
 * broker id verbatim as the fallback, dispositioned INTEGRATION (a
 * data-bearing identifier, the #3911 precedent: an id named verbatim
 * is baselined, its prose neutralized, never the id rewritten). The
 * module's prose names no brand, the panel carries no brand row, and
 * display names come from the one broker presentation helper. 1 new
 * row, added at the end of the baseline. (The header's last recorded
 * totals were stale: counted 1187 rows / 9344 lines before this
 * change.) Totals move 1187/9344 -> 1188/9345.
 * Baseline update (#4452, 2026-11-14): the options steps compose
 * into the ScheduledAgent host-side registry, binding the chain
 * source to the provider's client in
 * optionsStepDepsForScheduledAgent — the scheduledTasksPipeline.ts
 * etrade row moves 1 -> 3 (the pre-existing header line + the
 * import + construction), dispositioned INTEGRATION — the binding
 * names the provider its leg serves, which is its job (the #4289
 * precedent in the workflow residency). The prose around it is
 * neutralized (no brand in the comments), and the count falls
 * back when provider selection (#3960) replaces the direct
 * binding. Totals move 1188/9345 -> 1188/9347.
 * Baseline update (#4450, 2026-11-15): the manual route's gated
 * cutover dispatches symbol-scoped screens through the workflow
 * host. 1 new row + 1 raise, both dispositioned INTEGRATION: the
 * new manualOptionsResidency.ts etrade row (2 — the outbound
 * email service's import + construction, the residency delivery
 * builders' own email leg, mirroring the route's) and the
 * etradeOptionsScreen.ts etrade row 19 -> 20 (the dispatch gate's
 * broker comparison — naming the residency's bound broker is the
 * gate's job). The prose around both is neutralized (no brand in
 * the comments or the gate reasons), and the gate's comparison
 * falls away when provider selection (#3960) replaces the direct
 * binding. Totals move 1188/9347 -> 1189/9350.
 * Baseline update (#3960, 2026-11-15): provider/broker selection
 * travels as a stage input, so the direct chain-source bindings
 * fall back as the #4289/#4452 entries recorded: the
 * jobPipelineWorkflow.ts etrade row retires outright (2 -> 0, row
 * removed) and the scheduledTasksPipeline.ts etrade row falls back
 * 3 -> 1 (only the pre-existing header line remains). 1 new row,
 * dispositioned INTEGRATION: the residency factory's legacy
 * direct-client import + construction
 * (brokerChainSourceResidency.ts etrade 2 — the pair path resolves
 * through the registry and names no provider; the module's prose
 * names none). (The header's last recorded totals were stale:
 * counted 1191 rows / 9358 lines before this change.) Totals move
 * 1191/9358 -> 1191/9356.
 * Baseline update (#3655 F6, 2026-11-15): the scheduled E*TRADE
 * fallbacks retire — the run-time `return "etrade"` and the three
 * inline `: "etrade"` broker fallbacks in scheduledTasks.ts go,
 * with the two stale "etrade" comment lines (the resolver doc and
 * the `provider?` option comment). The retired mentions lower
 * their baseline entries in this PR, per the header rule:
 * scheduledTasks.ts etrade 97 -> 90 and nasdaq 5 -> 4 (the stale
 * "public, nasdaq" comment line). The yahoo row moves 19 -> 17
 * with no yahoo line in this diff — drift since the seed,
 * reconciled to measured here. No new rows; the catalog entry
 * adds no brand line (outcomeCatalog.json is one line, counts
 * unchanged). Totals move 1191/9356 -> 1191/9346.
 * Baseline update (#4468, 2026-11-15): the NLQ panel leg's
 * (broker, mode) derivation names each catalog broker to mirror
 * that platform's own environment resolution — naming the
 * provider is the derivation's job, dispositioned INTEGRATION.
 * 1 new row (discoveryService.ts alpaca 2: the case line and the
 * descriptor line; the side resolver rides the trading barrel,
 * #290) and 1 raise (discoveryService.ts etrade 2 -> 4: the case
 * line and the descriptor line). The derivation's comments name
 * no provider. Totals move 1191/9346 -> 1192/9350.
 * Baseline update (#4653, 2026-11-15): the SecHub PEP tab's gate
 * inventory names the routes the PEP gates, verbatim — the three
 * E*TRADE OAuth routes are data-bearing route literals, not
 * platform framing (the #3911 precedent: an id named verbatim is
 * baselined, its prose neutralized, never the id rewritten) —
 * dispositioned INTEGRATION. 1 raise (pepGateway.ts etrade 1 -> 5:
 * the three route literals plus the two mentions in the inventory
 * comment naming the shared start branch). Totals move 1192/9350
 * -> 1192/9354.
 * Baseline update (#4431 S5/N3, 2026-11-15): the manual stock-screen
 * path stops guessing providers — the planner requires one, the spec
 * carries the tenant-resolved one, the gate refuses unconfigured
 * tenants, and provenance is `?? "unknown"`. The new provider-carry
 * code names the providers it matches/refuses, so its comments and
 * identifiers add brand lines — all dispositioned INTEGRATION (the
 * tenant-provider / screen-path modules naming the provider is their
 * job): 4 new rows (premium.ts/alpaca 1 — the unconfigured-refusal
 * comment names the platform default the premium path no longer
 * leans on; drizzleSchema.ts/alpaca 2 — the corrected "Absent row =
 * alpaca" comments name the code default DEFAULT_TENANT_PROVIDERS;
 * paidStockScreenSeam.ts/alpaca 1 / yahoo 2 — the explicit
 * routeProvider comments name the route's provider and the effective
 * default the command carries for an unconfigured tenant)
 * and 10 raises (screeningAdapters.ts etrade 1->4 / yahoo 4->7 — the
 * variant→registry id map, data-bearing identifiers;
 * commercialPorts.ts alpaca 8->10 — the corrected default comments;
 * tenantProviders.ts alpaca 11->13 / nasdaq 2->4 — the new
 * claim-validation helpers name the providers they match and the
 * non-screen provider they refuse; screenerPipeline.ts alpaca 26->27
 * / yahoo 79->80 / nasdaq 32->33 — the screen-provider guard and the
 * provenance comment; premium.ts etrade 8->9 — the refusal comment;
 * paidStockScreenSeam.ts etrade 8->10 — the routeProvider arg and
 * its comments).
 * The same diff retires 3 rows outright (the "E*TRADE live"
 * provenance guess and the stale etrade-default comments are gone:
 * EquityHub.tsx/etrade 1, reports.ts/etrade 1,
 * goalStockScreenSpec.ts/etrade 1), so the PLATFORM slice shrinks
 * 189 -> 188 rows (its header and slice bound are restated; the
 * derived platform total was 990 before this change and is 989
 * after it — the header's 1050 had drifted since #3050). Shrinks
 * needing no baseline change: marketDataResearch.ts yahoo 14->5,
 * stockScreenCapability.ts etrade 9->4 / yahoo 4->2,
 * stockScreenRunSpec.ts yahoo 4->1, stockScreenPlanner.ts etrade
 * 4->2, commercialPorts.ts etrade 4->2, drizzleSchema.ts etrade
 * 5->3, brokerGate.ts etrade 11->10, etradeBroker.ts etrade
 * 166->165. Measured totals move 1191/9359 -> 1192/9355 (re-based onto
 * 155f5121; the totals on 2ac3e995 were 1191/9355 -> 1192/9351, on 7d81cd93
 * 1190/9351 -> 1191/9347, and on cc33837c 1174/9135 -> 1175/9131).
 * Baseline update (#4792, 2026-11-16): four CPO-dhmp surveys are filed
 * into docs/architecture/survey/ as dated records of what was measured
 * on their stated bases. Their provider-brand mentions are route
 * paths, query-param names, and file names that cannot be reworded
 * without falsifying the survey — all dispositioned S5 live docs
 * (dated records / identifier inventories): 4 new rows
 * (2380-survey-draft.md/etrade 6 — the /api/etrade/... route paths
 * in the surface inventory; 2380-survey-draft.md/alpaca 1 — the
 * alpaca.ts route reference; 3238-param-survey.md/etrade 1 — the
 * etrade_auth / etrade_connect_error param names;
 * slice4-label-survey.md/etrade 4 — the TradeHub.tsx file
 * name). ux-framework-survey.md carries no rows. Measured totals move
 * 1192/9360 -> 1196/9372 (re-based onto c334d9ae).
 * Baseline update (#4791, 2026-11-16; re-based onto 38c4115b):
 * the CAIO-lane surveys file under docs/architecture/survey/ as
 * verbatim dated snapshots (2026-10-29/11-01) — the #2225 mesh
 * survey (summary + full text), the three #2494 Think-adoption
 * domain surveys, the #2494 AGNTCY workstream survey, and the
 * assessment-scope audit. The survey texts name the
 * brokers/providers they surveyed; neutralizing those mentions
 * would falsify the evidence record, so all rows are dispositioned
 * HISTORICAL: 10 new rows (2225-agent-mesh-survey-part1.md etrade
 * 11; 2225-agent-mesh-survey-part2.md etrade 10 / public.com 1 /
 * alpaca 1; 2494-agntcy-workstream-survey.md etrade 1 /
 * public.com 1; 2494-think-adoption-trading-survey.md etrade 8 /
 * public.com 3; assessment-scope-audit.md etrade 1 / public.com 1).
 * The summary, payment, and screener surveys carry no
 * provider-brand rows. The HISTORICAL marker is restated
 * 145/732 -> 159/783 (the 732 had drifted by one, and the #4792
 * rows landed without restating the marker; the true pre-change
 * span on this base is 149/745).
 * Baseline update (#3121, 2026-11-16): the two #3121 scheduling surveys
 * file under docs/architecture/survey/ as verbatim dated snapshots
 * (2026-11-11) — the #3122 S0 dedup report and the #3121 Phase 2 survey.
 * The survey texts name the providers they surveyed (the E*TRADE
 * token-renewal identifiers the surveyed code names, a quoted code
 * comment, and the Yahoo-gapfill worktree name); neutralizing those
 * mentions would falsify the evidence record, so all rows are
 * dispositioned HISTORICAL: 3 new rows (3122-s0-dedup-report.md etrade 6;
 * phase2-survey.md etrade 1 / yahoo 1). The HISTORICAL marker is restated
 * 159/783 -> 162/791. Measured totals move 1280/10061 -> 1283/10069
 * (re-based onto 105b9b96).
 * Baseline update (#4660, 2026-11-16): matrix gap 8 gives E*TRADE the order
 * read and the one-order cancel the other brokers already had. Every raised
 * row is the provider's own adapter or the inventory that names it — the
 * E*TRADE command module, the factory registration, the permission map, the
 * tool-family record, the catalog's copilot block, and the two docs that
 * enumerate tools by provider — all dispositioned INTEGRATION (naming the
 * provider is their job): 8 raises (mcp-server-inventory.md/etrade 5->7 — the
 * tool table and the async split's new synchronous arm,
 * tool-attribution-audit-1763.md/etrade 8->10, chatPrompt.ts/etrade 7->8 — the
 * steering now names the E*TRADE order tools instead of leaving an E*TRADE
 * session pointed at another broker's, registry.ts/etrade 27->30,
 * commands.ts/etrade 24->28, etradeCommands.ts/etrade 119->143,
 * mcpPermissionPorts.ts/etrade 9->11, brokerCatalog.ts/etrade 26->29). The
 * prose that named the sibling brokers inside the E*TRADE module was
 * neutralized instead of baselined, so no alpaca or public.com row appears.
 * Measured totals move 1283/10115 -> 1283/10126 (re-based onto 043afa900).
 * Baseline update (#4671, 2026-11-16): gap 17 gives the auction terms a broker.
 * An auction order is market/limit + opg/cls, so the change lands in the two
 * capability records (the order-type registry and the matrix doc), in the
 * E*TRADE seam that now refuses the term by name, and nowhere else. Every row
 * is a provider's own file or the document that inventories it — all
 * dispositioned INTEGRATION (naming the provider is their job): 5 raises
 * (brokerage-data-matrix.md etrade 80->83 / alpaca 60->63, advancedOrders.ts
 * etrade 27->28 / alpaca 28->29, etrade/platform.ts etrade 69->72). The prose
 * that named the sibling broker inside `timeInForce.ts` and the E*TRADE seam
 * was neutralized instead of baselined, so no new row appears.
 * Baseline update (#4469, 2026-11-15; re-based onto 38c4115b):
 * the NLQ scan leg's (broker, mode) derivation defaults to the
 * pre-provenance broker id when the caller stamps none — naming
 * the default is the derivation input's job, dispositioned
 * INTEGRATION. 1 raise (nlqOptionsStrategy.ts etrade 19 -> 20:
 * the default line). The cutover's comments name no provider.
 * Totals move 1196/9372 -> 1196/9373.

 * Baseline update (#4957, 2026-11-16): E*TRADE carries the auction as its own
 * documented PRICE TYPE (MARKET_ON_OPEN / …_ON_CLOSE / LIMIT_ON_OPEN /
 * …_ON_CLOSE), so the mapping and the limit-bearing predicate live in the
 * broker's own adapter — dispositioned INTEGRATION like every other row in
 * those files: 2 raises (etrade/platform.ts etrade 72->83 — the mapping, the
 * refusal and their doc comments; etrade/client.ts etrade 329->330 — the
 * predicate that keeps a LIMIT_ON_* order priced). Measured totals move
 * 1283/10127 -> 1283/10138 (re-based onto 5dbede526).
 * Baseline update (#4935, 2026-11-16): ADR 0033 (cross-store consistency
 * contract) files under docs/architecture/adr/ with its audit ledger. The
 * ledger inventories the existing dual-write/projection paths by module
 * file name, so it names the broker screener-run publication module
 * verbatim (etradeBrokerPublish.ts); rewording the file name would falsify
 * the inventory, so the one row is dispositioned INTEGRATION (naming the
 * provider is the inventory's job — the #4792 survey precedent). The
 * INTEGRATION marker is restated 681/6528 -> 698/7062 (direct recount on
 * current main; the 682/6529 stated by #4966's merge incremented the stale
 * marker instead of recounting; the recount includes the #4958/#4854
 * raises).
 * Baseline update (#4958, 2026-11-16; the Public auction slice): Public's own
 * platform file gains the on-open refusal message, which names the broker — a
 * user-facing string in that broker's adapter, dispositioned INTEGRATION like
 * the rest of the row: 1 raise (public/platform.ts public.com 12->13).
 * Measured totals move 1284/10139 -> 1284/10140 (re-based onto 1930e03e7).
 * Baseline update (#4670, 2026-11-16; the Alpaca replace slice): the provider
 * gains a real PATCH and the command module gains one trade tool, so the two
 * Alpaca-owned files grow and the shared environment-resolver's identifier gets
 * its own row. All dispositioned INTEGRATION: 2 raises (cancelOrderCommands.ts
 * alpaca 5->9 — the replace tool's class, schema and audit; marketDataResearch.ts
 * alpaca 114->120 — the PATCH implementation) and 1 new row
 * (cancelOrderCommands.ts etrade 2 — the shared resolver's name, an identifier).
 * Baseline update (#5001, 2026-11-16; E*TRADE replace): the broker's change
 * flow gains its caller, in that broker's own files — INTEGRATION, like every
 * other row there: 2 raises (advancedOrders.ts etrade 28->29 — the `replace`
 * entry's notes now state both brokers' flows; etrade/platform.ts etrade
 * 83->94 — the change preview/place method and its refusals).
 * Baseline update (#5002, 2026-11-16; Public replace): that broker's adapter
 * gains the replace method and its refusals, whose user-facing strings name the
 * broker — dispositioned INTEGRATION like the rest of the row: 1 raise
 * (public/platform.ts public.com 13->19).

 * Baseline update (#4854, 2026-11-16): the scheduled firer's options
 * screens cut over to the strategy workflow host, gated. 2 raises:
 * the scheduledTasks.ts etrade row 90 -> 91, dispositioned
 * INTEGRATION (the dispatch derivation's broker literal — naming
 * the provider is the derivation's job, the #4853 precedent; the
 * prose around it names no provider), and the nasdaq row 4 -> 5 in
 * the NOT-PROVIDER section, where the term's rows live (the
 * universe descriptor line — naming the provider is the
 * descriptor's job). Measured totals move 1284/10140 -> 1284/10142
 * (re-based onto ca881bc4).
 * Baseline update (#4234, 2026-11-16): the heartbeat slice moves the
 * token-renewal and retention duties onto the one SDK alarm tick (ADR 0030).
 * The alarm tick's due-check adapter reuses the one renewal implementation —
 * it binds the same `renewAllStoredETradeTokens` the Worker dispatcher already
 * binds (baselined in queue.ts), so the duty has one implementation, not two.
 * 1 new row, dispositioned INTEGRATION (a data-bearing identifier, not
 * framing: the name is the stored-token renewal function the adapter binds;
 * the tokens it renews are E*TRADE tokens by definition, and the tenant's
 * broker selection still governs broker behaviour elsewhere):
 * scheduled-agent.ts etrade 2 (the import + the bind). Measured totals move
 * 1285/10168 -> 1286/10170 (re-based onto 16215a13).
 *
 * Baseline update (#4988, 2026-11-16): the service login gains its own
 * E*TRADE token through the 3-legged flow (#945 Q10, option 1) — the new
 * service-user E*TRADE routes, the PEP inventory entries that name them,
 * the client calls and the Service User panel, and the runbook section
 * that documents the flow all name the provider they integrate —
 * dispositioned INTEGRATION (naming the provider is their job): 2 new
 * rows (serviceUserApi.ts etrade 14 — the route literals, the three
 * client functions and their doc comments; ServiceUserSection.tsx etrade
 * 18 — the authorize button, the verifier PIN input, the checklist copy
 * and the call sites) and 5 raises (service-identity.md etrade 10->27 —
 * the new authorization section; serviceUser.ts etrade 2->44 — the three
 * routes, their dispatch and their audit events; iaaaEndpointCatalog.ts
 * etrade 34->44 — the three endpoint entries; etradeOAuth.ts etrade
 * 123->124 — the identity parameter threaded into the exchange;
 * pepGateway.ts etrade 5->8 — the two inventory entries and their
 * comment). Baseline totals move 1303/10407 -> 1305/10512.
 * Baseline update (#4856, 2026-11-17): the evaluate route's panel
 * screen cuts over to the strategy workflow host, gated — the gate
 * and host dispatch name the provider they integrate,
 * dispositioned INTEGRATION (naming the provider is their job): 1
 * new row (etradeOptionsEvaluate.ts nasdaq 1 — the universe
 * descriptor literal) and 1 raise (etradeOptionsEvaluate.ts etrade
 * 25->29 — the broker derivation literal, the gate and derivation
 * comments naming the platform, and the service type reference).
 * Baseline totals move 1308/10537 -> 1309/10542 (re-based onto
 * c26e0d2c).
 * Baseline update (#6116): the D1 options schema preserves the E*TRADE
 * broker default on `mas_trades`, and the D1 discovery source explicitly
 * selects E*TRADE. These are integration identifiers, not platform framing:
 * drizzleSchema.ts 7->8 and etradeOptionsEvaluate.ts 29->30.
 * Baseline update (#4896, 2026-11-17): the comparison legs cut
 * over to the comparison workflow host, gated — the gate
 * derivations name the provider they integrate, dispositioned
 * INTEGRATION (naming the provider is their job): 1 new row
 * (comparisonNlqRunner.ts etrade 1 — the NLQ leg's derivation
 * literal) and 1 raise (etradeOptions.ts etrade 65->66 — the
 * panel leg's derivation literal in the delegation call). The
 * shared dispatch module names no provider. Baseline totals move
 * 1314/10672 -> 1315/10674 (re-based onto 67197ab8, preserving
 * the main-side accountBindings row); the INTEGRATION marker is
 * restated 700/7069 -> 707/7306 (direct recount — the marker was
 * stale before this change).
 * Baseline update (#4858, 2026-11-17): the goal options leg cuts
 * over to the goal workflow host, gated — the dispatch site stamps
 * the universe descriptor literal, dispositioned NOT-PROVIDER (the
 * descriptor names the listings feed the leg resolves through, not
 * a serving provider): 1 raise (screener-agent.ts nasdaq 10->11).
 * The shared dispatch module names no provider. Baseline totals
 * move 1330/10827 -> 1330/10828; the NOT-PROVIDER marker is
 * restated 74/291 -> 74/298 (direct recount — the marker was stale
 * before this change).
 * Baseline update (#5344, 2026-11-18): the CBO parity inventory +
 * audit record file under docs/architecture/survey/ as verbatim dated
 * snapshots (2026-11-18) — the inventory report, its three evidence
 * files, and the 28-issue audit record. The evidence files name the
 * broker identifiers they surveyed (the TradeHub.tsx file
 * name, the /etrade/... route paths, the paid-seam identifiers);
 * neutralizing those mentions would falsify the evidence record, so
 * all rows are dispositioned HISTORICAL: 3 new rows (ux-actions.md
 * etrade 24; routes.md etrade 3; compliance.md etrade 2). The
 * inventory report and the audit record carry no provider-brand
 * rows. The HISTORICAL marker is restated 162/791 -> 165/820.
 * Baseline totals move 1332/10848 -> 1335/10877 (direct recount on
 * bc0222ee).
 * Baseline update (#4239, 2026-11-18): the token-renewal record
 * names its callback (autoRenewETradeTokens) in the record builder,
 * the home title branch, and the classifier's exact-match rule —
 * data-bearing identifiers, dispositioned INTEGRATION (not framing):
 * 2 new rows (scheduleKinds.ts etrade 1;
 * unifiedScheduleManagement.ts etrade 1) and 1 raise
 * (scheduleDetail.ts etrade 2 -> 3). No global-total restatement:
 * totals are not pinned (#3917).
 * Baseline update (#3515 S3 batch 8, 2026-11-18): the console
 * migration moves the E*TRADE OAuth adapter's ten warn/info sites to
 * the structured logger, and the new event names (`etradeOAuth.*`)
 * plus the per-function `component: "security/etradeOAuth"` lines
 * name the provider whose adapter this file is — naming the
 * provider is the adapter's job, so the row is dispositioned
 * INTEGRATION: 1 raise (etradeOAuth.ts/etrade 124->131). The
 * verbatim `E*TRADE` messages are unchanged (one message line per
 * site, replacing exactly one such line). Baseline totals move
 * 1335/10877 -> 1335/10884.
 * Baseline update (#5822, 2026-11-19): the quote freshness gate
 * (#4437 slice 1) checks the quote cache in the four screen-run
 * quote binds, so the binds' per-provider cache namespaces and
 * comments name the provider they serve — dispositioned
 * INTEGRATION (naming the provider is the binds' job): 3 raises
 * (screenerPipeline.ts etrade 111->118 / yahoo 80->84 / alpaca
 * 27->32). The doc prose was neutralized instead (the screener
 * doc's freshness-rule paragraph names no provider and lists no
 * namespace), so no docs row moves and no new row is created.
 * Baseline totals move 1359/11049 -> 1359/11065.
 * Baseline update (#5823, 2026-11-19): the screener's feed stage
 * reads through the #3941 capture-wired provider (#4437 slice 2),
 * so the step handler binds the quote/history deps over the
 * provider construction — dispositioned INTEGRATION (naming the
 * provider is the registry's and the wiring's job): 4 new rows
 * (screenerPipelineJobs.ts etrade 4 / alpaca 3 / yahoo 12,
 * jobPipelineWorkflow.ts yahoo 1) and 4 raises
 * (scheduledTasksPipeline.ts yahoo 1->2, screener-agent.ts yahoo
 * 68->71, feedPipelineJobs.ts yahoo 85->86, feedProviderWiring.ts
 * yahoo 3->7). The doc prose was neutralized instead (the j-stack
 * doc's feed-path paragraph names no provider brand), so no docs
 * row moves. The screener-agent etrade row shrinks 95->93 (the
 * stage-time bind fallback is gone) — a decrease, which passes.
 * Baseline totals move 1359/11065 -> 1363/11094.
 * Baseline update (#4436, 2026-11-20): the E*TRADE-named
 * fallback marker is replaced by the explicit broker-neutral data
 * mode (yahooDataMode), so the E*TRADE-named marker lines go and
 * the mode's prose names no provider — every comment that said
 * "Yahoo data mode" now says "the data mode", and the only
 * provider-brand lines the mode adds are the ones that must name
 * the serving source: the planner's two UI/record label strings
 * ("Yahoo full-dataset testing mode (delayed quotes, stocks
 * only)" / "Yahoo gap-fill mode (delayed quotes, stocks only)")
 * and the provider-id literal the full-dataset value resolves
 * to. Dispositioned INTEGRATION — provenance naming the actual
 * serving source, the same reason the adapters' and registries'
 * rows are INTEGRATION: the label is the run's provenance, and
 * neutralizing it would falsify what served the run's quotes.
 * 1 raise (stockScreenPlanner.ts yahoo 2->3) and 13 shrinks
 * (goalScreenDispatch.ts etrade 1->0, screener-agent.ts etrade
 * 95->91 / yahoo 71->70, goalDrivenScreen.ts etrade 3->2 /
 * yahoo 2->1, goalScreenReports.ts etrade 2->0 / yahoo 3->2,
 * scheduledTasks.ts etrade 91->87 / yahoo 17->15,
 * screeningRuntime.ts etrade 5->3 / yahoo 15->13,
 * screenerReportPdf.ts etrade 10->7, screenerCollation.ts
 * etrade 2->0, workflowPorts.ts etrade 5->2). Three rows vanish
 * (goalScreenDispatch etrade, goalScreenReports etrade,
 * screenerCollation etrade). (Rebased onto a8aa5b67 first: #5912
 * added one row / one line, so this update starts at 1364/11095;
 * #5610 touched no census row.)
 * Baseline totals move 1364/11095 -> 1361/11067.
 * Baseline update (#6076, 2026-11-22): nine CFO-lane survey
 * snapshots land in docs/architecture/survey/ as verbatim dated
 * records — the tables rationalization (#6056), run-logging
 * research (#6005), J-stack fit/gap master + stock + options
 * inventories (#3550), broker/provider-neutrality inventory
 * (#3460), options-screening + report-scope inventories (#2528),
 * and the stock-screen gap->issue map. The snapshots name the
 * providers they surveyed; neutralizing those mentions would
 * falsify the dated record, so all rows are dispositioned
 * HISTORICAL: 23 new rows (report-scope etrade 1 / yahoo 1;
 * screening etrade 7 / yahoo 1; neutrality etrade 67 / alpaca 10 /
 * nasdaq 1; fit-gap etrade 21 / alpaca 10 / yahoo 7 / nasdaq 1;
 * options etrade 11 / alpaca 4 / yahoo 1 / nasdaq 1; stock
 * etrade 4 / alpaca 1 / yahoo 8 / nasdaq 1; gap-map etrade 24 /
 * alpaca 4 / yahoo 18 / nasdaq 2). The HISTORICAL marker is
 * restated 165/820 -> 188/1026.
 * Baseline totals move 1367/11080 -> 1390/11286 (direct recount on
 * 7d3c4259; the header's last recorded 1361/11067 was stale).
 * Baseline update (#6072, 2026-11-22): the goal-run composition's
 * options-leg binding builds the goal leg's host-dispatch input, and
 * the universe descriptor names the goal universe's provider id
 * (`{ provider: "nasdaq" }`, the same literal `runGoalScreenOnEngine`
 * already carries for the same input) — naming the provider is the
 * leg dispatch's job, so the one new line is dispositioned
 * INTEGRATION. 1 raise (screener-agent.ts nasdaq 11->12).
 * Baseline totals move 1390/11286 -> 1390/11287.
 * Baseline update (#6171, 2026-11-22): the options chain fetch fix names
 * the provider in the Alpaca adapter's own error messages — the assembly
 * throws "Alpaca option chain for <symbol> <expiry>: no contracts listed"
 * and "no contract had a two-sided quote" instead of returning null
 * silently, so a failed run's message names its cause. Naming the
 * provider is the adapter's job, so the two new lines are dispositioned
 * INTEGRATION. 1 raise (optionsData.ts alpaca 23->25). The screener's
 * new comment mentions were neutralized instead ("broker client",
 * "platform path"), so no screener row is added or raised.
 * Baseline totals move 1390/11287 -> 1390/11289.
 * Baseline update (#6074, 2026-11-22): the goal options leg runs
 * the options-pipeline nodes in-process (6d-c), and its universe
 * resolution stamps the same universe descriptor literal
 * (`{ provider: "nasdaq" }`) onto the leg's request — naming the
 * provider is the leg's job, so the new row is dispositioned
 * INTEGRATION, as the #4856/#6072 rows for the same literal. The
 * row counts 2 lines: the stamp itself plus the resolver's doc
 * comment naming the descriptor. The engine-doc prose was
 * neutralized instead (it names the shared default's provider,
 * not the brand), so no docs row moves.
 * 1 new row (screenerPipelineJobs.ts nasdaq 2).
 * Baseline totals move 1390/11289 -> 1391/11291.
 * Baseline update (#6208, 2026-11-23): the snapshots fetch chunks
 * into ≤100-symbol requests, and a failed chunk logs the upstream
 * body server-side — both new lines name the provider in its own
 * adapter, so they are dispositioned INTEGRATION. 1 raise
 * (optionsData.ts alpaca 25->27): the chunk-limit comment naming
 * the documented limit, plus the server-side error log line.
 * Baseline totals move 1391/11291 -> 1391/11293.
 * Baseline update (#6423, 2026-11-24): the data-layer docs move
 * (docs(6113)) adds eight documents under docs/architecture/data/;
 * six of them name providers — the surveys and research name the
 * providers they survey (E*TRADE, Yahoo, Alpaca, Nasdaq) by
 * definition, so the new rows are dispositioned INTEGRATION, as the
 * data-model.md rows (#4802/#4813): neutralizing the names would
 * make the surveys unusable. 18 new rows (6 files), 58 lines;
 * table-domains.md and data-studio-scope.md carry no
 * provider-brand row. (Counted totals before this update are
 * 1392/11294 — the #6208 note's 1391/11293 is stale by the un-noted
 * #6160 row.)
 * Baseline totals move 1392/11294 -> 1410/11352.
 * Baseline update (#6438, 2026-11-24): the UX client reads the served
 * MCP catalogue (GET /api/mcp/catalog) and the hand-maintained
 * src/client/mcpEndpointsData.ts is retired to
 * mcpEndpointsData.deprecated.ts (rename only, gitops §22). The
 * deprecated file's content is unchanged, so its 3 rows move with
 * it at the same counts; the REST entries move verbatim to
 * src/client/restEndpointsData.ts, whose provider mentions are the
 * entries' own paths and descriptions — dispositioned INTEGRATION,
 * as the old file's rows. The 14 retired MCP gap rows shrink
 * iaaaEndpointCatalog.ts/etrade 44->40 (their item/source lines
 * named the provider); the new client modules carry no
 * provider-brand row. 3 rows removed, 6 rows added.
 * Baseline totals move 1410/11352 -> 1413/11394.
 * Baseline update (#6528, 2026-11-25): the Phase 1 Config census lands
 * seven documents under docs/architecture/survey/ — the six universal-
 * context surveys (context RCA + plan, resolvers + issues, copies and
 * overlaps, target-state counts, domain attribution, per-domain end
 * state) plus the #6528 census seed record. The surveys name the
 * providers/brokers they surveyed (the E*TRADE/Alpaca/Yahoo/Tastytrade
 * resolver and context identifiers, the Nasdaq index, the Interactive
 * Brokers name); neutralizing those mentions would falsify the evidence
 * record, so all rows are dispositioned HISTORICAL, as the #4791/#3121/
 * #6076 survey precedents. 18 new rows, 101 lines. The HISTORICAL
 * marker is restated 188/1026 -> 206/1127. (Counted totals before this
 * update are 1415/11409 — the #6438 note's 1413/11394 is stale by 2 rows
 * / 15 lines of un-noted drift, the same class the #6423 note records;
 * the NOT-PROVIDER marker's 298 lines is likewise one line short of the
 * 299 counted, left as-is.)
 * Baseline totals move 1415/11409 -> 1433/11510.
 * Baseline update (#6540, 2026-11-25): Phase 2 defines the one
 * universal env context (`UniversalEnvContext`,
 * `resolveUniversalContext`) in src/config/environment.ts. The new
 * resolver records the resolution source per setting, so it names the
 * provider's own env bindings (`ETRADE_ENVIRONMENT`,
 * `ET_BASE_URL` host-gating via `isETradeHost`) and reads the core
 * broker credentials (`resolved.etrade.apiKey/apiSecret`) — 6 new
 * brand lines, 1 removed (the old cascade comment's "E*TRADE
 * credentials" line is now "broker credentials"): environment.ts/
 * etrade 51 -> 56. Dispositioned INTEGRATION: naming the provider is
 * the config module's job — it resolves the provider's own env
 * bindings, and neutralizing the binding names would falsify the
 * source record. No other row moves.
 * Baseline totals move 1433/11510 -> 1433/11515.
 * Baseline update (#3121, 2026-11-28): SupraTik phase 1 moves the
 * scheduling capability as-is from OrchestratorAgent into
 * ScheduledAgent — dispatch moves, domain execution stays. The moved
 * code names the provider it serves: the token-renewal callback's own
 * name is the provider brand, so the rows grow where the moved code
 * lands and cannot be neutralized without renaming the callback (out
 * of scope, behavioral — the #3788 precedent): 3 raises, dispositioned
 * INTEGRATION — orchestrator.ts/etrade 20 -> 22 (the deprecated
 * forwarding shims name the callback they forward to, incl. the
 * ETradeEnvironment type); scheduleMaintenance.ts/etrade 2 -> 3 (the
 * moved stagger comment names the E*TRADE budget the :35 stagger
 * protects — the comment moved here from orchestrator.ts with the
 * strategy-scan arming); scheduled-agent.ts/etrade 2 -> 6 (the moved
 * callback methods now live on this host: the autoRenewETradeTokens
 * method, dispatch entry, and host doc comment). No other row moves.
 * Baseline totals move 1448/11593 -> 1448/11600. (Counted totals
 * before this update are 1448/11593 — the #6540 note's 1433/11515 is
 * stale by 15 rows / 78 lines of drift since, incl. the #6610 rows,
 * the same class the #6528 note records.)
 * Baseline update (#6933, 2026-12-02): the gather leg's portfolio
 * fetch moves verbatim out of ScreenerAgent into its own service
 * module so platform code can use the pure helper without importing
 * the agent class module. The moved code names the provider it
 * serves (`"etrade"` literal, `ETradeService` type, `Yahoo` in the
 * no-broker comment), so the rows move with it, dispositioned
 * INTEGRATION — the provider id is the fetch's dispatch input, and
 * neutralizing it would falsify the dispatch. 2 rows move:
 * screener-agent.ts etrade 91->88 / yahoo 70->69 (the etrade row
 * also absorbs 1 line of pre-existing seed drift: the base file
 * measures 90 against the 91 seed); portfolioBook.ts etrade 3 /
 * yahoo 1 (new rows). No other row moves.
 * Baseline totals move 1448/11600 -> 1450/11600 (net zero lines).
 * Baseline update (#7126, 2026-12-03): the Credentials family
 * moves off the SessionQuota DO onto D1 (#6803) — the token
 * composition root, the new D1 credential adapter, the Drizzle
 * schema and the D1 catalogue now name the brokers whose
 * credentials they store, dispositioned INTEGRATION (naming the
 * provider is their job: the bucket names, key prefixes
 * `etrade:token:<env>:<login>` / `ibkr:token:<login>`, the
 * broker column default and the catalogue's key-shape comment
 * ARE the credential store's identity). 3 raises
 * (createTokenPorts.ts/etrade 6->13 — the D1 family
 * composition: broker kv, etrade lister, the
 * public/etrade/ibkr bucket guard; drizzleSchema.ts/etrade
 * 5->7 — the iaaa_broker_tokens key-shape doc + the broker
 * column default; d1Catalogue.ts/etrade 4->5 — migration
 * 0105's catalogue comment naming the full key) and 5 new
 * rows (createTokenPorts.ts ibkr 3, d1CredentialAdapter.ts
 * etrade 4 / ibkr 2, drizzleSchema.ts ibkr 3,
 * d1Catalogue.ts ibkr 1). Plus 3 further raises from the
 * shard-2 prod fixes in the same slice, dispositioned
 * INTEGRATION (cross-references between the broker adapters
 * are integration naming, the adapters' job): d1CredentialAdapter.ts
 * etrade 4->5 — the no-TTL expiry doc naming the access-token
 * put; d1CredentialAdapter.ts ibkr 2->3 — the sibling-accessor
 * doc; publicOAuth.ts etrade 3->4 — the revoke-audit rule
 * naming the sibling revoke. No other row moves.
 * Baseline totals move 1450/11600 -> 1455/11626.
 * Baseline update (#7056 G2, 2026-12-03): the API catalogue grows with
 * the Worker prefix-router routes (145 -> 183) and the explorer
 * catalogue is generated from the served spec — the new inventory
 * names the serving provider in its item/source lines, the generated
 * explorer overlay transcribes the providers its routes serve, and
 * the zod route schemas carry the provider id as example values,
 * all dispositioned INTEGRATION (naming the serving provider is
 * the inventory's job; removing them would falsify the inventory).
 * The routeSchemas nasdaq row is NOT-PROVIDER: the exchange enum
 * value names the stock exchange. 1 raise
 * (iaaaEndpointCatalog.ts/etrade 44 -> 64 — the new etrade
 * entries' item/source lines) and 6 new rows (routeSchemas.ts
 * yahoo 3 / nasdaq 1; iaaaEndpointCatalog.ts alpaca 1;
 * restEndpointOverlay.ts etrade 31 / alpaca 4 / yahoo 3). The
 * regenerated explorer file's own rows shrink or hold
 * (restEndpointsData.ts etrade 35 -> 30, alpaca 4, yahoo 3).
 * Baseline totals move 1455/11629 -> 1461/11692.
 * Baseline update (#6861 slice 1, 2026-12-05): the scheduler
 * census register names two provider-route files by their paths,
 * so the register carries one etrade row of two lines —
 * dispositioned INTEGRATION (data-bearing identifiers, not
 * framing: the gate measures the exact paths, and neutralizing
 * them would falsify the register). 1 new row
 * (schedulerCensus.ts/etrade 2).
 *
 * Baseline update (#7221, 2026-12-05): the D1 home for trade drafts
 * lands the trade port family — the D1 adapter, the in-memory twin,
 * the port definitions and the trades-in-memory mode resolver. The
 * new modules name the provider whose trades they serve (the E*TRADE
 * adapter names, the broker id literals, the mode resolver's provider
 * binding), dispositioned INTEGRATION — naming the provider is the
 * adapters' job — and the 8 raises are the same naming landing in
 * the modules the home touches (nlq/execution.ts etrade 78 -> 80,
 * autopilot.ts 4 -> 7, brokerOrderCommands.ts 2 -> 4,
 * cancelOrderCommands.ts 2 -> 6, publicCommands.ts 3 -> 5,
 * server.ts 1 -> 3, brokerOrders.ts 31 -> 33,
 * etradeBrokerOrders.ts 33 -> 37). 7 new rows
 * (tradesInMemoryMode.ts 5, createTradePorts.ts 6,
 * d1TradeAdapter.ts 2, inMemoryTradeAdapter.ts 1, tradePorts.ts 4,
 * tradePortsProvider.ts 1, registerServerPortBuilders.ts 2).
 * (Counted totals before this update are
 * 1597/12804 — the header's last recorded 1461/11692 (#7056) is
 * stale by 136 rows / 1112 lines of un-noted drift since, the same
 * class the #6528 note records.) Totals move 1597/12804 -> 1604/12846.
 * Baseline update (#7388 slice 1, 2026-12-08): the saga/auth/social
 * bridged routes gain strict per-field Zod schemas, and the schema
 * names carry the provider the routes serve — the E*TRADE OAuth
 * schemas live in the shared domain-schemas module and are wired
 * into the auth & public route module, dispositioned INTEGRATION
 * (naming the provider is the routes' and schemas' job; the
 * schemas document the provider's own OAuth/status/diagnostics
 * responses, and neutralizing them would falsify the contract).
 * 1 new row (domainSchemas.ts/etrade 14) and 2 raises
 * (authPublicRoutes.ts/etrade 8->19 — the ETrade* schema imports
 * and per-route wiring; deprecations.md/etrade 4->5 — the slice-1
 * ledger entry names the ETrade replacement schema).
 * (Counted totals before this update are 1614/12877 — the header's
 * last recorded 1604/12846 (#7221) is stale by 10 rows / 31 lines of
 * un-noted drift since, the same class the #6528 note records.)
 * Totals move 1614/12877 -> 1615/12903.
 * Baseline update (#7388 slice 2, 2026-12-09): the market-data (feeds)
 * slice adds strict per-field schemas for the quote-source routes, and
 * the schemas name the providers the handler itself returns/accepts —
 * the response enum and the body describe carry auto/alpaca/yahoo,
 * dispositioned INTEGRATION (neutralizing them would falsify the
 * contract). One comment mention was reworded to "the three valid
 * sources" instead of adding a third mention per term. 2 new rows
 * (domainSchemas.ts/alpaca 2, domainSchemas.ts/yahoo 2). (The header's
 * last recorded 1615/12903 (#7388 slice 1) is stale by 1 row / 6 lines
 * of un-noted drift since, the same class the #6528 note records.)
 * Totals move 1616/12909 -> 1618/12913.
 * Baseline update (#7465, 2026-12-09): the reorganized tech-stack
 * inventory (265 technologies, per-tier sections + full matrix + the
 * Cloudflare-to-FOSS mapping) names the providers its data-provider
 * adapters and provider-API rows integrate — E*TRADE, Alpaca, Yahoo,
 * Nasdaq, Public.com, Schwab, Interactive Brokers — and the
 * complementary-provider row names Finnhub / Polygon / Alpha Vantage
 * (IROS §10.2 item 5), dispositioned INTEGRATION — naming the
 * provider is the adapters' job, as in #5404/#5520; neutralizing the
 * rows would remove the inventory the tech-stack doc exists to record.
 * The schema lifecycle doc names the Nasdaq-100 screen schedule its
 * 0002 migration restores — provenance naming of the migration content,
 * INTEGRATION. 3 new rows (tech-stack polygon 2, tech-stack finnhub 2,
 * schema-management-lifecycle nasdaq 1) and 6 raises (tech-stack etrade
 * 3->5, public.com 1->3, alpaca 2->7, yahoo 2->4, schwab 1->2, ibkr
 * 3->5). (Counted totals before this update are 1619/12917 — the
 * header's last recorded 1618/12913 (#7388 slice 2) is stale by 1 row /
 * 4 lines of un-noted drift since, the same class the #6528 note
 * records.) Totals move 1619/12917 -> 1622/12936.
 * Baseline update (#7146, 2026-12-10): the job-definition seed
 * migration names the feed jobs by their file-based ids, which ARE
 * the provider brands (yahoo/alpaca/etrade-quotes and
 * their derivatives) — data-bearing identifiers and the FK parents
 * the seed exists to create, dispositioned INTEGRATION.
 * 4 new rows (0007_job_definition_seeds.sql etrade 10, alpaca 10,
 * yahoo 44, nasdaq 26). Totals move 1622/12936 -> 1626/13026.
 * Baseline update (#7146, 2026-12-11): the job-definition seed record
 * names the same file-based feed job ids verbatim, plus the live
 * inventory snapshot grouped by those ids — data-bearing identifiers,
 * dispositioned INTEGRATION for the same reason as the seed migration.
 * 3 new rows (job-definition-seeds.md etrade 9, alpaca 10, yahoo 32).
 * Totals move 1626/13026 -> 1629/13077.
 */
const BASELINE: Array<[string, string, number]> = (
  JSON.parse(
    readFileSync(join(__dirname, "neutrality_census_3525.baseline.json"), "utf8"),
  ) as { rows: Array<[string, string, number]> }
).rows;

const BASELINE_MAP = new Map(BASELINE.map(([f, t, c]) => [`${f}\t${t}`, c]));
const PLATFORM_KEYS = new Set(
  BASELINE.slice(0, 188).map(([f, t]) => `${f}\t${t}`),
);
// #3917: derived, not a hand-maintained literal — the platform slice is the
// first 188 rows, so its total follows from them.
const PLATFORM_BASELINE_TOTAL = BASELINE.slice(0, 188).reduce((sum, [, , count]) => sum + count, 0);

describe("#3525 S6 shrink-only provider-brand census pin", () => {
  const measured = measure();

  it("the measurement actually ran (walk found the census population)", async () => {
    expect(measured.size).toBeGreaterThan(500);
    let total = 0;
    for (const n of measured.values()) total += n;
    expect(total).toBeGreaterThan(5000);
  });

  it("no provider-brand row exists outside the baseline", async () => {
    const offenders = [...measured.keys()].filter((k) => !BASELINE_MAP.has(k));
    expect(
      offenders,
      "new file x term rows must be neutralized, or baselined with a census disposition + reason in the same PR",
    ).toEqual([]);
  });

  it("no row's count exceeds its baseline count (shrink-only)", async () => {
    const offenders: string[] = [];
    for (const [key, n] of measured) {
      const base = BASELINE_MAP.get(key);
      if (base !== undefined && n > base) offenders.push(`${key.replaceAll("\t", " / ")}: ${base} -> ${n}`);
    }
    expect(
      offenders,
      "counts may only shrink; a raise needs a disposition + reason in the same PR",
    ).toEqual([]);
  });

  it("the PLATFORM population only shrinks (programme headline)", async () => {
    let total = 0;
    for (const [key, n] of measured) if (PLATFORM_KEYS.has(key)) total += n;
    expect(total).toBeLessThanOrEqual(PLATFORM_BASELINE_TOTAL);
  });

  it("the baseline is a well-formed seed: unique rows, every count positive (#3917)", async () => {
    // #3917: the row total and the line total are NOT pinned as literals. They
    // moved on every additive slice and each bump broke every open PR. What
    // must hold is the shape: no duplicate file×term row, no zero/negative
    // count, and (elsewhere) every measured row present in this table.
    const keys = BASELINE.map(([file, term]) => `${file}\t${term}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [file, term, count] of BASELINE) {
      expect(count, `${file} / ${term}`).toBeGreaterThan(0);
    }
    expect(BASELINE.length).toBeGreaterThan(1000);
  });
});
