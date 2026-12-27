/**
 * superseded-by: src/supra/supravia/gateway/index.ts
 *
 * @deprecated DEPRECATED — hand-built door framework retired under #8769 (2026-12-26,
 * #CFO-qunso). Successor is the one Hono middleware gateway in
 * src/supra/supravia/gateway/, consumed by SupraTik/SupraTap REST+MCP and
 * every renamed definition family. Zero callers both ways proven by grep
 * for defineDoor/registerDoors/registerGatewayOperations/@supra/via/doors
 * across src/tests/scripts/config (only a neutrality baseline path string
 * remains, generator-owned). Archived path-mirrored, never deleted.
 */
/**
 * SupraVia doors — the framework door middleware (#8167) lives
 * here: defineDoor declarations + the registerDoors wrapper +
 * the registerGatewayOperations Hono gateway registrar (#8575,
 * the REST/OpenAPI sibling of registerDoors).
 * Declaration consumers import via the narrow @supra/via/doors
 * subpath (#8421, precedent @supra/via/door-identity): the whole
 * @supra/via barrel re-exports routeDispatch first, whose graph
 * reaches capability door modules, so a top-level defineDoor call
 * through the barrel can run against a partially initialized
 * barrel under bundler module conversion. This entry pulls no
 * route-dispatch estate. The barrel re-exports these symbols for
 * catalogue consumers only.
 */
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
} from "./defineDoor";
export {
  registerDoors,
  type DoorAuditEvent,
  type DoorCaller,
  type RegisterDoorsDeps,
  type SubmitQueuedDoorJob,
} from "./registerDoors";
export { readDoorInput, type DoorInputResult } from "../core/doorInput";
export {
  projectDoorOperations,
  registerGatewayOperations,
  type GatewayInputResult,
  type GatewayCaller,
  type GatewayOperation,
  type GatewayRegistrarDeps,
  type ProjectedDoorOperation,
} from "./gatewayRegistrar";
export {
  checkPathGrammar,
  resourcePath,
  CUSTOM_METHOD_ALLOWLIST,
  GRAMMAR_CENSUS_MOUNTS,
  GRAMMAR_MOUNT_OWNERS,
  type ResourceDecl,
} from "../core/pathGrammar";
export const SUPRAVIA_DOORS = ["defineDoor", "registerDoors", "registerGatewayOperations"] as const;
