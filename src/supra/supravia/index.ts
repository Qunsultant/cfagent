/**
 * SupraVia public surface (#7469) — the barrel.
 * Consumers import via the @supra/via alias; no deep imports
 * (SW-45). Declared Door consumers use the narrow
 * @supra/via/gateway subpath instead (#8421): this barrel
 * re-exports routeDispatch first, and its graph reaches door
 * modules whose top-level defineOperation declarations must never
 * depend on barrel initialization order.
 */
// Door declaration exports evaluate FIRST: routeDispatch pulls the
// app graph, whose door declarations call defineOperation at module load;
// if dispatch evaluated first, defineOperation would still be uninitialized
// under cyclic import orders (TDZ / not-a-function at load).
export {
  defineOperation,
  operationMcpToolMetadata,
  operationCatalogueDeclaration,
  OperationDefinitionError,
  type OperationAuth,
  type OperationCatalogueScope,
  type AnyOperationDeclaration,
  type OperationExecution,
  type OperationHitl,
  type OperationMethod,
  type OperationDefinition,
  type OperationDefinitionInput,
  type OperationPermission,
  type OperationSchema,
  type OperationService,
  type OperationLimits,
  type OperationContextRequirement,
} from "./gateway/defineOperation";
export {
  registerApiOperations,
  type GatewayInputResult,
  type ApiRegistrarDeps,
} from "./gateway/registerApiOperations";
export {
<<<<<<< HEAD
  registerDoors,
  type DoorAuditEvent,
  type DoorCaller,
  type RegisterDoorsDeps,
  type SubmitQueuedDoorJob,
} from "./doors/registerDoors";
=======
  registerMcpOperations,
  type OperationAuditEvent,
  type OperationCaller,
  type RegisterMcpOperationsDeps,
  type SubmitQueuedOperationJob,
} from "./gateway/registerMcpOperations";
export { routeRequest, type RouteRequestDeps } from "./routeDispatch";
export { logChatActivity, enqueueHttpRequest, type HttpEntryDeps } from "./httpEntry";
>>>>>>> 05ee3744 (feat(supravia): build Hono middleware gateway, archive doors (#8769))
export {
  routeRequest,
  SUPRAVIA_DISPATCH_TABLE,
  SUPRAVIA_DISPATCH_HANDLERS,
  SUPRAVIA_DISPATCH_GROUPS,
  supraViaDoorCatalogue,
  SUPRAPUB_REGISTRY_ENTRY,
  SUPRAVIA_REGISTRY_ENTRY,
  type RouteRequestDeps,
  type SupraViaDispatchContext,
  type SupraViaDispatchEntry,
} from "./routeDispatch";
export { SupraViaDoorCatalogueSchema, type SupraViaDoorCatalogue } from "./dispatchContract";
export { logChatActivity, enqueueHttpRequest, type HttpEntryDeps } from "./httpEntry";
export { MeshDoorError, requireActingLogin, type MeshDoorErrorCode } from "./core/doorIdentity";
