---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes]
issue: null
adr: []
---

# OODA outlook / scenarios / evaluate criteria — survey + filing record

Fresh main: tarball fetched 2026-11-23 ~18:25 EST; main head `bf2058aa`
(`fix(6151): CI — re-seed frozen combined fixture for migration 0085`).

## 1. Outlook — produced per symbol, never selected

- Type: `Outlook = "bullish" | "bearish" | "range_bound" | "volatile" | "unknown"`
  (`src/services/researchGates.ts:38-44`).
- Produced by `draftThesis` (`src/services/researchPipeline.ts:389-458`): default
  `"unknown"`, strength base 0.4. No technicals → unknown, strength 0
  ("No technical data for {symbol}; no outlook formed."). trend up +
  momentum ≥ 0 → bullish, strength 0.6; trend down + momentum ≤ 0 → bearish,
  strength 0.6; trend flat → range_bound, strength 0.55; regime `high_vol` +
  outlook ≠ unknown → `volatile` (override, :432-435); +0.1 strength per
  aligned (non-neutral) catalyst, cap 1.
- Consumed by: `structuresForOutlook` (:459-482 — bullish 2+2, bearish 2,
  range_bound 2+1, volatile 2, **unknown → []**); `gateThesisCoherence`
  (`researchGates.ts:264` — unknown adds "No directional/volatility outlook
  could be formed."); the pipeline loop (:1116 — unknown → `thesis_rejected`,
  `continue`: no chain, no structures); `scoreDirection` (:1664-1671 — only
  bullish/bearish scored; range_bound/volatile/unknown → null).
- **No outlook selection/override exists anywhere**: zero "outlook" hits in
  `src/services/researchConfig.ts`; no outlook key in
  `RESEARCH_CONFIG_SCHEMA` (25 fields, none outlook); no env carrier; no UX;
  no Copilot tool (research agent exposes only `run_options_research` and
  `run_goal_discovery`).
- Unknown today is a HARD REJECT, not a scenario: loop rejects at
  thesis_coherence, the gate fails it, the structure table returns [].

## 2. Scenarios — how many OODA analyzes

- **5 scenario rows per qualified TradeCard** — `SCENARIO_SPECS`
  (`src/services/researchEconomics.ts:538-544`, "The five spec §8 scenario
  rows"): Downside (-1 expected move, IV +0.25); Flat (0, 0); Moderate upside
  (+0.5 EM, 0); Sharp upside (+1.5 EM, IV -0.1); IV crush (-30%, spot flat).
  Built by `buildScenarioRows` (:546-601); returns [] when sigma is
  unavailable or any leg lacks chain IV (never rows on assumed IV, #926).
  Horizon: `Math.min(21, Math.max(7, Math.floor(legs[0].dte / 2)))`
  (`researchPipeline.ts:1331`) — literal 7–21 clamp.
- Per run: nasdaq100 = 100 symbols ("Universe evaluation (100)"); per symbol
  1 outlook; per evaluated symbol, structures built per outlook (up to 4);
  each qualified idea card carries the 5 scenario rows. Run budgets cap the
  work (config defaults): maxCandidates 12, maxChainsPerRun 12,
  oodaMaxIterations 40, maxIdeas 5 ("Spec: up to five").
- The EVALUATE stage does not analyze scenarios — it evaluates stored IDEAS
  of a past run: 1 evaluation row per run (`runResearchEvaluation`), due-runs
  pass capped at 5 runs, min age 24h (`evaluateDueRuns`,
  `src/agents/research-agent.ts:1437-1447`).
- Live run 2026-11-23 (`research:mwttxg38-2`): 0 qualified ideas → **0
  scenario rows materialized, 0 evaluated**.

## 3. Evaluate stage — what it does

`evaluate.apply` (`src/supra/supraflo/adapters/researchPipelineJobs.ts:332-360`) calls
`deps.runEvaluateStage` → `ResearchAgent.evaluateRun`
(`src/agents/research-agent.ts:1249-1425`) → `runResearchEvaluation`
(`src/services/researchPipeline.ts:~1560-1655`). Per idea: re-fetch the
follow-up quote (unavailable → data-quality failure, pnl null, direction
null); invalidation heuristic (spot beyond breakeven band); P&L estimate
(intrinsic value at eval spot minus mid-price open cost); direction score
(`scoreDirection`). Aggregates: evaluated, invalidated, avgPnlPerUnit,
dataQualityFailures, directionAccuracy (fraction correct among scored).
Then: usage metering + best-effort thesis-realization telemetry projection.
Due-runs pass (`evaluateDueRuns`): `selectRunsDueForEvaluation` picks runs
older than minAgeMs with no evaluation row, oldest first, capped at `limit`.
Track-record feedback is read at run start (:920-960) and reorders structure
families by historical direction accuracy (:1180-1210).

## 4. Evaluate-criteria inventory — 38 items, 0 effectively externalized

| Group | Items | Status |
|---|---|---|
| A. Outcome evaluation | breakevenLower 0.98; breakevenUpper 1.02; direction-scored outlooks {bullish, bearish} only; P&L intrinsic-minus-mid method; data-quality-failure counting | 2 declared in rules, unread; 3 literal-only |
| B. Due-runs selection | minAgeMs 24h (literal default; sole caller `screenerResearch.ts:927` passes nothing); limit 5 (literal, both places) | `evaluationLookbackHours` (job config, default 24, env-parsed) has ZERO consumers in src — dead config |
| C. Track-record feedback / reordering | MIN_EVALUATED_FOR_ORDERING 10 (:924); duplicate inline 10 (:1192); weakBelow 0.4 (:1201); strongAbove 0.6 (:1201); no-data neutral 0.5 (:1199); win-rate/avgRMultiple shown, NOT ordering inputs | 2 declared in rules, unread; 4 literal-only |
| D. Scoring | weights 0.4/0.35/0.25 (:792); nonLivePenalty -1 (:793); eventRiskPenalty 0.15 (:794); rewardRisk cap 3 (:789) | 5 declared in rules, unread; 1 literal-only |
| E. Thesis strength ladder | base 0.4; strong 0.55; veryStrong 0.6; +0.1/confirmation; cap 1; no-technicals → unknown/strength 0; high_vol override → volatile | 5 declared in rules, unread; 2 literal-only |
| F. Scenario specs | 5 rows × (emMultiple, ivShock) = 10 values; horizon clamp 7–21; empty-rows-when-no-IV | 12 literal-only, declared NOWHERE |

Totals: **38 criteria; 0 read from config at decision time; 14 declared in
`src/config/researchRules.ts` but unread (`resolveResearchRules` zero
callers — #6037 slices (b)/(c) not landed); 1 declared in job config but dead
(`evaluationLookbackHours`); 23 literal-only, declared nowhere.**

## 5. Carriers / UX today

- One home for rules: `ResearchConfig.rules` + `researchRules.ts` (per #6352).
  `ResearchConfig.rules` defaults to `{}`; `rulesVersion` "1.0.0".
- `RESEARCH_CONFIG_SCHEMA` (25 fields, `researchConfig.ts:171-260`): filters,
  thresholds, DTE bands, ownership/pmcc booleans, fees, risk-free rate,
  maxCandidates — NO outlook, NO rules block, NO evaluate criteria, NO
  scenario fields. `assignmentRiskDte`, `dividendYield`, `maxChainsPerRun`,
  `oodaMaxIterations` exist in defaults but are NOT in the schema (#6333 §H).
- "Edit filters" editor: `ResearchRunsPanel.tsx:725` — renders the schema
  fields only.
- Consolidated surface: #6333 (engine, parent #6324). Rules editor: #6352.
- `ResearchConfigService.save(patch)` is the server-side write path
  (rulesVersion-bump invariant).

## 6. De-dup boundaries (bodies read)

- #6363 (catalog strategies): owns the unknown-outlook RESOLUTION defined in
  the catalog. This issue adds outlook SELECTION (one/some/all incl. unknown)
  + unknown as a valid scenario. Extends, does not duplicate.
- #6364 (thesis vocabulary): owns the thesis/outlook vocabulary mapping +
  thesis selection. The thesis-strength ladder VALUES stay owned by
  #6037/#6352, not this issue.
- #6365 (regime): owns regime selection + high_vol reachability. The
  high_vol→volatile override in `draftThesis` is owned HERE as an evaluate
  criterion (the override rule), while regime detection/selection stays in
  #6365.
- #6352 (rules values + editor): owns the 14 rules-declared evaluate
  criteria (values + editor + effective rules on the report). This issue owns
  the other 24 + the evaluate surface joining #6333.
- #6333 (consolidated UX surface): this issue's selectors/editors join it;
  no second surface.
- #6360 (dimensions umbrella): adds the outlook dimension + the
  evaluate-criteria dimension.
- #6355 (0 ms stages): prerequisite — the evaluate stage must actually
  execute before its criteria matter.

## Filed

- **#6373** — "[5109] Outlook is configurable (unknown is a valid scenario) + ALL evaluate criteria externalized (one UX surface)" — verified open, parent #5109.
