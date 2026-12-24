/**
 * SupraVia public surface (#7469) — the barrel, only importable entry.
 * Consumers import via the @supra/via alias; no deep imports (SW-45).
 */
// Door declaration exports evaluate FIRST: routeDispatch pulls the
// app graph, whose door declarations call defineDoor at module load;
// if dispatch evaluated first, defineDoor would still be uninitialized
// under cyclic import orders (TDZ / not-a-function at load).
export {
  defineDoor,
  doorMcpToolMetadata,
  doorOperationDeclaration,
  DoorDeclarationError,
  type DoorAuth,
  type DoorCatalogueScope,
  type AnyDoorDeclaration,
  type DoorExecution,
  type DoorHitl,
  type DoorMethod,
} from "./doors/defineDoor";
export {
  registerDoors,
  type DoorAuditEvent,
  type DoorCaller,
  type RegisterDoorsDeps,
  type SubmitQueuedDoorJob,
} from "./doors/registerDoors";
export { routeRequest, type RouteRequestDeps } from "./routeDispatch";
export { logChatActivity, enqueueHttpRequest, type HttpEntryDeps } from "./httpEntry";
export {
  SUPRAVIA_DISPATCH_GROUPS,
  SupraViaDoorCatalogueSchema,
  supraViaDoorCatalogue,
  SUPRAVIA_REGISTRY_ENTRY,
  type SupraViaDoorCatalogue,
} from "./doorCatalogue";
export { MeshDoorError, requireActingLogin, type MeshDoorErrorCode } from "./core/doorIdentity";
