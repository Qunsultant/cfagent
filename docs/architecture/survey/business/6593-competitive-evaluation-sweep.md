---
type: survey
status: snapshot
domains: [business]
capabilities: [SupraMkt]
issue: "#6593"
adr: []
---

# Competitive evaluation sweep — for program #6593

Prepared 2026-11-26 ~11:10 EST (16:10 UTC) by proactivity research, from the sweep
recorded in ~/MEMORY.md (competitive evaluation sweep 2026-11-26).

## User's instruction (2026-11-26 16:04:23 UTC)

"these are just examples... look at what the competitors are doing (there are
existing issues for competitive evaluation and docs on docs) so those issues
must be part of your program."

## Finding: no competitive-evaluation issue exists — nothing to move

- 13 issue searches, 0 issues found; the search was verified working by
  control queries (per the MEMORY.md sweep record).
- The competitive work lives in docs, not issues. Core doc:
  `docs/architecture/domains/application/screener.md` §12 Competitive Benchmark &
  Industry Excellence Gap Analysis + §13 SWOT & Remediation Roadmap
  (vs AlphaSense, Seeking Alpha, Forbes, Navellier, TradeStation, Barchart;
  last updated 2026-10-24).
- Supporting docs: `docs/architecture/domains/business/brokerage-data-matrix.md`
  (broker/data census);
  `docs/architecture/enterprise/assessment/comprehensive-enterprise-strategy-and-capabilities-assessment.md`
  (Competitor Watch); `docs/architecture/enterprise/agentic-IROS.md`
  (Goldman Marquee comparison); `docs/architecture/domains/code/screener-01.md` §6
  (agentic-maturity benchmark).

## Already in program #6593 (competitor-parity work)

- #6404 Thinkorswim patterns/studies/drawings (+ #6607 P3, the build)
- #3929 Yahoo fundamentals (gap-filler for broker chains)
- #3306 broker-neutral paper trading on Alpaca

## Six §12 gaps with NO covering issue — would need creating, not moving

1. Factor grades engine — Seeking Alpha parity (5 factors; today only Value
   + Momentum are graded).
2. Fundamental growth grading + quarterly fundamentals feed — Navellier
   parity (8-point grading).
3. NLP earnings-call / transcript sentiment — AlphaSense parity.
4. Dark pool & institutional flow — Forbes parity.
5. IV surface & Greeks analytics, IV Rank / Percentile — TradeStation /
   Barchart parity.
6. Multi-leg strategy graph & tail-risk solver — quant-fund parity.

Suggested program grouping (per the owner's six groups): (1)(2) scoring,
ranking, calibration & outcomes; (3) screening engine / NLQ research;
(4) broker & provider neutrality (data); (5)(6) risk & portfolio.

## Label-vocabulary consequence (formula-registry amendment)

The registry label set is completed from this work: factor-grade labels for
all 5 factors, Navellier composite grades, IV Rank/Percentile,
transcript/guidance sentiment labels. The four screener labels
(overbought / oversold / undervalued / overvalued) are the screener's own,
confirmed not extended by the competitive docs.

## Decision needed from the user

Create all six as new sub-issues of #6593, a subset, or hold? Creation is
the action — there is nothing to move. Do NOT create anything before the
user picks: standing rule is a draft shown for approval before anything is
created on GitHub, and each new issue needs title / Type / Priority /
Effort / Start date per repo conventions (verified 2026-11-26).

Soft timing: program #6593 target date is 2026-11-30, so the pick matters
before then if the gaps are to be in the program window — but the finding
itself does not expire.
