---
type: survey
status: snapshot
domains: [application]
capabilities: [SupraRes, SupraTap]
issue: null
adr: []
---

# Leg A — Rule parameters + quote_quality / chain_failed inconsistency

**Leg:** A (items 1 + 2 of the OODA follow-ups programme)
**Date:** Mon 2026-11-23 (work done ~17:41–18:00 EST)
**Repo:** Qunsultant/cfagent (public, TypeScript, Cloudflare Agents SDK)
**Fresh main head worked from:** `581115c91f28dca128d7e5792c78dbaed0b14035`
— `fix(6258): record the id-migration on post-login alias conflict`,
committed 2026-11-23T22:17:07Z. Verified two ways: GitHub MCP `list_commits`
(head of `main`) and `git ls-remote https://github.com/Qunsultant/cfagent.git HEAD`
against a tarball of `main` downloaded 2026-11-23 ~22:42 UTC. All `file:line`
cites below are into that tree.

**Live run under investigation:** `research:mwttxg38-2`, manual, 2026-11-23
17:20:51 EST, alpaca/paper + nasdaq100, rules 1.0.0, 9,270 ms total, all 6
stages completed, 0 ideas / 0 watchlist / 14 rejected.

**Scope / constraints honoured:** RCA + draft issue bodies only. No repo files
edited, nothing pushed, no PRs, no issues filed (the coordinator files them).
No edits to `researchJobConfig.ts`, `researchPipelineJobs.ts`,
`jobDefinitionCatalog.ts` (Fix 2 in flight by a separate subagent).

## 0. What #6343 already covers, and what is missing

Checked first, as instructed: #6343 ("Exec-vars inventory", OPEN, parent
#6324) via MCP `issue_read` (body truncated by the tool at ~62k chars) and
then in full via the GitHub issue page (847 lines, crawled 2026-11-23 22:44 UTC).

**Already covered — do not duplicate:**

- **§H** inventories every `ResearchConfig` field
  (`src/services/researchConfig.ts:115-146`, defaults) with stored-settings +
  UX status: `marketCapMin` $5B, `priceCap` null, `universe` NASDAQ100,
  `etfsIncluded` true, `maxIdeas` 5, `quoteFreshnessSeconds` 300,
  `maxQuoteAgeSeconds` 900, `maxSpreadPct` 15, `minOptionVolume` 10,
  `minOpenInterest` 50, `minDte` 7, `nearExpiryMinDte` 30,
  `nearExpiryMaxDte` 45, `leapsExpiryMinDte` 180, `maxExpiriesPerBand` 4,
  `calibratedNearMaxDte` 120, `calibratedLeapsMaxDte` 400,
  `assignmentRiskDte` 7, `ownershipStrategiesAllowed` false, `pmccEnabled`
  true, `autoEmail`/`emailTo`, `riskFreeRate` 0.05, `dividendYield` 0,
  `feePerContract` 0.65, `slippagePerContract` 0.02, `maxCandidates` 12,
  `maxChainsPerRun` 12, `oodaMaxIterations` 40, `rulesVersion` "1.0.0",
  `stageModes` {}, `rules` {} — including the PARTIAL flags I re-verified on
  fresh main (see §1.3).
- **§H rules table** lists all 21 rules in `src/config/researchRules.ts:66-87`
  with defaults and bounds (`:91-112`).
- **§I** lists the pipeline inner literals (PMCC const, `pickExpiry` 30/45,
  width, horizon clamp, fallback DTE 30, `selectRunsDueForEvaluation`
  `limit = 5`, `MIN_EVALUATED_FOR_ORDERING` 10, the duplicate bare `10`,
  the OODA budget accounting note) — **but its line numbers are into the
  older tree (head `f7b55d26`, ~21:39 UTC) and have drifted** (e.g. PMCC
  const §I says `:427`, fresh main says `:457`; `pickExpiry` calls §I says
  `:525,547,703`, fresh main says `:555,577,733`). Any issue that reuses §I
  must re-derive line numbers on fresh main; the table in §1 below does.

**Missing from #6343 (this leg's additions):**

1. The pipeline-side literals for the thesis/scoring rules are not pinned as
   rows: thesis ladder (`researchPipeline.ts:398,419,422,425,433`), score
   weights + penalties (`:792-794`), PMCC moneyness 0.9 (`:565,732`),
   track-record reorder thresholds (`:1201`), breakeven band (`:1587`),
   the `* 3` pre-screen multiplier (`:876,1033`). §I covers only a subset
   of the 21 rules' pipeline twins.
2. Gate-level literals that live in `researchGates.ts` and are in **neither**
   the config nor the rules block: chain/quote drift tolerance `0.02`
   (`:125`), economics recomputation tolerance `0.05` (`:316`), thesis
   minimum length 20 chars (`:261`).
3. The categorical event-risk rule: **any** dated catalyst (earnings /
   ex-div, even `direction: "neutral"`) sets `eventRisk`
   (`researchPipeline.ts:1235-1236`), which subtracts 0.15 from the score
   (`:794`) **and** fails `risk_review` (`researchGates.ts`, gate 6). There
   is no threshold to tune — it is a behaviour, not a number — and §H/§I do
   not name it.
4. The `rules` block has **no UX editor** — §H says "not verified in this
   survey". Verified now: `RESEARCH_CONFIG_SCHEMA`
   (`researchConfig.ts:171-...`, 25 fields) contains no `rules`,
   `stageModes`, `assignmentRiskDte`, `dividendYield`, `maxChainsPerRun`,
   `oodaMaxIterations`, or `rulesVersion` entry. Stored + validated, but not
   UX-editable.
5. The reproducibility gap: the report snapshots the **stored partial**
   `rules` (usually `{}`), never the **resolved** values — and the pipeline
   never resolves them at all (see §1.2). The PDF prints the snapshot's first
   40 keys + `rulesVersion` (`researchReportPdf.ts:294-314`), so a report
   labelled "rules 1.0.0" does not record the values it ran under.
6. The chain-selection seam: `getChain` reads its bands from
   `{...RESEARCH_CONFIG_DEFAULTS, ...chainRules}`
   (`researchProviders.ts:296`), and only one construction site passes the
   loaded stored config as `chainRules` (`research-agent.ts:626`,
   `buildProvider` — the run path). The other three sites
   (`:883,1167,1313`, discovery / quote-refresh / evaluation) pass no
   `chainRules`, so they silently fall back to code defaults.
7. `assignmentRiskDte`'s duplicate default `7` in
   `src/services/strategyComposition.ts:186` (named in §H, kept here as a
   cross-check item, not a new row).

## 1. Item (1) — Rule-parameter inventory

### 1.1 The carrier question — answered against the task's suggestion

The task suggests reusing "the existing config home
(`researchJobConfig.ts` / the exec-vars home)". **That is the wrong home for
rule parameters, and using it would create the second home the task forbids:**

- The repo already has exactly one designated home for research decisions:
  `ResearchConfig` + `ResearchConfigService`
  (`src/services/researchConfig.ts:1-14` — "ONE config owner:
  ResearchConfigService"), with the 21 strategy rules as the versioned block
  `ResearchRules` (`src/config/researchRules.ts`, #6037 slice (a)).
- `researchJobConfig.ts` owns job timings, exec-mode axes, the guard window
  and AOP flags (`DEFAULT_RESEARCH_JOB_CONFIG`) — no rule value lives there,
  and no rule value should move there.
- **Carrier (recommendation): `ResearchConfig.rules` (stored
  `research.rules`, validated by `validateResearchRules`, versioned by
  `rulesVersion`) for the 21 strategy rules; the existing `ResearchConfig`
  fields for the filter/gate thresholds.** No new home, no second store.

### 1.2 Status: the seam exists, the wiring does not

- #6037 ("Externalize the OODA strategy constants…", OPEN, parent #5973,
  agent #CAIO-quns) slice (a) is done: `researchRules.ts` declares all 21
  rules with defaults, bounds, validator, and a version-bump invariant
  enforced on save (`researchConfig.ts`, `save()` refuses a rules change
  without a `rulesVersion` bump). Its header (`researchRules.ts:1-22`) says
  explicitly: "the pipeline reads these values in slices (b) structure
  selection and (c) scoring/thesis… Until then the literals stay where they
  are."
- **Verified on fresh main: slices (b)/(c) have NOT landed.** The pipeline
  never calls `resolveResearchRules` / never reads `config.rules`
  (`researchPipeline.ts` references `config.rulesVersion` only as a label:
  `:980`, `:1461`, `:1635`). Every rule below is still a code literal in the
  decision path. A stored `research.rules` override today changes **nothing**
  in the pipeline — it only changes what the report snapshot claims.
- The **one exception that already works today**: the chain-selection bands.
  The run path passes the loaded stored config as `chainRules`
  (`research-agent.ts:626`), and `getChain` applies
  `nearExpiryMinDte / nearExpiryMaxDte / leapsExpiryMinDte /
  maxExpiriesPerBand / calibratedNearMaxDte / calibratedLeapsMaxDte`
  (`researchProviders.ts:84-91,296`). So the DTE bands **are** adjustable
  today via stored settings — which is why the AAPL failure is a live
  config question, not only a code question.

### 1.3 Inventory table (fresh main, head 581115c9)

Status key: **LIVE** = already effective via stored settings + UX;
**STORED** = stored + validated, no UX field; **DECLARED** = declared in
`researchRules.ts`, pipeline still reads its own literal; **LITERAL** = code
literal with no home at all.

#### A. Filter / gate thresholds — `ResearchConfig` (all LIVE unless noted)

| Parameter | File:line (default) | Value | Gate / decision it controls | Status |
|---|---|---|---|---|
| `marketCapMin` | `researchConfig.ts:116` | $5,000,000,000 | ORIENT pre-screen: non-ETF below → `filtered` (`researchPipeline.ts:1089`) | LIVE |
| `priceCap` | `:117` | null | ORIENT pre-screen: quote above → `filtered` (`:1094`) | LIVE |
| `etfsIncluded` | `:119` | true | ORIENT pre-screen: ETF excluded → `filtered` (`:1084`) | LIVE |
| `universe` | `:118` | `"NASDAQ100"` | Universe resolution | LIVE |
| `maxIdeas` | `:120` | 5 | Early stop when qualified + watchlist full (`:1054`) | LIVE |
| `maxCandidates` | `:142` | 12 | Screened slice = `maxCandidates × 3` = 36 symbols (`researchPipeline.ts:876,1033`) | LIVE (multiplier `3` itself is a literal, see §C) |
| `maxChainsPerRun` | `:143` | 12 | Chain budget; further symbols not attempted (`:1126`) | STORED (no schema field) |
| `oodaMaxIterations` | `:144` | 40 | OODA loop cap (`:1046`) | STORED (no schema field) |
| `maxQuoteAgeSeconds` | `:122` | 900 s | Gate 1 data_integrity: underlying quote age | LIVE |
| `quoteFreshnessSeconds` | `:121` | 300 s | Gate 3 quote_quality: per-leg quote age; also `chainFeed.maxAgeSeconds` (`research-agent.ts:622`) | LIVE |
| `maxSpreadPct` | `:123` | 15% | Gate 3 quote_quality: bid/ask spread vs mid | LIVE |
| `minOptionVolume` | `:124` | 10 | Gate 3 quote_quality: per-leg volume floor | LIVE |
| `minOpenInterest` | `:125` | 50 | Gate 3 quote_quality: per-leg OI floor | LIVE |
| `minDte` | `:126` | 7 | Gate 2 contract_integrity: per-leg min DTE; also `pickExpiry` floor (`:555,577,733`) | LIVE |
| `nearExpiryMinDte` | `:127` | 30 | Chain selection: near-band lower bound (`researchProviders.ts:353-360`) | LIVE |
| `nearExpiryMaxDte` | `:128` | 45 | Chain selection: near-band upper bound | LIVE |
| `leapsExpiryMinDte` | `:129` | 180 | Chain selection: LEAPS-band lower bound | LIVE |
| `maxExpiriesPerBand` | `:130` | 4 | Chain selection: cap per band (validated 1–20) | LIVE |
| `calibratedNearMaxDte` | `:131` | 120 | Calibrated-demo chains: near-band upper bound | LIVE |
| `calibratedLeapsMaxDte` | `:132` | 400 | Calibrated-demo chains: LEAPS-band upper bound | LIVE |
| `assignmentRiskDte` | `:133` | 7 | Gate 6 risk_review: short leg within → assignment risk; also `hasNearTermShortLeg` (`researchPipeline.ts:1237-1239`) | STORED (no schema field; duplicate default `7` in `strategyComposition.ts:186`) |
| `ownershipStrategiesAllowed` | `:134` | false | Structure list: cash-secured put / covered call offered or not | LIVE |
| `pmccEnabled` | `:135` | true | Structure list: PMCC offered or not | LIVE |
| `riskFreeRate` | `:138` | 0.05 | Pricing / economics | LIVE |
| `dividendYield` | `:139` | 0 | Pricing / economics | STORED (no schema field) |
| `feePerContract` | `:140` | $0.65 | Scenario economics | LIVE |
| `slippagePerContract` | `:141` | $0.02 | Scenario economics | LIVE |
| `rulesVersion` | `:145` | `"1.0.0"` | Version stamp on every report (`researchPipeline.ts:1461`); bump required with any `rules` change | STORED (no schema field) |
| `stageModes` | defaults `{}` | `{}` | Per-stage exec-mode overrides | STORED in filter schema, but YES via the execution editor (#6343 §G) |

#### B. The 21 strategy rules — declared in `researchRules.ts:66-87`, NOT yet read by the pipeline

| Rule | Default | Pipeline literal today (fresh main) | Decision it controls |
|---|---|---|---|
| `pmccLongLegMinDte` | 180 | `PMCC_LONG_LEG_MIN_DTE = 180`, `researchPipeline.ts:457` (+ catalog `farMinDte: 180`, comment `:454-455` — three literals, one number) | PMCC long-leg eligibility |
| `structureTargetDteMin` / `structureTargetDteMax` | 30 / 45 | `pickExpiry(chain.expiries, config.minDte, 30, 45)`, `:555,577,733` (also duplicates config `nearExpiryMinDte/MaxDte` — three homes, one band) | Which expiry every vertical/PMCC-short is built on |
| `verticalWidthPct` | 0.05 | `const widthPct = 0.05`, `:580` | Strike width for condor/butterfly |
| `pmccMoneyness` | 0.9 | `s < spot * 0.9`, `:565,732` | Deep-ITM PMCC long-call strike |
| `butterflyBodyTolerancePct` | 0.02 | `Math.abs(s - spot) / spot < 0.02`, `:666` | ATM butterfly body window |
| `scoreWeightThesis` / `scoreWeightLiquidity` / `scoreWeightRewardRisk` | 0.4 / 0.35 / 0.25 | `score = 0.4*thesis + 0.35*liquidity + 0.25*rewardRisk`, `:792` | Candidate ranking |
| `nonLiveProvenancePenalty` | −1 | `if (chainProvenance !== "live") score -= 1`, `:793` | Whether a non-live chain can qualify |
| `eventRiskPenalty` | 0.15 | `if (eventRisk) score -= 0.15`, `:794` | Event-risk score subtraction |
| `thesisStrengthBase` | 0.4 | `let strength = 0.4`, `:398` | Thesis confidence floor |
| `thesisStrengthStrong` | 0.55 | `strength = 0.55` (flat trend), `:425` | Thesis confidence, range-bound |
| `thesisStrengthVeryStrong` | 0.6 | `strength = 0.6` (trend+mom aligned), `:419,422` | Thesis confidence, trending |
| `thesisStrengthPerConfirmation` | 0.1 | `strength = Math.min(1, strength + 0.1)` per aligned catalyst, `:433` | Confidence per catalyst confirmation |
| `thesisStrengthCap` | 1 | `Math.min(1, …)`, `:433` | Confidence cap |
| `trackRecordWeakBelow` / `trackRecordStrongAbove` | 0.4 / 0.6 | `rate < 0.4 ? -1 : rate > 0.6 ? 1 : 0`, `:1201` | History reordering of structures |
| `candidatePreScreenMultiplier` | 3 | `symbols.slice(0, config.maxCandidates * 3)`, `:876`; message `:1033` | How many symbols get a full chain fetch |
| `breakevenToleranceLower` / `breakevenToleranceUpper` | 0.98 / 1.02 | `quote.price < lo * 0.98 \|\| quote.price > hi * 1.02`, `:1587` | "Moved past breakeven" evaluation test |

All 21 are DECLARED (defaults + bounds `researchRules.ts:91-112`, weights
must sum to 1, DTE window must not invert). None is read by the pipeline.

#### C. Remaining literals with no home at all

| Literal | File:line | Value | What it decides |
|---|---|---|---|
| Chain/quote drift tolerance | `researchGates.ts:125` | `0.02` (2%) | Gate 1: chain underlying vs quote drift → `refresh_or_unverified` |
| Economics recomputation tolerance | `researchGates.ts:316` | `0.05` | Gate 5: recomputed vs claimed maxLoss/netDebit/netCredit must agree |
| Thesis minimum length | `researchGates.ts:261` | 20 chars | Gate 4: thesis shorter → `thesis_coherence` fail |
| Horizon clamp | `researchPipeline.ts:1332` | `Math.min(21, Math.max(7, Math.floor(dte / 2)))` → 7–21 days | Falsification horizon on the trade card |
| Fallback DTE | `researchPipeline.ts:1314` | `built.legs[0]?.dte ?? 30` | Trade-card horizon when the first leg has no DTE |
| Evaluation batch | `researchPipeline.ts:1683` | `limit = 5` (default param, `selectRunsDueForEvaluation`) | Runs evaluated per pass (min age from `evaluationLookbackHours`, 24 h) |
| Reorder bar | `researchPipeline.ts:924,1192` | `MIN_EVALUATED_FOR_ORDERING = 10` (named) vs bare `evaluated >= 10` (`:1192`) | Same bar twice; the gate and the feedback can drift (#6343 §I) |
| Event-risk rule (categorical, no number) | `researchPipeline.ts:1235-1236` + `researchGates.ts` gate 6 | **any** dated catalyst → `eventRisk` set | Score −0.15 (`:794`) AND `risk_review` fail (`escalate_or_reject`). Note: `getCatalysts` (`researchProviders.ts:520-546`) marks earnings/ex-div `direction: "neutral"`, and `draftThesis` only counts non-neutral catalysts as aligned — so an earnings date never strengthens a thesis, but always counts as event risk. |
| Thesis outlook formation | `researchPipeline.ts:398-441` | trend/momentum comparisons (`>= 0`, `<= 0`), regime `high_vol` → `volatile` | `outlook === "unknown"` → `thesis_rejected` (`:1117-1120`). No numeric threshold to externalize beyond the §B ladder, but the comparisons themselves are literals. |

Not rule parameters (checked, excluded with reason): `researchEconomics.ts`
contains only pricing math and scenario labels (IV crush −30%, spot ×3 caps)
— no symbol-rejecting threshold; the quote stub heuristic
(`quotePolicies.ts:72-108`, `577.51 / "GOOG INC"`) is a data-integrity
predicate, already noted in #6343 §I.

### 1.4 Proposed TEST values (so the gates pass for testing)

Two layers, because the two halves of the DTE band live in different places.

**Layer 1 — works TODAY, no code change (stored `ResearchConfig` override
via the existing settings save path; production defaults in
`RESEARCH_CONFIG_DEFAULTS` are never edited):**

| Key | Production (code default) | Test value | Why |
|---|---|---|---|
| `nearExpiryMinDte` | 30 | **7** | Alpaca returned 3 expirations for AAPL and none fell in 30–45; weekly expiries inside 30 DTE are the likely hole (exact DTEs need live data — see open questions). 7 keeps the `minDte: 7` floor coherent. |
| `nearExpiryMaxDte` | 45 | **90** | Widens the near band past the 45–180 dead zone. |
| `leapsExpiryMinDte` | 180 | **120** | Closes the 90–180 gap from the other side; PMCC test leg still needs ≥120. |
| `maxExpiriesPerBand` | 4 | **6** | A widened band must actually fetch more expiries, not just admit them. |

Validation still passes (`validateResearchConfig`): 120 > 90;
`calibratedNearMaxDte` 120 ≥ 90; `calibratedLeapsMaxDte` 400 ≥ 120.
**Restore:** save the production values back (30/45/180/4) through the same
settings path; the code defaults are untouched, so restore is a data write,
not a deploy. The test block is pasted verbatim in the draft issue body for
audit.

**Layer 2 — after #6037 slices (b)/(c) land (pipeline reads the resolved
rules block); stored `research.rules` override + `rulesVersion` bump
`1.0.0` → `1.1.0-test`:**

| Rule | Production | Test value |
|---|---|---|
| `structureTargetDteMin` / `structureTargetDteMax` | 30 / 45 | **7 / 90** (must match Layer 1, or structure-building and chain-selection disagree about the band) |
| `pmccLongLegMinDte` | 180 | **120** (must match Layer 1 LEAPS floor, or no fetched expiry can satisfy the PMCC long leg) |
| everything else | as declared | unchanged |

**Mechanism (both layers): stored-settings override only.** No env var, no
hardcoded production change, no second home. The save path already refuses a
rules change without a version bump, so a test run is always labelled
(`rulesVersion: 1.1.0-test`) and the production values stay commented and
restorable — they live in `RESEARCH_RULES_DEFAULTS` /
`RESEARCH_CONFIG_DEFAULTS` in code, which the test procedure never touches.
Until the rules-block UX editor exists (Issue A below), Layer 2 is applied
via the existing settings save path (the exact API route name was not
re-verified in this leg — see open questions).

**Honest limit:** Layer 1 alone does **not** make the quality gates pass
end-to-end. Chain selection will fetch, but structure-building still uses
the literal 30–45 window (`pickExpiry`, `:555,577,733` — falls back to the
earliest viable expiry when nothing is in-target, so structures still build)
and the literal PMCC 180 (`:457` — a fetched chain with no ≥180 DTE expiry
still cannot build a PMCC). The test-values procedure is only fully effective
once #6037 (b)/(c) lands. The draft issue states this dependency rather
than promising a one-line fix.

### 1.5 Recommended split (item 1)

**One new issue** (draft in `leg-a-issues.md`, Issue A), not two, because
the three parts are one seam and one RCA set:

1. **Rules-block UX editor** — add the `rules` block (and the five STORED
   fields: `assignmentRiskDte`, `dividendYield`, `maxChainsPerRun`,
   `oodaMaxIterations`, `rulesVersion`) to the OODA settings surface,
   reusing the `RESEARCH_CONFIG_SCHEMA` pattern (schema entry + existing
   filter-editor panel). This is the only part that is genuinely new UI.
2. **Test-values procedure** — Layer 1 + Layer 2 values above, applied via
   stored overrides, recorded in the issue, restorable without a deploy.
3. **Effective rules on the report** — snapshot the *resolved* rules block
   (`resolveResearchRules(config.rules)`) into the report alongside the
   stored partial, and print it in `renderConfigSnapshot`
   (`researchReportPdf.ts:294-314`, first-40-keys cap) and on the web
   (`ResearchRunsPanel.tsx:842`, which today shows only `rulesVersion` +
   duration). A report must name the values it ran under, not just the
   version.

**Why not fold the (b)/(c) wiring into this issue:** #6037 is #CAIO-quns's
issue (parent #5973), slice (a) is done, and (b)/(c) are its staged
slices with their own "same output at default values" pins. Duplicating that
scope here would be a second home for the same work. Issue A therefore takes
**`Dependencies: #6037 slices (b)/(c)`** and adds only the UX + procedure +
report layers on top. If (b)/(c) is unstaffed, the fallback recorded in the
issue is a narrowly-scoped wiring PR under Issue A reusing the same seam —
still `reuse`, never a parallel implementation.

## 2. Item (2) — RCA: quote_quality vs chain_failed

### 2.1 The two messages, traced to their writers

**Message 1 — "Rejected (14)": AAPL, gate `quote_quality`, reason
"alpaca returned 3 expiration(s) for AAPL, but none were in the configured
near-term (30-45 DTE) or LEAPS (≥180 DTE) bands."**

- Written by `runResearchPipeline` in `src/services/researchPipeline.ts:1152`:
  `rejected.push({ symbol, outlook: draft.outlook, structure: "-", gate:
  "quote_quality", reason: symbolEvaluation.reason })`.
- Rendered on the web by `ResearchRunsPanel.tsx:867` (`Rejected
  ({report.rejected.length})`, first 10 only) and in the PDF by
  `renderRejected`, `researchReportPdf.ts:173-189` (symbol — structure —
  gate, then reason).
- The reason string itself is produced one layer down, in
  `EtradeResearchDataProvider.getChain`,
  `src/services/researchProviders.ts:363`:
  `` `${source} returned ${expiries.length} expiration(s) for ${symbol}, but
  none were in the configured near-term (${rules.nearExpiryMinDte}–
  ${rules.nearExpiryMaxDte} DTE) or LEAPS (≥${rules.leapsExpiryMinDte} DTE)
  bands.` `` — set when `expiries.length > 0` but `picked.length === 0`
  (`:362`), i.e. Alpaca returned expiries, the band filter selected none.

**Message 2 — "Universe evaluation (100)": AAPL, outcome `chain_failed`,
"quote 347.82 (unknown, Alpaca Real-Time NBBO Feed) · chain failed (alpaca,
unavailable; 0 expiries / 0 contracts)", followed by the same 3-expirations
reason.**

- Written by the same function, ten lines earlier,
  `researchPipeline.ts:1140-1151`: on
  `chain.provenance === "unavailable" || chain.expiries.length === 0`,
  `symbolEvaluation.outcome = "chain_failed"`,
  `symbolEvaluation.reason = chain.failureReason`, and
  `symbolEvaluation.chain = { outcome: "failed", source, provenance,
  expiryCount: chain.expiries.length /* 0 */, legCount: 0, failureReason }`.
- Rendered only in the PDF, by `renderSymbolEvaluations`,
  `researchReportPdf.ts:200-227` — specifically `:212`, which prints
  `chain ${outcome} (${source}, ${provenance}; ${expiryCount} expiries /
  ${legCount} contracts)`, then `:224` prints `evaluation.reason` (the same
  3-expirations string).
- The web never renders `symbolEvaluations` at all (grep over `src/client/`
  finds no consumer) — so on the web the reader sees only Message 1, and in
  the PDF they see both, disagreeing.

### 2.2 Why the two disagree — three distinct defects, one RCA

**Defect 1 (the count contradiction — the headline bug): the provider-returned
expiry count is discarded.** `getChain` returns a `ChainSnapshot`
(`researchPipeline.ts:86-96`) whose only count-bearing field is `expiries:
ProviderChainExpiry[]` — the *selected and fetched* expiries. In the AAPL
case `picked` is empty, so the live path returns nothing fetchable and the
function falls through to the unavailable snapshot
(`researchProviders.ts:431-440`) with `expiries: []` and the failureReason
carrying the only record of the number 3. The pipeline then records
`expiryCount: 0` (`researchPipeline.ts:1147`). So:

- "3 expiration(s)" = expiries the provider **returned** (`expiries.length`
  at `researchProviders.ts:363`).
- "0 expiries / 0 contracts" = expiries **selected and fetched**
  (`chainExpiries.length`, `researchProviders.ts:371-405` → `[]`).

Both numbers are true about different things, but the report never says that,
and no field exists to hold the first number. The reader — correctly — reads
it as a contradiction. **This is a data-loss bug, not a display quirk:** the
`ChainSnapshot` type cannot represent "provider returned N, we selected 0".

**Defect 2 (the gate/outcome vocabulary split): the same event is filed under
two different taxonomies.** The per-symbol record says outcome
`chain_failed` (a *chain-fetch* outcome, one of `ResearchSymbolOutcome`,
`researchPipeline.ts:199-205`). The rejected list
says gate `quote_quality`. But **no quote-quality gate ever ran on AAPL**:
`gateQuoteQuality` (`researchGates.ts`) only evaluates built candidates with
legs; AAPL never got legs because the chain was never fetched. The pipeline
assigns the string `"quote_quality"` by hand at `:1152` as a label of
convenience for "chain unavailable". The same hand-labelling happens at
`:1070` (`data_integrity` for a missing quote) and `:1120`
(`thesis_coherence` for a missing outlook) — the rejected list's `gate`
field is a *pipeline-assigned approximation*, while `symbolEvaluations`
carries the *actual* outcome. Two vocabularies, one event, no mapping between
them.

**Defect 3 (the source-name split): the same broker is named twice.**
`chain failed (alpaca, unavailable; …)` uses `chain.source`, which is the
broker id `"alpaca"` (`researchProviders.ts:296-300`, `brokerSource =
this.venue.brokerId`). The quote line says `(unknown, Alpaca Real-Time NBBO
Feed)` — `quote.source` from the live quote path. Same broker, two strings;
the reader cannot tell they are the same source. (Minor, but it is the same
single-source-of-truth failure.)

### 2.3 Which one is authoritative

**Neither, as written — but the fix's authority is `symbolEvaluations`.**
It is the per-symbol evidence record: it carries the outcome, the reason, the
quote, and the chain block with counts (`researchPipeline.ts:1028-1036`
initialises one entry per universe symbol; `:1425` ships the whole array in
the report). The `rejected[]` list is a derived flat summary: it carries only
symbol/outlook/structure/gate/reason and is built by ad-hoc `push` calls at
`:1070,1120,1152,1163,1226,1287`. Today the two are written independently in
the same loop, so they can — and do — diverge. The fix (Issue B) makes
`rejected[]` a **derivation** of `symbolEvaluations` (built once, at report
assembly, from the one record), not a second write.

### 2.4 The fix (single source of truth)

1. **Add the missing counts to `ChainSnapshot`** (`researchPipeline.ts:86-96`):
   `expiriesReturned: number` (provider-returned count) and
   `expiriesSelected: number` (band-selected count), populated by `getChain`
   (`researchProviders.ts:294-440`) in all three return paths (live success,
   unavailable, calibrated). The AAPL line then reads "chain failed (alpaca,
   unavailable; 0 of 3 expiries fetched / 0 contracts)" — no contradiction.
2. **Derive `rejected[]` from `symbolEvaluations`** at report assembly
   (`researchPipeline.ts`, after the per-symbol loop): one record per
   non-qualified symbol, with one outcome/gate vocabulary. The chain-fetch
   failure gets its own gate/outcome name (propose `chain_selection`,
   distinct from the `quote_quality` gate that only ever runs on built
   candidates) — or, if the team prefers to keep `quote_quality`, record the
   producing stage on the entry so the label is traceable. Either way: one
   event, one name, written once.
3. **One canonical source label** for broker + feed on both the quote and
   chain lines (reuse the venue resolver's output — it already exists at
   `researchProviders.ts` construction; do not invent a new naming table).
4. **Render both sections from the same record** in the PDF
   (`researchReportPdf.ts:173` + `:200`) and surface the per-symbol
   evaluation on the web (today the web shows only the first 10 rejections,
   `ResearchRunsPanel.tsx:867-876`, and no `symbolEvaluations` — the
   inconsistency is invisible there only because half the evidence is
   missing). Web parity is a display follow-on, not part of the correctness
   fix; it is listed as out of scope in Issue B.

**Sequencing:** Issue B touches `researchProviders.ts`,
`researchPipeline.ts`, `researchReportPdf.ts` — none of Fix 2's files
(`researchJobConfig.ts`, `researchPipelineJobs.ts`,
`jobDefinitionCatalog.ts`). It can proceed independently of Fix 2; it
sequences after Fix 2 only if the implementer prefers a quiet tree, not
because of a shared seam.

## 3. Open questions / what could not be determined from the repo alone

(Live runtime data — needs the parent's browser; I did not guess any of these.)

1. **The 3 AAPL expiries' actual DTEs.** The repo proves the band filter
   rejected them (30–45 / ≥180) but cannot say what they were. Almost
   certainly weeklies inside 30 DTE and/or expiries in the 45–180 dead zone —
   but the exact DTEs (and whether Layer 1 test values 7–90 / ≥120 would
   admit them) need the live Alpaca `getOptionExpireDates` response or the
   run's stored evidence. If all 3 are, say, 7/14/21 DTE weeklies, Layer 1
   fixes AAPL; if one is 60 DTE, only the widened 90 cap does.
2. **The stored config on the live tenant.** Whether any `research.*`
   overrides are stored (in particular `nearExpiryMinDte/MaxDte`,
   `leapsExpiryMinDte`, `maxExpiriesPerBand`) — the run's effective bands
   are the stored values if present, else the code defaults. The report's
   config snapshot would show this; I have not seen the live report's
   snapshot section.
3. **Why 14 rejected with a chain budget of 12.** `maxChainsPerRun: 12`
   caps chain attempts, but the run reports 14 rejections — the mix of
   `thesis_rejected` / `quote_unavailable` / `chain_failed` per symbol needs
   the live report's per-symbol rows (PDF "Universe evaluation" section).
4. **The exact settings-API route** for applying a stored `research.rules`
   override (needed to write the Layer 2 procedure precisely). The save path
   is `ResearchConfigService.save`; the HTTP route name was not re-verified
   in this leg.
5. **Whether the `rules` editor already exists somewhere I did not look.**
   I verified `RESEARCH_CONFIG_SCHEMA` has no `rules` entry and grep found
   no `symbolEvaluations` consumer in `src/client/`; a settings surface
   outside `src/client/options/` (e.g. a generic settings panel rendering
   the schema) would still render only the 25 schema fields, so the
   conclusion stands for any schema-driven surface. A bespoke rules editor
   would have shown up in a grep for `research.rules` / `validateResearchRules`
   consumers — only `researchConfig.ts` consumes it. (Spot-check, not
   exhaustive: the grep covered `src/` for `chainRules` and `research.rules`
   consumers; `validateResearchRules` consumers were not exhaustively
   grepped.)

## 4. Files produced

- `~/workspace/ooda-followups/leg-a-report.md` (this file)
- `~/workspace/ooda-followups/leg-a-issues.md` (draft issue bodies A + B)
