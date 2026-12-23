/**
 * SupraAud public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/supraaud/).
 *
 * Owner: SecHub (CISO) — coordinate before landing adapters. SupraAud: verdicts on outcomes and track records.
 *
 * Structure created 2026-12-15 ahead of DO-exit #7530
 * (adapter census, main e5107fa). D1 adapters landing here:
 * PolicyVerdict, ReportConfirmation. Consumers import via the barrel alias only;
 * no deep imports into capability internals.
 */
export { SUPRAAUD_IDENTITY } from "./core/identity";
