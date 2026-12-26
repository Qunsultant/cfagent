<!--
Status: TARGET-STATE SPECIFICATION (owner, 2026-12-13; landed #7725,
2026-12-20). This document defines the complete catalog the platform must
have; the catalog conforms to this document through the roadmap in §10.
Entries marked ✓ exist today; entries marked ＋ are target additions the
catalog must gain. Counts state both. Companion technical homes:
docs/supra/suprares.md (definition ownership), docs/supra/suprareg.md
(registry machinery), decision record at
docs/plans/cio/discussions-and-decisions.md.
-->

# Investment Research and Strategy Selection Framework

**The framework by which the platform studies markets and reaches investment
recommendations: what it measures, how it classifies what it finds, how it
chooses strategies that fit, and where human judgment takes over.**

| | |
|---|---|
| Audience | Business leadership, investment governance, and the teams building on the platform |
| Owned by | SupraRes (investment definitions) · SupraReg (registry machinery) |
| Lane | CIO — research and recommendation only |
| Human authority | CEO — every recommendation stops at human approval |
| Programs | Investment Program #6593 · Options catalog #6606 |
| Verified | 2026-12-20 — 99 live definitions (73 options + 26 equity) + 2 tombstones; 99/99 active on the 2026-12-13 Docker load (default-active load is §10 slice 1) |
| Status | **Target-state specification** — the catalog conforms to this document (§10) |
| Definition links | Every definition links to its entry on the deployment (Appendix B) — links are deployment-relative |

---

## 1. Why this framework exists

Investment decisions fail in predictable ways: inconsistent definitions
("overbought" meaning three things to three people), strategies chosen
without a stated market view, risk taken without being named, and
recommendations nobody can reproduce. The research and selection framework exists to
make each of those failures structurally impossible:

- **One vocabulary.** Every measurement, setup, classification, and strategy
  is defined once, in one catalog, with one meaning platform-wide.
- **Every strategy declares its market view.** An options strategy is never
  just a structure; it carries the outlook it profits from, so selection is
  matching, not guessing.
- **Risk is classified before it is taken.** Every strategy's loss profile —
  bounded, covered, or unbounded — is a named field governance reads first.
- **Recommendations are reproducible.** Definitions are versioned data;
  the same inputs through the same definitions produce the same shortlist,
  and the record shows why.

The framework is **research infrastructure**. It studies, scores, ranks,
simulates, and recommends. It never places, routes, or approves a live
order, approves its own promotions, or changes risk gates. A human — the
CEO — decides what, if anything, is traded.

**The catalog is the framework's knowledge base.** Everything the framework
knows about markets lives as definitions in one catalog: 99 definitions
today across two asset classes (equity and options), structured so new
asset classes (futures first) extend the same shape without redesign.

| Asset class | Indicators | Patterns | Signals | Strategies | Total |
|---|---:|---:|---:|---:|---:|
| Equity — today ✓ | 9 | 3 | 12 | 2 | 26 |
| Equity — target | 13 | 9 | 16 | 9 | 47 |
| Options — today ✓ = target | — | — | — | 73 | 73 |
| Futures — target | 6 | 4 | 5 | 4 | 19 |
| Forex — target | 5 | 3 | 5 | 3 | 16 |
| **Total target** | **24** | **16** | **26** | **89** | **155** |

The equity catalog today is long-biased: all patterns and strategies are
bullish-side, and signals emit neutral and bearish-supporting
classifications but have no bearish definitions (no bearish-momentum or
breakdown emitter). The target state gives **every
layer full directional coverage**: bullish, bearish, neutral, and
directional knowledge for stocks exactly as for options, so a bearish
outlook is formed from evidence, not from the absence of bullish
evidence. §4 defines the target set; §10 sequences the conformance.

Two further files are *tombstones* — retired strategy names whose content
was merged into canonical survivors, kept so the retirement is explicit
and auditable (§9).

---

## 2. The research and selection pipeline

Research and selection run as one pipeline, the same for every asset class. Market
data enters through SupraTap, the one data door — batch stored copies by
default, micro-batch (a batch of one) or real-time when the run asks; a
consumer never fetches a source directly. Each stage adds judgment; the
final stage is a human decision.

```mermaid
flowchart LR
    DATA["Market data<br/>(SupraTap: batch / micro-batch / real-time)"]
    IND["1 · Indicators<br/>compute numbers"]
    SIG["2 · Signals<br/>classify states"]
    PAT["3 · Patterns &amp; equity strategies<br/>identify setups"]
    OUT["4 · Outlook<br/>directional class formed"]
    SEL["5 · Options selection<br/>match by directionalClass"]
    FILT["6 · Filters<br/>category · risk · legs · DTE"]
    SIM["7 · Simulation<br/>(SupraSim)"]
    REC["8 · Recommendation"]
    CEO{{"CEO approval<br/>human decision"}}
    DATA --> IND --> SIG --> PAT --> OUT --> SEL --> FILT --> SIM --> REC --> CEO
    PAT -. "paired strategies<br/>seed the shortlist" .-> SEL
    SIG -. "signal evidence" .-> OUT
```

1. **Compute.** Indicators turn price and volume history into numbers —
   momentum, trend, volatility, position.
2. **Classify.** Signals turn numbers into named states a business reader
   can reason about: bullish momentum, oversold bounce, fair value,
   range-bound.
3. **Identify.** Patterns recognize named setups (a trend breakout, a
   pullback reversal); equity strategies express rules over setups with
   position state (enter, hold, exit).
4. **Form the outlook.** Signal and pattern evidence combines into one
   directional outlook on the six-value scale (§5.1) — for example,
   OVERSOLD_BOUNCE + pullback pattern ⇒ *bullish (reversal)*.
5. **Select.** Options strategies whose directional class matches the
   outlook become candidates. Pattern pairings seed the shortlist directly
   from the setup (§4.4).
6. **Filter.** Structure category, risk type, leg structure, and time
   horizon narrow the candidates to those that fit the mandate.
7. **Simulate.** Candidates are evaluated in simulation before any capital
   is discussed.
8. **Recommend.** The shortlist, with its evidence, goes to the CEO.
   The pipeline ends there; trading is a human decision outside it.

Equity strategies run through stages 1–4 and 7–8 directly (a
setup becomes a simulated equity rule); options strategies enter at
stage 5, selected against the outlook the equity side formed. That is the
platform's core investment loop: **identify conditions in stocks, then
select the options strategies built for exactly those conditions.**

---

## 3. The four layers of knowledge

Every definition in the catalog belongs to exactly one of four layers.
The words are settled vocabulary — they mean the same thing everywhere:

| Layer | What it is | What it produces | Example |
|---|---|---|---|
| **Indicator** | Pure computation over market data. No opinion, no direction. | A number | RSI → 62.4 |
| **Signal** | A classification a research pass emits — numbers turned into named states | A classification label | BULLISH_MOMENTUM |
| **Pattern** | A named setup with entry/exit semantics — a recognizable situation | A setup label | trend_breakout |
| **Strategy** | A rule plus position state — it enters, holds, and exits | Entry/exit events | mean_reversion → enter_long |

```mermaid
flowchart TD
    subgraph EQUITY["Equity knowledge"]
        I["Indicators (9 ✓ → 13)<br/>compute"]
        S["Signals (12 ✓ → 16)<br/>classify"]
        P["Patterns (3 ✓ → 9)<br/>identify setups"]
        ES["Equity strategies (2 ✓ → 9)<br/>rules with position state"]
        I --> S
        I --> P
        P --> ES
        S --> ES
    end
    subgraph OPTIONS["Options knowledge"]
        OS["Options strategies (73)<br/>complete tradable rules"]
    end
    S -- "outlook evidence" --> OS
    P -- "pairedStrategies" --> OS
    ES -- "outlook evidence" --> OS
```

The layers compose in one direction: indicators feed signals and patterns;
signals and patterns feed strategies. Options definitions are all
strategies — each is a complete rule (legs, strike rules, expiry, risk)
that can be screened and simulated directly.

**One word, three meanings — kept apart.** "Overbought" names three
different things in this catalog, and the framework never conflates them:

1. **RangeZone overbought** — price near the top of its 52-week range.
2. **Screener OVERBOUGHT** — an RSI-gated composite classification.
3. **The `rsiMax: 30` guardrail** — a gate on the pullback pattern (an RSI
   *washout* condition, despite the parameter name).

Each label is namespaced by its family so the three can never collide in
selection logic.

---

## 4. Equity research: how stocks are read (26 definitions)

Equity research answers: *what is happening in this stock, and does it
match a setup we know how to act on?* Each definition declares its data
needs (fields, minimum history, timeframe, freshness) and fails closed —
insufficient data produces no research result, never an approximation.

### 4.1 Indicators — the measurements (9 today ✓ · 13 target)

| Indicator | Measures | Family | Directional role |
|---|---|---|---|
| ✓ `rsi` | Momentum strength (Relative Strength Index) | Momentum | Oscillator: >70 overbought, <35 oversold |
| ✓ `macd` | Momentum and trend direction | Momentum / trend | Line above signal = bullish; below = bearish |
| ✓ `sma` | Average price trend (Simple Moving Average) | Trend | Price above rising SMA = uptrend; below = downtrend |
| ✓ `vwap` | Volume-weighted average price — the fair-price anchor | Trend / anchor | Above = supported; below = weak |
| ✓ `atr` | Volatility (Average True Range) | Volatility | Sizes stops/ranges; directionless |
| ✓ `bollinger` | Volatility bands around the average price | Volatility | Outside bands = stretched; squeeze precedes expansion |
| ✓ `sma_distance` | How far price sits from its trend | Price position | Far below = stretched down; far above = stretched up |
| ✓ `high_52w_distance` | How far price sits from its 52-week high | Price position | Near zero = pressing highs |
| ✓ `volume_ratio` | Trading volume vs its average — conviction | Volume | >1 = above-average participation |
| ＋ `adx` | Trend strength (Average Directional Index) | Trend strength | >25 strong trend either way; <20 range-bound |
| ＋ `stochastic` | Momentum oscillator (%K/%D) | Momentum | Crossovers at extremes time reversals |
| ＋ `obv` | On-balance volume — cumulative volume flow | Volume | Divergence from price warns of distribution/accumulation |
| ＋ `ema` | Exponential moving average | Trend | Faster trend line for crossover rules |

Indicators are numbers, not opinions. Interpretation lives in the layers
above them, so the same measurement can serve many judgments without
duplication. Two target completions: the **family** above becomes a
first-class `category` field on every indicator (today it is prose), and
the four additions close the measurement gaps the target patterns and
strategies below require — trend *strength* (ADX) is the missing input
for neutral-vs-directional discrimination, and OBV is the missing input
for distribution detection.

### 4.2 Signals — the classifications (12 today ✓ · 16 target)

Signals group into families, each answering a different business
question. The target set adds the bearish and directional classifications
the framework needs to form every outlook from evidence:

| Family | Question it answers | Classifications |
|---|---|---|
| **RangeZone** | Where is price in its 52-week range? | ✓ neutral · overbought · oversold |
| **ValueZone** | Is the stock cheap or expensive? (valuation + range) | ✓ fair · overvalued · undervalued |
| **Screener** | What is the short-term momentum state? (RSI + day change) | ✓ BULLISH_MOMENTUM · OVERBOUGHT · OVERSOLD_BOUNCE · RANGE_BOUND · ＋ BEARISH_MOMENTUM · ＋ BREAKDOWN |
| **Factor grades** | How does it rank against peers? (percentile) | ✓ Momentum grade A+…F · Value grade A+…F |
| **Flow** ＋ | Is money accumulating or distributing? (OBV + volume) | ＋ ACCUMULATION · DISTRIBUTION |
| **Volatility state** ＋ | Is the range compressing or expanding? (ATR + Bollinger width) | ＋ COMPRESSION · EXPANSION |

The two ＋ families are each **one** definition emitting two
classifications (Flow emits ACCUMULATION or DISTRIBUTION; Volatility
state emits COMPRESSION or EXPANSION), so the signal target is
12 + 4 = 16 definitions: BEARISH_MOMENTUM, BREAKDOWN, Flow, and
Volatility state.

**Matrix A — which outlooks each signal supports.** This is the bridge
from stock evidence to options selection: a signal classification is
evidence *for* an outlook, and the outlook selects strategies (§5).
Target rows are marked ＋.

| Signal | very_bearish | bearish | neutral | directional | bullish | very_bullish |
|---|---|---|---|---|---|---|
| RangeZone — oversold | | | | | ● | |
| RangeZone — neutral | | | ● | | | |
| RangeZone — overbought | | ● | | | | |
| ValueZone — undervalued | | | | | ● | |
| ValueZone — fair | | | ● | | | |
| ValueZone — overvalued | | ● | | | | |
| Screener — BULLISH_MOMENTUM | | | | | ● | ◐ |
| Screener — OVERSOLD_BOUNCE | | | | | ● | |
| Screener — RANGE_BOUND | | | ● | | | |
| Screener — OVERBOUGHT | | ● | | | | |
| ＋ Screener — BEARISH_MOMENTUM | ◐ | ● | | | | |
| ＋ Screener — BREAKDOWN | ● | ● | | | | |
| Factor — momentum A/B | | | | | ● | ◐ |
| Factor — momentum D/F | | ● | | | | |
| Factor — value A/B | | | | | ● | |
| ＋ Flow — ACCUMULATION | | | | | ● | |
| ＋ Flow — DISTRIBUTION | | ● | | | | |
| ＋ Volatility — COMPRESSION | | | ● | ◐ | | |
| ＋ Volatility — EXPANSION | | | | ● | | |

● supports the outlook · ◐ supports at high intensity. In the target
state the mapping is declared in the definitions themselves (an
`outlook` output on every signal), not implicit in code — Matrix A is
then generated from the catalog, and the pin tests assert it.

### 4.3 Patterns — the setups (3 today ✓ · 9 target)

Patterns are classified on five axes: **direction** (the outlook a hit
supports), **setup type** (breakout / breakdown / reversal / range /
expansion), **indicator signature** (the measurements consumed),
**gate** (the confirmation that must also hold — patterns are the only
equity entries with gates), and **data window** (history required). In
the target state direction and setup type are fields, not prose.

| Pattern | Direction | Setup type | Fires when | Confirmation gate |
|---|---|---|---|---|
| ✓ `baseBreakout` | bullish | Breakout | 20-bar coiling base (range ≤ 4%); close above window high | Volume ≥ 1× window average |
| ✓ `trend_breakout` | bullish | Breakout | Price above rising 50-day SMA, volume above 20-day average, pressing 52-week high | Volume ≥ 1.2× average |
| ✓ `pullback_reversion` | bullish | Reversal | Pullback below falling short-term average, above long-term support, RSI washed out | RSI ≤ 30 |
| ＋ `base_breakdown` | bearish | Breakdown | Mirror of baseBreakout: coiling base fails, close below window low | Volume ≥ 1× window average |
| ＋ `trend_breakdown` | bearish | Breakdown | Price below falling 50-day SMA, volume above average, pressing 52-week low | Volume ≥ 1.2× average |
| ＋ `distribution_top` | bearish | Reversal | Advance stalls at highs on heavy volume with OBV divergence (distribution) | OBV divergence + volume ≥ 1.2× |
| ＋ `bear_flag` | bearish | Continuation | Sharp decline, then tight upward drift against the downtrend, breaks down | Volume expands on break |
| ＋ `range_base` | neutral | Range | Price contained in a defined range (ADX < 20, repeated support/resistance touches) | Range touches ≥ 3 each side |
| ＋ `volatility_expansion` | directional | Expansion | Bollinger squeeze + ATR compression release: range breaks either way | ATR ratio > threshold + volume ≥ 1.2× |

Target coverage: bullish 3 ✓ · bearish 4 ＋ · neutral 1 ＋ ·
directional 1 ＋. A bearish pattern hit forms a bearish outlook with the
same evidence quality a bullish hit forms today — the asymmetry that
currently makes bearish selection evidence-poor disappears.

### 4.4 Stock strategies — the rules with position state (2 today ✓ · 9 target)

A stock strategy is where identification becomes a complete, simulatable
rule: it consumes indicators, signals, and patterns, and emits
**entry/exit events** with position state (flat → long → flat; flat →
short → flat). Strategies are the equity layer that simulation evaluates
directly and the layer whose outlook evidence options selection reads.

**Strategy taxonomy.** Stock strategies classify into industry-standard
families — the family states *how* the rule makes money, the
directional class states *which market view* it needs:

| Family | Business idea | Directional classes served |
|---|---|---|
| Mean reversion | Buy/sell extremes expecting return to the average | bullish (dip), bearish (spike) |
| Trend / crossover | Follow the trend turn; hold while it persists | bullish, bearish |
| Breakout / breakdown | Enter on confirmed range resolution | bullish, bearish, directional |
| Momentum | Hold strength, exit weakness (relative or absolute) | bullish, bearish |
| Range trading | Fade range edges while the range holds | neutral |
| Volatility | Trade expansion/compression of the range itself | directional |
| Pairs / relative value | Long the strong, short the weak within a pair | neutral (market-relative) |

**Current strategies in full:**

| Strategy | Family | Class | Rule | Outputs | Parameters |
|---|---|---|---|---|---|
| ✓ `mean_reversion` | Mean reversion | bullish | Close >1.5% below prior bar (bar ≥ 14) → buy the dip; exit +3% above entry | `enter_long`, `exit_long` | dipPct 1.5 · exitPct 3 · minBar 14 |
| ✓ `sma_crossover` | Trend / crossover | bullish | Fast SMA (5) crosses above slow (20) → enter long; crosses below while holding → exit | `sma_cross_up`, `sma_cross_down` | fast 5 · slow 20 |

`mean_reversion` absorbed two retired labels (`rsi_reversal`,
`breakout`) — recorded in its `canonicalFor`, the same canonical-survivor
discipline as options (§9). Both strategies are long-only today: the
catalog can express "buy the dip" and "follow the uptrend," but not
their bearish mirrors, not range trading, and not volatility rules.
That is the gap the target set closes:

**Target strategy set — full directional coverage:**

| Strategy | Family | Class | Rule sketch | Outputs |
|---|---|---|---|---|
| ✓ `mean_reversion` | Mean reversion | bullish | Buy dip >1.5%; exit +3% | enter_long / exit_long |
| ＋ `spike_reversion_short` | Mean reversion | bearish | Short spike >1.5% above prior bar at resistance (RSI ≥ 70); cover −3% | enter_short / exit_short |
| ✓ `sma_crossover` | Trend / crossover | bullish | Fast crosses above slow → long; below → exit | sma_cross_up / sma_cross_down |
| ＋ `downtrend_short` | Trend / crossover | bearish | Fast crosses below slow with ADX > 25 → short; cross back → cover | enter_short / exit_short |
| ＋ `breakout_long` | Breakout | bullish | baseBreakout/trend_breakout hit + volume gate → long; trailing exit below breakout level | enter_long / exit_long |
| ＋ `breakdown_short` | Breakdown | bearish | base_breakdown/trend_breakdown hit + volume gate → short; cover on reclaim of breakdown level | enter_short / exit_short |
| ＋ `momentum_long_short` | Momentum | bullish + bearish | Long top-decile momentum factor grade (A), short bottom-decile (F); rebalance on grade change | enter_long / enter_short / exit |
| ＋ `range_trading` | Range trading | neutral | range_base hit: buy support touch, sell resistance touch; exit both on range break | enter_long / enter_short / exit |
| ＋ `volatility_breakout` | Volatility | directional | volatility_expansion hit: enter in the break direction; exit on ATR contraction | enter_long / enter_short / exit |

Target coverage: bullish 4 · bearish 4 · neutral 1 (+ pairs family
reserved for the relative-value slice) · directional 1, with
`momentum_long_short` and `volatility_breakout` spanning both
directions by construction. Every target strategy declares: family,
directionalClass, indicator signature, parameters with bounds, data
requirements, and — for options selection — the outlook evidence its
entries emit.

**Matrix B — pattern/strategy → paired options strategies.** The bridge
from stock identification to options selection, current and target:

| Equity setup | Outlook | Paired options strategies |
|---|---|---|
| ✓ `pullback_reversion` | bullish (reversal) | cash_secured_put · put_credit_spread · leaps_call |
| ✓ `trend_breakout` | bullish (continuation) | leaps_call · call_debit_spread |
| ✓ `baseBreakout` | bullish (continuation) | ＋ call_debit_spread · leaps_call (pairing to declare) |
| ＋ `base_breakdown` | bearish | put_debit_spread · leaps_put · call_credit_spread |
| ＋ `trend_breakdown` | bearish | leaps_put · put_debit_spread |
| ＋ `distribution_top` | bearish (reversal) | protective_put (hedge) · put_debit_spread · call_credit_spread |
| ＋ `bear_flag` | bearish (continuation) | put_debit_spread · put_backspread |
| ＋ `range_base` | neutral | iron_condor · iron_butterfly · short_strangle (defined-risk filtered) |
| ＋ `volatility_expansion` | directional | long_straddle · long_strangle · reverse_iron_condor |

The same bridge is readable from the options side as collections
(§5.5), so selection can start from either the setup or the strategy.
In the target state every pattern and every stock strategy declares its
pairings, and pairing coverage is pin-tested (no orphan setups).


---

## 5. Options strategy selection: the five axes (73 strategies)

An options strategy is selected against five classification axes
together. No single axis is sufficient: a strategy can be right on
direction and wrong on risk, right on risk and wrong on horizon.
Selection reads all five.

### 5.1 Directional class — the market view (primary axis)

Every options strategy carries exactly one **directional class**: the
outlook it profits from. This is the thesis classification — the axis
selection matches first. Today the class exists as this document's
derivation from each definition's `theses` (verified consistent for
73/73); §10 slice 3 installs it as the declared `directionalClass`
field, pinned to exactly one value per strategy.

```mermaid
flowchart LR
    VB["very_bearish<br/>6 strategies"] --- B["bearish<br/>10"] --- N["neutral<br/>27"] --- BU["bullish<br/>14"] --- VBU["very_bullish<br/>5"]
    N --- D["directional<br/>11<br/>(needs a large move,<br/>either way)"]
    style VB fill:#7f1d1d,color:#fff
    style B fill:#b91c1c,color:#fff
    style N fill:#475569,color:#fff
    style D fill:#7c3aed,color:#fff
    style BU fill:#15803d,color:#fff
    style VBU fill:#14532d,color:#fff
```

| Class | Business meaning | Profits when |
|---|---|---|
| `very_bearish` | Strong bet on a fall | Underlying falls substantially |
| `bearish` | Bet on a fall, or bearish-leaning income | Underlying falls or holds |
| `neutral` | Range-bound; no directional view | Underlying stays in a range |
| `directional` | Needs a large move, either way | Underlying moves big, up or down |
| `bullish` | Bet on a rise, or bullish-leaning income | Underlying rises or holds |
| `very_bullish` | Strong bet on a rise | Underlying rises substantially |

The class is one field with one value, defined once in the taxonomy, so
"show me the very_bullish strategies" is a single filter — never a join
across fields. The multi-valued `theses` set in today's files remains
for strategies that genuinely serve two views (a covered call serves
bullish *and* neutral); once slice 3 lands, selection matches the
primary class first and `theses` is the secondary set.

**Membership** (73 strategies; derivation: primary thesis + intensity,
with defined-risk directional debit structures and synthetics at *very*
intensity, credit spreads and covered structures at standard):

| Class | n | Strategies |
|---|---:|---|
| very_bullish | 5 | call_backspread, call_debit_spread, leaps_call, synthetic_long_stock, risk_reversal* |
| bullish | 14 | bear_call_ladder, big_lizard, call_diagonal, call_ladder, call_ratio_spread, cash_secured_put, covered_call, jade_lizard, poor_mans_covered_call, protective_collar, protective_put, put_credit_spread, seagull, strap |
| neutral | 27 | box_spread, broken_wing_butterfly, call_calendar, call_ratio_write, conversion, covered_short_straddle, covered_strangle, double_calendar, double_diagonal, iron_butterfly, iron_condor, iron_condor_unbalanced, jelly_roll, long_call_butterfly, long_call_condor, long_put_butterfly, long_put_condor, put_calendar, put_ratio_write, reverse_conversion, short_box_spread, short_guts, short_straddle, short_strangle, skip_strike_butterfly, unbalanced_butterfly, unbalanced_condor |
| directional | 11 | inverse_call_broken_wing, inverse_put_broken_wing, long_guts, long_straddle, long_strangle, reverse_iron_butterfly, reverse_iron_condor, short_call_butterfly, short_call_condor, short_put_butterfly, short_put_condor |
| bearish | 10 | bull_put_ladder, call_credit_spread, covered_put, poor_mans_covered_put, put_diagonal, put_ladder, put_ratio_spread, reverse_jade_lizard, short_call, strip |
| very_bearish | 6 | leaps_put, long_put, protective_call, put_backspread, put_debit_spread, synthetic_short_stock |

\* `risk_reversal` is two-sided by construction (long call + short put, or
the mirror); its class follows the direction traded, recorded in the
owner sign-off table.

### 5.2 Structure category — how it is built

| Category | n | Construction idea |
|---|---:|---|
| butterfly | 11 | Three-strike structures profiting from a target zone (or its inverse) |
| condor | 8 | Four-strike range structures, wider profit zone than butterflies |
| vertical | 4 | Two-leg spreads — the basic directional building block |
| ratio | 8 | Uneven leg ratios and ladders — direction with leverage or income tilt |
| time | 8 | Calendar/diagonal spreads — profit from time decay differences |
| volatility | 8 | Straddles/strangles — direct bets on move size |
| stock | 9 | Strategies combined with holding the shares (covered, protective) |
| single | 5 | One-leg positions (long/short calls and puts, cash-secured put, LEAPS) |
| multi | 4 | Named multi-leg income structures (lizards, seagull) |
| synthetic | 3 | Option combinations replicating stock positions |
| arbitrage | 5 | Directionless pricing structures (boxes, conversions) |

**Matrix C — directional class × structure category** (all 73 strategies).
Reading across a row shows how one construction family serves different
views; reading down a column shows the constructions available for one
view. Empty cells are real information: butterflies and condors never
express a strong directional view; synthetics never express a neutral one.

| Category | very_bearish | bearish | neutral | directional | bullish | very_bullish | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| butterfly | · | · | 6 | 5 | · | · | 11 |
| condor | · | · | 5 | 3 | · | · | 8 |
| vertical | 1 | 1 | · | · | 1 | 1 | 4 |
| ratio | 1 | 3 | · | · | 3 | 1 | 8 |
| time | · | 2 | 4 | · | 2 | · | 8 |
| volatility | · | 1 | 3 | 3 | 1 | · | 8 |
| stock | 1 | 1 | 4 | · | 3 | · | 9 |
| single | 2 | 1 | · | · | 1 | 1 | 5 |
| multi | · | 1 | · | · | 3 | · | 4 |
| synthetic | 1 | · | · | · | · | 2 | 3 |
| arbitrage | · | · | 5 | · | · | · | 5 |
| **Total** | **6** | **10** | **27** | **11** | **14** | **5** | **73** |

### 5.3 Risk type — what can be lost

Risk type is the axis governance reads first. It is derived from the leg
structure, never asserted by hand:

| Risk type | n | Meaning |
|---|---:|---|
| **Defined** | 51 | Maximum loss bounded by construction |
| **Covered** | 7 | Short legs covered by shares held |
| **Undefined** | 15 | Loss theoretically unbounded (naked shorts, ratio writes, synthetics) |

`cash_secured_put` is the documented exception that proves the rule: a
short put is ordinarily undefined-risk, but cash collateral held for
assignment bounds the loss — so it classifies Defined, with the
collateral requirement carried as a parameter.

Risk and direction interact, and selection reads them together:
undefined-risk strategies concentrate in the directional classes
(bullish 5, bearish 4, very_bullish 2, very_bearish 1, neutral 3) and are absent
from `directional` — large-move strategies in this catalog are all
defined-risk, so a volatility view never silently carries unbounded
loss.

### 5.4 Leg structure and time horizon

| Axis | Distribution |
|---|---|
| Legs | 1-leg: 5 · 2-leg: 31 · 3-leg: 22 · 4-leg: 15 |
| Uses stock | 11 strategies involve holding the shares |
| Multi-expiry | 9 strategies span two expiries (calendars, diagonals) |

Every strategy also declares two horizon parameters: the maximum
days-to-expiry it accepts (`requiredMaxDte`) and the historical data
window its analysis needs (`dataHorizonDte`). LEAPS require 365 DTE
(PMCC 180) with a 550-day data horizon; time spreads carry a 365-day
data horizon. A strategy whose horizon exceeds the available chain or data is
excluded before ranking — never silently approximated.

### 5.5 Collections — setup groupings

Four collections group strategies by setup relationship:
`defined_risk_spread` (the 4 verticals), `pullback_reversion`
(cash_secured_put, leaps_call, put_credit_spread), `trend_breakout`
(call_debit_spread, leaps_call), and `pmcc` (poor_mans_covered_call).
The pattern-named collections mirror Matrix B — one bridge, readable
from both sides.

---

## 6. Asset classes: one framework, every market

The framework is asset-class-first: each class gets the same four-layer
treatment and the same six-value directional scale, so research logic,
selection, and governance generalize instead of being rebuilt per class.
Adding an asset class means adding definitions and their classification
vocabulary under `assets/<class>/` — the pipeline (§2), lifecycle (§8),
API, and governance do not change.

| | Equity (live → target) | Options (live) | Futures (target) | Forex (target) |
|---|---|---|---|---|
| Layers | Indicators, signals, patterns, strategies | Strategies (complete rules) | Indicators, signals, patterns, strategies | Indicators, signals, patterns, strategies |
| Definitions | 26 ✓ → 47 | 73 ✓ | 19 ＋ | 16 ＋ |
| Classification axes | Family · signal family · setup type · directional class | Directional class · category · risk type · legs · DTE | Directional class · contract structure · term structure · risk type | Directional class · pair type · carry · session |
| Research output | Outlook evidence + equity rules | Shortlist matched to outlook | Outlook evidence + futures rules | Outlook evidence + forex rules |
| Role in the loop | Forms the outlook | Expresses the outlook with defined structures | Forms *and* expresses (tradable directly) | Forms *and* expresses |
| Consumers | Screener, goal screens, OODA | Screener, StrategyPicker (target, #7547), simulation | Same consumers, new definitions | Same consumers, new definitions |

### 6.1 Futures (target — 19 definitions)

Futures are researched like equity, with contract mechanics added. Indicators
carry over (trend, momentum, volatility, volume families) plus
futures-specific measurements: **term-structure slope** (contango /
backwardation), **open-interest change**, and **roll yield**. Signals
add **term-structure state** (contango / backwardation / flat) and
**positioning extremes**; patterns add **roll-window setups** and
**expiry-driven range** behavior; strategies classify by the same
families as equity (§4.4) plus **spread strategies** (calendar spreads
across expiries, inter-market spreads) whose directional class is
neutral by construction. Every futures definition declares its
contract/roll parameters (front-month rule, roll window) as typed
parameters, exactly as options declare DTE. Structure is ready:
`assets/futures/` opens when the first futures definitions land.

### 6.2 Forex (target — 16 definitions)

Forex research reads currency pairs with the same layers. Indicators: trend
and momentum families carry over, plus **carry differential** (interest
rate gap between the pair's currencies) and **session volatility**
(London / New York / Asia ranges). Signals add **carry regime**
(positive / negative carry) and **session breakout state**. Patterns:
range, breakout/breakdown, and reversal setups as in equity, with
session-aware gates. Strategies: trend, breakout, range-trading, and
**carry** families — carry strategies classify neutral-to-directional
by the rate regime they harvest. Pair type (major / cross / exotic) is a
classification axis with liquidity gates, mirroring options' risk-type
discipline. Structure ready: `assets/forex/`.

### 6.3 Crypto (ready, not scheduled)

The same rails admit crypto when the business calls for it: 24/7
sessions (no close-based bars without a session convention), funding-rate
signals for perpetuals, and volatility families at wider bounds. No
definitions are scheduled; the asset-class structure reserves the home
(`assets/crypto/`) so admission is a definitions slice, not a redesign.

The directional scale is uniform across all classes — very_bearish
through very_bullish plus directional and neutral mean the same thing
for a stock, a future, and a currency pair — so cross-asset selection
("bearish outlook: show me bearish strategies in every class") is one
filter over one vocabulary.

---

## 7. A worked example

**Situation.** A liquid large-cap stock has pulled back sharply over five
sessions inside an intact uptrend. Volume is ordinary; no earnings event
is near.

1. **Compute.** RSI falls to 27 (washed out). Price sits 4% below its
   20-day average but above the 200-day trend. Volume ratio 0.9.
2. **Classify.** Screener emits **OVERSOLD_BOUNCE**; RangeZone reads
   **oversold**; ValueZone reads **fair**; momentum factor grade C.
3. **Identify.** `pullback_reversion` fires: pullback + RSI ≤ 30 gate
   satisfied + uptrend intact. The equity rule `mean_reversion` arms an
   entry.
4. **Outlook.** OVERSOLD_BOUNCE + pullback pattern ⇒ **bullish
   (reversal)** — Matrix A, bullish column.
5. **Select.** Options candidates = bullish + very_bullish classes,
   seeded by Matrix B pairings: cash_secured_put, put_credit_spread,
   leaps_call. The wider bullish set adds covered_call, call_diagonal,
   protective_put, and others.
6. **Filter.** Mandate: defined risk only, ≤ 60 DTE. cash_secured_put
   (Defined via collateral), put_credit_spread (Defined), leaps_call
   (excluded — horizon > 60 DTE) ⇒ two finalists.
7. **Simulate.** Both are simulated against the pullback scenario;
   put_credit_spread shows the better risk-adjusted profile for a
   reversal expected to be gradual.
8. **Recommend.** The recommendation package shows the evidence chain —
   indicator values, signal labels, pattern hit, outlook, shortlist,
   filter reasons, simulation — and stops at the CEO's decision.

Every step is reproducible: same data, same definitions, same shortlist.

---

## 8. Lifecycle: what is live, and the undo

Each definition carries one lifecycle status, managed by the registry:

```mermaid
stateDiagram-v2
    [*] --> draft: created
    draft --> active: load / release
    active --> disabled: switched off (undo)
    disabled --> active: switched back on
    active --> deprecated: superseded
    draft --> deprecated: superseded
    deprecated --> retired: terminal
    retired --> [*]
```

**Entries are active by default (target policy, §10 slice 1).**
Definitions are version-controlled and reviewed before they reach the
catalog, so a draft gate would add friction without adding safety. In
the target state, loading activates and changing a definition lands a
new version, active, with history preserved. Today files carry
`status: draft` and activation is explicit per kind (the 2026-12-13
Docker load reached 99/99 active through that activation); slice 1
makes activation the load default.

**`disabled` is the undo.** Switching an entry off removes it from
consumer views immediately while keeping it visible for management, and
it can be switched back on. Activation is selective by group — asset
class, layer, directional class, category, risk type — so governance can
disable, for example, every undefined-risk strategy in one action.
Consumers read active entries only; an empty active set is a named
error, never a silent empty result.

---

## 9. Definition standards (the quality bar)

Definitions are clean data, enforced by automated pins rather than
convention:

- **Files first.** Each definition is a JSON file; D1 stores versions
  and lifecycle. Relationships are data, not code.
- **No decision prose in data.** Decisions live in the decision record,
  referenced once. A definition never carries an essay.
- **No stale pointers, no empty fields, no duplicated vocabularies.**
  Provenance is version history; shared vocabularies live once, in the
  taxonomy.
- **Canonical ids, no alias maps.** When two representations of one
  strategy merge, one id survives (`cash_secured_put`, not `short_put`;
  `leaps_call`, not `long_call`) and content merges losslessly into it.
- **Typed parameters.** Every parameter declares type, bounds, and
  default. Selection constraints are parameters, not hidden gates.
- **Census pins.** Automated tests enumerate the live set (99 + 2
  tombstones) and assert id uniqueness and parity today. The target
  pins (§10 slices 3–4) additionally assert every options strategy
  carries exactly one directional class and fail the build if a
  definition regains prose, pointers, or empty containers; until those
  slices land, the clean-data bar above is enforced by review, not yet
  by pin.

### Design patterns: how the catalog is engineered

The catalog applies the classic design patterns where they serve the
data-first design, and deliberately declines them where a class
hierarchy would fight it. Strategies are **data, not Strategy-pattern
classes**: there are no per-strategy classes. The Strategy pattern's
intent — a family of interchangeable algorithms selected at runtime —
is achieved by declarative definitions interpreted by one engine, so
adding a strategy is adding a definition file, never code. The
runtime selection point (the pattern's Context) is the screener doors
today and the one strategy-picker control (#7547, target) as consumers
land.

| Family | Pattern | Where it lives in the catalog |
|---|---|---|
| Creational | Factory | Composition-root factories (`createD1CatalogPorts`, `createScreenerDoors`) wire ports to adapters |
| Creational | Registry | SupraReg: one registry of definitions, seeded from files, versioned in D1 |
| Creational | Builder (target) | The plan compiler assembles plans from catalog pieces (compiler decides, model proposes) — target design, moves to SupraRes under #7640 |
| Structural | Adapter | `D1CatalogStore implements CatalogStore` — storage adapted behind a port (ADR 0043) |
| Structural | Facade | One barrel per capability (`@supra/reg`, `@supra/res`); barrel-only imports |
| Structural | Composite | Definitions compose: patterns from indicators, strategies from pattern + position state + legs |
| Structural | Decorator (intent) | Definition `gates` wrap selection eligibility without changing the definition |
| Behavioral | Interpreter | One evaluation engine interprets definition data (parameters, data requirements, output contract) |
| Behavioral | Strategy (intent, data-driven) | Strategies interchangeable at selection time via the picker; selection by directional class, structure, risk |
| Behavioral | State | A strategy runs its pattern rule against position state in simulation |
| Behavioral | Chain / pipeline | Selection flows catalog → picker → gates → human review; OODA stages run as a SupraFlo pipeline |

**Data-access pattern (owner decision 2026-12-22).** SupraTap is the one
data door: providers only in `supratap/adapters/providers/` (Yahoo, Nasdaq,
iShares, Wikipedia), brokers only in `supratap/adapters/brokers/` (Alpaca,
E*TRADE, Tastytrade, IBKR, Public), no broker under providers and no
provider under brokers, and no provider/broker adapters in SupraRes or
SupraExe. Research consumes SupraTap in batch, micro-batch (a batch of
one), and real-time modes, mostly batch; execution consumes SupraTap
real-time. The consumer chooses the mode, never the adapter. Homes, modes,
and flow are defined in
[`../design/supratap-design.md`](../../solution/supratap-solution.md); ownership
is recorded in
[`../enterprise/capability-flow.md`](../../enterprise/capability-flow.md).

Deliberately not used: per-strategy classes, Abstract Factory and
Prototype hierarchies, and alias maps. A class per strategy would
make every new strategy a code change and let definitions drift into
code — the opposite of clean data. Conformance is pinned by tests,
not by class structure: the census pins above fail the build when a
definition breaks the standards they assert, whatever shape the code
takes; the remaining standards join the pins through §10 slices 3–4.

---

## 10. Conformance roadmap: bringing the catalog to this document

This document is the specification; the catalog conforms through slices
under the one consolidated catalog issue (#6606) — no separate issues.
Each slice lands definitions + taxonomy + pins + this document's census
update in one PR, and is independently verifiable:

| Slice | Conformance delivered | Verified by |
|---|---|---|
| 1 · Default-active lifecycle | Load activates all kinds; bulk status endpoint; Apply respects `disabled` | API status census: 99/99 active; group-toggle test |
| 2 · Selective activation UI | StrategyPicker group toggles by directionalClass/category/risk; per-entry deep link (`&entry=<id>`) on the catalog panel (Appendix B) | UI test: disable a group, consumer view excludes it; deep link lands on the entry |
| 3 · Directional classification | `directionalClass` on all 73 options + taxonomy carry-through (§5.1) | Pin: exactly one class per entry, taxonomy set == definition set |
| 4 · Definition cleanup | Clean-data census applied (no prose, no stale pointers, no empty containers) | Clean-data pin green |
| 5 · Equity directional completion | §4 target set: 4 indicators, 4 signals, 6 patterns, 7 strategies; category/direction/setup-type fields; `outlook` outputs; Matrix A/B generated from definitions | Coverage pin: every equity layer has bullish/bearish/neutral/directional entries; pairing pin: no orphan setups |
| 6 · Scalar/OpenAPI registration | **Landed** — catalog operations are in the served spec under tag `Catalog (SupraReg)`, pin-asserted; remaining: runtime verification that Scalar executes GET entries (200) | Pin: spec path set == route set (green); Scalar runtime check |
| 7 · Futures first definitions | §6.1 set (19) under `assets/futures/` | Census pin extended; pipeline researches a futures symbol end-to-end |
| 8 · Forex first definitions | §6.2 set (16) under `assets/forex/` | Same, for a currency pair |

Slices 1–4 and 6 are the consolidated issue's existing scope; slice 5 is
this document's equity completion; slices 7–8 open the new asset
classes. Vocabulary unity with OODA (#6363) rides slice 3/5. When slice
5 lands, Matrix A and Matrix B in this document are generated from the
definitions — the document and the catalog cannot disagree without CI
failing.

---

## 11. Governance

| Concern | Owner |
|---|---|
| Definition content, taxonomy, classification | SupraRes (CIO lane) |
| Registry machinery, lifecycle, API, seeding | SupraReg |
| Investment decisions | CEO — human investment authority |
| Mechanism build and maintenance | CIO-prot, recommend-only |

**Decisions** behind this document (layer vocabulary, canonical
survivors, directional scale, default-active policy) are recorded in
`docs/plans/cio/discussions-and-decisions.md` and linked, not restated.
Platform-wide decisions live in ADRs and `docs/supra/`.

**Keeping this document true.** The document is pinned like the data:
automated census tests assert the catalog's counts and memberships
against the definition files today, and the target pins (§10) extend
that assertion to this document's matrices and Appendix B completeness.
A change to definitions or taxonomy updates this document in the same
change; once the target pins land, drift fails the build, not review.

**Document maintenance.** This document is the living specification of
the research and selection framework. It is updated as the catalog
conforms: each roadmap slice (§10) updates its section and matrices in
the same PR that lands the definitions, and the census pins enforce
definition completeness today and link completeness as the target pins
land — every live definition carries its Appendix B row, and every
count in this document matches the catalog (re-verified 2026-12-20).
The document is a beginning, not a monument: as research practice
evolves (new asset classes, new classification axes, selection
evidence), the document is revised first and the catalog conforms to
it, never the reverse.

**Boundaries.** This framework supports research, scoring, ranking,
backtesting, and paper-trade validation. It never places, routes, or
approves a live order, approves its own promotions, or changes risk
gates. Those remain human decisions.

---

## Appendix A — API surface (for builders)

Served by SupraReg's v2 routes (Hono + Zod + OpenAPI), session-gated,
fail-closed with named errors. Interactive reference: Scalar at
`/api/v2/docs`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/catalog/entries` (`?kind=equity\|options`) | List entries |
| POST | `/api/catalog/entries` | Create entry |
| GET | `/api/catalog/entries/{id}` | Get one entry |
| PUT | `/api/catalog/entries/{id}` | New version |
| POST | `/api/catalog/entries/{id}/status` | Flip lifecycle status |
| GET | `/api/catalog/definitions` | Bundled definitions + sync state |
| POST | `/api/catalog/definitions/load` | Load definitions (explicit activation per kind today; default-active is §10 slice 1) |
| GET | `/api/trading/options/catalog` | Active options view (consumer surface) |
| GET | `/trading/options/catalog` | Bare alias of the active options view |

The bulk status endpoint (`POST /api/catalog/entries/status`) is §10
slice 1 target work and is not yet served.

Consumers: web client (typed platform client) and options surfaces are
live; the options screener is the first data consumer (#7548); OODA,
through the one StrategyPicker control (#7547), is the first control
consumer; MCP tools expose the same lifecycle. Definitions install
through the platform's one seeding engine as a validated, versioned,
census-proved bundle; seed-jobs-only installation (no manual panel
load) is the target state once the seeding engine build lands.

---

## Appendix B — Definition links (deployment)

Every definition in the catalog links to **itself on the deployment** —
never to a source repository. Links are deployment-relative by design:
`/api/catalog/entries/<id>` resolves on whatever origin serves the
platform (the Docker deployment today, any future deployment unchanged),
so this document travels with the deployment and needs no connection to
GitHub or any other external system.

Two links per definition:

- **API** — `/api/catalog/entries/<id>`: the definition itself — its
  parameters, gates, classification, data requirements, and lifecycle
  status, served live by the deployment.
- **Panel** — [`/?tab=equity-hub&view=patterns`](/?tab=equity-hub&view=patterns):
  the human view of the catalog in the application. The panel does not
  yet support a per-entry deep link (it reads no entry URL parameter;
  the `appliedPattern` parameter is a screener-apply handoff, not a
  catalog view) — adding an entry parameter (e.g. `&entry=<id>`) is
  part of the selective-activation UI slice (§10, slice 2), after which
  Panel links land on the entry itself.

Links were generated from the live definition set and re-verified
2026-12-20 (99/99 ids match the definition files); the census pins
(§9) keep the definition set complete, and the target pins extend
that assertion to this appendix — a new definition without a link row
fails the build once they land.

#### Equity indicators

| Definition | Name | Definition (deployment) |
|---|---|---|
| `atr` | Average True Range (ATR) | [API](/api/catalog/entries/atr) · [Panel](/?tab=equity-hub&view=patterns) |
| `bollinger` | Bollinger Bands | [API](/api/catalog/entries/bollinger) · [Panel](/?tab=equity-hub&view=patterns) |
| `high_52w_distance` | Distance from 52-Week High | [API](/api/catalog/entries/high_52w_distance) · [Panel](/?tab=equity-hub&view=patterns) |
| `macd` | MACD | [API](/api/catalog/entries/macd) · [Panel](/?tab=equity-hub&view=patterns) |
| `rsi` | Relative Strength Index (RSI) | [API](/api/catalog/entries/rsi) · [Panel](/?tab=equity-hub&view=patterns) |
| `sma` | Simple Moving Average (SMA) | [API](/api/catalog/entries/sma) · [Panel](/?tab=equity-hub&view=patterns) |
| `sma_distance` | Distance from SMA | [API](/api/catalog/entries/sma_distance) · [Panel](/?tab=equity-hub&view=patterns) |
| `volume_ratio` | Volume Ratio | [API](/api/catalog/entries/volume_ratio) · [Panel](/?tab=equity-hub&view=patterns) |
| `vwap` | VWAP (anchored at 52-week low) | [API](/api/catalog/entries/vwap) · [Panel](/?tab=equity-hub&view=patterns) |

#### Equity patterns

| Definition | Name | Definition (deployment) |
|---|---|---|
| `baseBreakout` | Base Breakout | [API](/api/catalog/entries/baseBreakout) · [Panel](/?tab=equity-hub&view=patterns) |
| `pullback_reversion` | Stock Pullback / Mean Reversion | [API](/api/catalog/entries/pullback_reversion) · [Panel](/?tab=equity-hub&view=patterns) |
| `trend_breakout` | Stock Trend / Breakout | [API](/api/catalog/entries/trend_breakout) · [Panel](/?tab=equity-hub&view=patterns) |

#### Equity signals

| Definition | Name | Definition (deployment) |
|---|---|---|
| `factor_grade_momentum` | Factor Grade: Momentum | [API](/api/catalog/entries/factor_grade_momentum) · [Panel](/?tab=equity-hub&view=patterns) |
| `factor_grade_value` | Factor Grade: Value | [API](/api/catalog/entries/factor_grade_value) · [Panel](/?tab=equity-hub&view=patterns) |
| `rangezone_neutral` | RangeZone: Neutral | [API](/api/catalog/entries/rangezone_neutral) · [Panel](/?tab=equity-hub&view=patterns) |
| `rangezone_overbought` | RangeZone: Overbought | [API](/api/catalog/entries/rangezone_overbought) · [Panel](/?tab=equity-hub&view=patterns) |
| `rangezone_oversold` | RangeZone: Oversold | [API](/api/catalog/entries/rangezone_oversold) · [Panel](/?tab=equity-hub&view=patterns) |
| `screener_bullish_momentum` | Screener: Bullish Momentum | [API](/api/catalog/entries/screener_bullish_momentum) · [Panel](/?tab=equity-hub&view=patterns) |
| `screener_overbought` | Screener: Overbought | [API](/api/catalog/entries/screener_overbought) · [Panel](/?tab=equity-hub&view=patterns) |
| `screener_oversold_bounce` | Screener: Oversold Bounce | [API](/api/catalog/entries/screener_oversold_bounce) · [Panel](/?tab=equity-hub&view=patterns) |
| `screener_range_bound` | Screener: Range Bound | [API](/api/catalog/entries/screener_range_bound) · [Panel](/?tab=equity-hub&view=patterns) |
| `valuezone_fair` | ValueZone: Fair | [API](/api/catalog/entries/valuezone_fair) · [Panel](/?tab=equity-hub&view=patterns) |
| `valuezone_overvalued` | ValueZone: Overvalued | [API](/api/catalog/entries/valuezone_overvalued) · [Panel](/?tab=equity-hub&view=patterns) |
| `valuezone_undervalued` | ValueZone: Undervalued | [API](/api/catalog/entries/valuezone_undervalued) · [Panel](/?tab=equity-hub&view=patterns) |

#### Equity strategies

| Definition | Name | Definition (deployment) |
|---|---|---|
| `mean_reversion` | Mean Reversion (dip) | [API](/api/catalog/entries/mean_reversion) · [Panel](/?tab=equity-hub&view=patterns) |
| `sma_crossover` | SMA Crossover | [API](/api/catalog/entries/sma_crossover) · [Panel](/?tab=equity-hub&view=patterns) |

#### Options strategies (73)

| Strategy | Directional class | Category | Risk type | Definition (deployment) |
|---|---|---|---|---|
| `bear_call_ladder` | bullish | ratio | Defined | [API](/api/catalog/entries/bear_call_ladder) · [Panel](/?tab=equity-hub&view=patterns) |
| `big_lizard` | bullish | multi | Undefined | [API](/api/catalog/entries/big_lizard) · [Panel](/?tab=equity-hub&view=patterns) |
| `box_spread` | neutral | arbitrage | Defined | [API](/api/catalog/entries/box_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `broken_wing_butterfly` | neutral | butterfly | Defined | [API](/api/catalog/entries/broken_wing_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `bull_put_ladder` | bearish | ratio | Defined | [API](/api/catalog/entries/bull_put_ladder) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_backspread` | very_bullish | ratio | Defined | [API](/api/catalog/entries/call_backspread) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_calendar` | neutral | time | Defined | [API](/api/catalog/entries/call_calendar) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_credit_spread` | bearish | vertical | Defined | [API](/api/catalog/entries/call_credit_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_debit_spread` | very_bullish | vertical | Defined | [API](/api/catalog/entries/call_debit_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_diagonal` | bullish | time | Defined | [API](/api/catalog/entries/call_diagonal) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_ladder` | bullish | ratio | Undefined | [API](/api/catalog/entries/call_ladder) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_ratio_spread` | bullish | ratio | Undefined | [API](/api/catalog/entries/call_ratio_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `call_ratio_write` | neutral | stock | Covered | [API](/api/catalog/entries/call_ratio_write) · [Panel](/?tab=equity-hub&view=patterns) |
| `cash_secured_put` | bullish | single | Defined | [API](/api/catalog/entries/cash_secured_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `conversion` | neutral | arbitrage | Defined | [API](/api/catalog/entries/conversion) · [Panel](/?tab=equity-hub&view=patterns) |
| `covered_call` | bullish | stock | Covered | [API](/api/catalog/entries/covered_call) · [Panel](/?tab=equity-hub&view=patterns) |
| `covered_put` | bearish | stock | Covered | [API](/api/catalog/entries/covered_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `covered_short_straddle` | neutral | stock | Covered | [API](/api/catalog/entries/covered_short_straddle) · [Panel](/?tab=equity-hub&view=patterns) |
| `covered_strangle` | neutral | stock | Covered | [API](/api/catalog/entries/covered_strangle) · [Panel](/?tab=equity-hub&view=patterns) |
| `double_calendar` | neutral | time | Defined | [API](/api/catalog/entries/double_calendar) · [Panel](/?tab=equity-hub&view=patterns) |
| `double_diagonal` | neutral | time | Defined | [API](/api/catalog/entries/double_diagonal) · [Panel](/?tab=equity-hub&view=patterns) |
| `inverse_call_broken_wing` | directional | butterfly | Defined | [API](/api/catalog/entries/inverse_call_broken_wing) · [Panel](/?tab=equity-hub&view=patterns) |
| `inverse_put_broken_wing` | directional | butterfly | Defined | [API](/api/catalog/entries/inverse_put_broken_wing) · [Panel](/?tab=equity-hub&view=patterns) |
| `iron_butterfly` | neutral | butterfly | Defined | [API](/api/catalog/entries/iron_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `iron_condor` | neutral | condor | Defined | [API](/api/catalog/entries/iron_condor) · [Panel](/?tab=equity-hub&view=patterns) |
| `iron_condor_unbalanced` | neutral | condor | Defined | [API](/api/catalog/entries/iron_condor_unbalanced) · [Panel](/?tab=equity-hub&view=patterns) |
| `jade_lizard` | bullish | multi | Undefined | [API](/api/catalog/entries/jade_lizard) · [Panel](/?tab=equity-hub&view=patterns) |
| `jelly_roll` | neutral | arbitrage | Defined | [API](/api/catalog/entries/jelly_roll) · [Panel](/?tab=equity-hub&view=patterns) |
| `leaps_call` | very_bullish | single | Defined | [API](/api/catalog/entries/leaps_call) · [Panel](/?tab=equity-hub&view=patterns) |
| `leaps_put` | very_bearish | single | Defined | [API](/api/catalog/entries/leaps_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_call_butterfly` | neutral | butterfly | Defined | [API](/api/catalog/entries/long_call_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_call_condor` | neutral | condor | Defined | [API](/api/catalog/entries/long_call_condor) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_guts` | directional | volatility | Defined | [API](/api/catalog/entries/long_guts) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_put` | very_bearish | single | Defined | [API](/api/catalog/entries/long_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_put_butterfly` | neutral | butterfly | Defined | [API](/api/catalog/entries/long_put_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_put_condor` | neutral | condor | Defined | [API](/api/catalog/entries/long_put_condor) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_straddle` | directional | volatility | Defined | [API](/api/catalog/entries/long_straddle) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_strangle` | directional | volatility | Defined | [API](/api/catalog/entries/long_strangle) · [Panel](/?tab=equity-hub&view=patterns) |
| `poor_mans_covered_call` | bullish | time | Defined | [API](/api/catalog/entries/poor_mans_covered_call) · [Panel](/?tab=equity-hub&view=patterns) |
| `poor_mans_covered_put` | bearish | time | Defined | [API](/api/catalog/entries/poor_mans_covered_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `protective_call` | very_bearish | stock | Defined | [API](/api/catalog/entries/protective_call) · [Panel](/?tab=equity-hub&view=patterns) |
| `protective_collar` | bullish | stock | Covered | [API](/api/catalog/entries/protective_collar) · [Panel](/?tab=equity-hub&view=patterns) |
| `protective_put` | bullish | stock | Defined | [API](/api/catalog/entries/protective_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_backspread` | very_bearish | ratio | Defined | [API](/api/catalog/entries/put_backspread) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_calendar` | neutral | time | Defined | [API](/api/catalog/entries/put_calendar) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_credit_spread` | bullish | vertical | Defined | [API](/api/catalog/entries/put_credit_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_debit_spread` | very_bearish | vertical | Defined | [API](/api/catalog/entries/put_debit_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_diagonal` | bearish | time | Defined | [API](/api/catalog/entries/put_diagonal) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_ladder` | bearish | ratio | Undefined | [API](/api/catalog/entries/put_ladder) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_ratio_spread` | bearish | ratio | Undefined | [API](/api/catalog/entries/put_ratio_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `put_ratio_write` | neutral | stock | Covered | [API](/api/catalog/entries/put_ratio_write) · [Panel](/?tab=equity-hub&view=patterns) |
| `reverse_conversion` | neutral | arbitrage | Defined | [API](/api/catalog/entries/reverse_conversion) · [Panel](/?tab=equity-hub&view=patterns) |
| `reverse_iron_butterfly` | directional | butterfly | Defined | [API](/api/catalog/entries/reverse_iron_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `reverse_iron_condor` | directional | condor | Defined | [API](/api/catalog/entries/reverse_iron_condor) · [Panel](/?tab=equity-hub&view=patterns) |
| `reverse_jade_lizard` | bearish | multi | Undefined | [API](/api/catalog/entries/reverse_jade_lizard) · [Panel](/?tab=equity-hub&view=patterns) |
| `risk_reversal` | very_bullish | synthetic | Undefined | [API](/api/catalog/entries/risk_reversal) · [Panel](/?tab=equity-hub&view=patterns) |
| `seagull` | bullish | multi | Undefined | [API](/api/catalog/entries/seagull) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_box_spread` | neutral | arbitrage | Defined | [API](/api/catalog/entries/short_box_spread) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_call` | bearish | single | Undefined | [API](/api/catalog/entries/short_call) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_call_butterfly` | directional | butterfly | Defined | [API](/api/catalog/entries/short_call_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_call_condor` | directional | condor | Defined | [API](/api/catalog/entries/short_call_condor) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_guts` | neutral | volatility | Undefined | [API](/api/catalog/entries/short_guts) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_put_butterfly` | directional | butterfly | Defined | [API](/api/catalog/entries/short_put_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_put_condor` | directional | condor | Defined | [API](/api/catalog/entries/short_put_condor) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_straddle` | neutral | volatility | Undefined | [API](/api/catalog/entries/short_straddle) · [Panel](/?tab=equity-hub&view=patterns) |
| `short_strangle` | neutral | volatility | Undefined | [API](/api/catalog/entries/short_strangle) · [Panel](/?tab=equity-hub&view=patterns) |
| `skip_strike_butterfly` | neutral | butterfly | Defined | [API](/api/catalog/entries/skip_strike_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `strap` | bullish | volatility | Defined | [API](/api/catalog/entries/strap) · [Panel](/?tab=equity-hub&view=patterns) |
| `strip` | bearish | volatility | Defined | [API](/api/catalog/entries/strip) · [Panel](/?tab=equity-hub&view=patterns) |
| `synthetic_long_stock` | very_bullish | synthetic | Undefined | [API](/api/catalog/entries/synthetic_long_stock) · [Panel](/?tab=equity-hub&view=patterns) |
| `synthetic_short_stock` | very_bearish | synthetic | Undefined | [API](/api/catalog/entries/synthetic_short_stock) · [Panel](/?tab=equity-hub&view=patterns) |
| `unbalanced_butterfly` | neutral | butterfly | Defined | [API](/api/catalog/entries/unbalanced_butterfly) · [Panel](/?tab=equity-hub&view=patterns) |
| `unbalanced_condor` | neutral | condor | Defined | [API](/api/catalog/entries/unbalanced_condor) · [Panel](/?tab=equity-hub&view=patterns) |

#### Tombstones (retired names, content merged into survivors)

| Retired id | Survivor | Survivor entry (deployment) |
|---|---|---|
| `short_put` | `cash_secured_put` | [cash_secured_put](/api/catalog/entries/cash_secured_put) · [Panel](/?tab=equity-hub&view=patterns) |
| `long_call` | `leaps_call` | [leaps_call](/api/catalog/entries/leaps_call) · [Panel](/?tab=equity-hub&view=patterns) |
