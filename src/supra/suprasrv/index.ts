/**
 * SupraSrv public surface — the ONE capability barrel
 * (docs/supra/suprahub.md §4: one barrel per capability,
 * implementation under src/supra/suprasrv/).
 *
 * Owner: GRCHub (CLO) — CLO is building it (owner,
 * 2026-12-15). SupraSrv: serves the content the platform
 * generates. Registration in suprahub.md follows CLO's
 * capability work. Structure created 2026-12-15 so every
 * capability has its folder defined; consumers import via
 * the barrel alias only, no deep imports into internals.
 */

/** SupraSrv barrel: one serve (pull) capability, OpsHub-owned. Seed extracted from SupraDoc serve adapter; store everything served. */
export * from "./core/serve";
