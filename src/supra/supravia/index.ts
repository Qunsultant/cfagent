/**
 * SupraVia public surface (#7469) — the barrel.
 * Consumers import via the @supra/via alias; no deep imports
 * (SW-45). Declared Door consumers use the narrow
 * @supra/via/doors subpath instead (#8421): this barrel
 * re-exports routeDispatch first, and its graph reaches door
 * modules whose top-level defineDoor declarations must never
 * depend on barrel initialization order.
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
  type DoorDeclaration,
  type DoorDefinitionInput,
  type DoorPermission,
  type DoorSchema,
  type DoorService,
} from "./doors/defineDoor";
export {
  registerGatewayOperations,
  type GatewayInputResult,
  type GatewayOperation,
  type GatewayRegistrarDeps,
} from "./doors/gatewayRegistrar";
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
