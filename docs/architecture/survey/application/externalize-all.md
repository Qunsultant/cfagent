---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes, SupraSet]
issue: null
adr: []
---

# Externalize ALL OODA selection dimensions — survey (fresh main, 2026-11-23 ~18:02 EST)

User ask 2026-11-23 18:01 EST: all variables/parameters for the rules AND the rules themselves externalized; Copilot can set any value and select any strategy / strategy-for-thesis / regime; testing by config changes only; dimensions (one/some/all strategies) × (one/some/all theses) × (one/some/all regimes); all dimensions controlling the whole loop and every stage; REUSE existing strategies/theses/regimes before adding new ones; all externalized/configurable/manageable through UX.

## Inventory (fresh main tarball, fetched 2026-11-23 ~18:02 EST)

### Strategies — two vocabularies, only one used by OODA
- OODA pipeline builds 9 structures (+1 conditional) by outlook only —
  `structuresForOutlook`, `src/services/researchPipeline.ts:460-482`:
  bullish → bull_call_spread, bull_put_spread (+ cash_secured_put if
  `ownershipStrategiesAllowed`, + pmcc if `pmccEnabled`); bearish →
  bear_put_spread, bear_call_spread; range_bound → iron_condor, butterfly
  (+ pmcc); volatile → long_straddle, long_strangle; unknown → none.
  Selection inputs are exactly 2 booleans (`ownershipStrategiesAllowed`
  default false, `pmccEnabled` default true,
  `src/services/researchConfig.ts:66-68,134-135`). NO per-strategy selection.
- Template catalog `src/trading/options/strategies/catalog.ts`: **75**
  strategies in 11 categories (single, stock, vertical, volatility,
  butterfly, condor, time, ratio, multi, synthetic, arbitrage), each with
  id/label/category/description/aliases/theses/specs. The OODA pipeline
  NEVER reads it (zero imports in `researchPipeline.ts`,
  `research-agent.ts`, `researchProviders.ts`). Only bridge is one-way in
  `src/services/researchDiscovery.ts:234-247`
  (`CATALOG_IDS_BY_PIPELINE_STRUCTURE`: 10 pipeline names → catalog ids).

### Theses — two vocabularies, no mapping
- Catalog: `ALL_THESES = ["bullish", "bearish", "range_bound", "large_move"]`
  (`catalog.ts:13`).
- OODA Outlook: `"bullish" | "bearish" | "range_bound" | "volatile" |
  "unknown"` (`src/services/researchGates.ts:38-44`). "large_move"
  (catalog) vs "volatile" (pipeline) name the same concept; no mapping
  exists (`fitDiscoveryRunner.ts:90` maps volatile→"high_vol" in a
  different dimension).
- A thesis is generated text per symbol (`draftThesis`,
  `researchPipeline.ts:389-447`), not selected from a catalog. Thesis
  strength ladder is rule values (0.4/0.55/0.6, +0.1, cap 1) in
  `RESEARCH_RULES_DEFAULTS`.

### Regimes — 5 declared, 3 live
- Type `"bull" | "bear" | "chop" | "high_vol" | "unknown"`
  (`researchPipeline.ts:112-113`). Live provider `getRegime()`
  (`src/services/researchProviders.ts:548`) is SPY-only: SPY quote + SPY
  MACD histogram; hist > 0 → bull, < 0 → bear, else chop; failure →
  unknown. `high_vol` is NEVER returned by the live feed (only in the
  type, the track-record type, and a goal-scenario case). No regime
  selection or override exists anywhere.

### Rules — declared, never read
- 21 rules in `ResearchRules` (`src/config/researchRules.ts:23-58`) with
  defaults (`:66-87`), bounds (`:91+`), `resolveResearchRules` (`:175`)
  — ZERO callers in src (verified by grep). The pipeline never reads
  `config.rules` (#6352). Carrier is `ResearchConfig.rules` +
  `researchRules.ts`.

### Carriers — what exists, what is missing
- Write path exists server-side: `ResearchConfigService.save(patch)`
  (`src/services/researchConfig.ts:312`) with a rulesVersion-bump
  invariant (`:347`). Settings API GET/POST `/api/research/settings`;
  UI is the ResearchRunsPanel "Edit filters" → "Save settings" editor
  (filters/thresholds only).
- MISSING: no strategy-selection, thesis-selection, or regime-selection
  field in `ResearchConfig` or `RESEARCH_CONFIG_SCHEMA` (25 fields, no
  `rules` entry either — #6352); no rules editor; no strategy/theses/
  regime selector in UX.
- MISSING: Copilot cannot set any research config value today. The
  research agent exposes only `run_options_research` and
  `run_goal_discovery` (`src/agents/research-agent.ts:254,280`); no
  config-writing tool exists on the agent or in the MCP surface (grep for
  update/set/save config tools: zero). A new tool must reuse
  `ResearchConfigService.save` as its write seam.

## De-dup boundary
- #6352: rule-parameter test values + rules-block UX editor + effective
  rules on the report (rules VALUES half).
- #6333 (N8): consolidated EXEC-vars UX surface (axes, durability,
  timeouts, retryBuckets, maxParallel, pacing, breaker) — NOT
  strategy/theses/regime selection; §H names research filter/strategy
  config UX gaps.
- #6343: exec-vars inventory (§H ResearchConfig fields, §I pipeline
  literals, §J model) — inventory only.
- #6037: owns the 12 rules externalization (slice (a) landed, (b)/(c)
  pipeline wiring + report snapshot not landed); parent #5973, CAIO lane.
- THIS issue: the full SELECTION dimensions (strategies × theses ×
  regimes, one/some/all) + the rules THEMSELVES as selectable units +
  Copilot-settable + the one UX surface. Extends #6352 (values) and
  #6333's surface (selectors join it, no second surface).

## Filed
- **#6360** — "[5109] Externalize ALL OODA selection dimensions: strategies x theses x regimes + the rules themselves (Copilot-settable, one UX surface)" — verified by read-back 2026-11-23 ~18:02 EST: open, labels ['lane:clo-arsi'], parent #5109 (OPEN).
