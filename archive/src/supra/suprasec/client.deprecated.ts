// superseded-by: src/supra/supraexp/gateway/index.ts (@supra/exp/gateway) — SupraExp owns experience, SupraSec has no client entry (#8514, correcting #8517).
/**
 * Browser-safe public surface of SupraSec — the @supra/sec/client entry.
 * The @supra/sec barrel is the server surface (gateway, MCP tools,
 * adapters); it reaches src/aspects/transactionAspect.ts
 * (node:async_hooks, constructed at module top level), which crashes
 * the browser at import time (`AsyncLocalStorage is not a
 * constructor`, blank page after sign-in — #8328 defect class,
 * regressed via the barrel in #8382). Client-reachable code imports
 * pure vocabulary from @supra/sec/client only, exactly as
 * @supra/pub/client and @supra/set/client (#8335). Pinned by
 * tests/client_graph_no_node_8328.test.ts, selected on every src/
 * change by scripts/ci/select-affected-tests.mjs.
 */
export { APPROVED_FREE_QUOTA_FAMILIES } from "./ports/approvedFreeQuotaPorts";
export {
  AUTH_OUTCOME_PARAM,
  parseAuthOutcome,
  type AuthOutcomeCode,
} from "./core/identity/authOutcome";
export { validateReturnTarget } from "./core/identity/returnTarget";
