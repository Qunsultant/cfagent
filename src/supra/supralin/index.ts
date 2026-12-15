/**
 * SupraLin public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supralin/).
 *
 * Owner: WisHub (CDO). SupraLin: lineage, observability and audit trace over SupraRec records.
 *
 * Structure created 2026-12-15 ahead of DO-exit #7530
 * (adapter census, main e5107fa). D1 adapters landing here:
 * AdaptationAudit, ComparisonLedger, OutcomeTracking, UsageEvent, UserRequestQuota. Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export {};
