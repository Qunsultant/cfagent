/**
 * @deprecated Superseded by the one Hono middleware gateway
 * (src/supra/supravia/gateway/, #8769): defineOperation +
 * registerApiOperations/registerMcpOperations. Archived
 * path-mirrored with content preserved (gitops §22).
 * superseded-by: src/supra/supravia/gateway/defineOperation.ts
 */
/**
 * SupraVia gateway — the framework gateway middleware (#8167) lives
 * here: defineGateway declarations + the registerGateways wrapper +
 * the registerGatewayOperations Hono gateway registrar (#8575,
 * the REST/OpenAPI sibling of registerGateways).
 * Declaration consumers import via the narrow @supra/via/gateway
 * subpath (#8421, precedent @supra/via/gateway-identity): the whole
 * @supra/via barrel re-exports routeDispatch first, whose graph
 * reaches capability gateway modules, so a top-level defineGateway call
 * through the barrel can run against a partially initialized
 * barrel under bundler module conversion. This entry pulls no
 * route-dispatch estate. The barrel re-exports these symbols for
 * catalogue consumers only.
 */
export {
  defineGateway,
  gatewayMcpToolMetadata,
  gatewayOperationDeclaration,
  GatewayDeclarationError,
  type GatewayAuth,
  type GatewayCatalogueScope,
  type AnyGatewayDeclaration,
  type GatewayExecution,
  type GatewayHitl,
  type GatewayMethod,
  type GatewayDeclaration,
  type GatewayDefinitionInput,
  type GatewayPermission,
  type GatewaySchema,
  type GatewayService,
} from "./defineGateway";
export {
  registerGateways,
  type GatewayAuditEvent,
  type GatewayCaller,
  type RegisterGatewaysDeps,
  type SubmitQueuedGatewayJob,
} from "./registerGateways";
export { readGatewayInput, type GatewayInputResult } from "../core/gatewayInput";
export {
  projectGatewayOperations,
  registerGatewayOperations,
  type GatewayInputResult,
  type GatewayCaller,
  type GatewayOperation,
  type GatewayRegistrarDeps,
  type ProjectedGatewayOperation,
} from "./gatewayRegistrar";
export {
  checkPathGrammar,
  resourcePath,
  CUSTOM_METHOD_ALLOWLIST,
  GRAMMAR_CENSUS_MOUNTS,
  GRAMMAR_MOUNT_OWNERS,
  type ResourceDecl,
} from "../core/pathGrammar";
export const SUPRAVIA_GATEWAYS = ["defineGateway", "registerGateways", "registerGatewayOperations"] as const;
