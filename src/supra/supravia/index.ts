/**
 * SupraVia public surface (#7469) — the barrel, only importable entry.
 * Consumers import via the @supra/via alias; no deep imports (SW-45).
 */
export { routeRequest, SUPRAVIA_DISPATCH_GROUPS, type RouteRequestDeps } from "./routeDispatch";
export { logChatActivity, enqueueHttpRequest, type HttpEntryDeps } from "./httpEntry";
export {
  SupraViaDoorCatalogueSchema,
  supraViaDoorCatalogue,
  SUPRAVIA_REGISTRY_ENTRY,
  type SupraViaDoorCatalogue,
} from "./doorCatalogue";
