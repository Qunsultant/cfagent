// superseded-by: src/supra/supravia/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraVia public surface (#7469) — the barrel, only importable entry.
 * Consumers import via the @supra/via alias; no deep imports (SW-45).
 */
export {
  routeRequest,
  SUPRAVIA_DISPATCH_TABLE,
  SUPRAVIA_DISPATCH_HANDLERS,
  SUPRAVIA_DISPATCH_GROUPS,
  SupraViaGatewayCatalogueSchema,
  supraViaGatewayCatalogue,
  type RouteRequestDeps,
  type RouteDispatchInput,
  type RouteDispatchEntry,
  type SupraViaGatewayCatalogue,
} from "./routeDispatch";
// #7829: registry binding owned by SupraReg (one registry).
// Direct leaf import, never the @supra/reg barrel: the barrel
// reaches seed handlers/catalog routes -> workflows ->
// jobPipelineConfig -> @supra/set, a cycle that left
// JobPipelineError undefined at class-definition time (#7827).
export { SUPRAVIA_REGISTRY_ENTRY } from "../suprareg/core/capabilityBindings";
export { logChatActivity, enqueueHttpRequest, type HttpEntryDeps } from "./httpEntry";
