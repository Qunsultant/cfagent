/**
 * SupraVia operations — the framework operation middleware (#8167) lives
 * here: defineOperation declarations + the registerMcpOperations wrapper +
 * the registerApiOperations Hono gateway registrar (#8575,
 * the REST/OpenAPI sibling of registerMcpOperations).
 * Declaration consumers import via the narrow @supra/via/gateway
 * subpath (#8421, precedent @supra/via/operation-identity): the whole
 * @supra/via barrel re-exports routeDispatch first, whose graph
 * reaches capability operation modules, so a top-level defineOperation call
 * through the barrel can run against a partially initialized
 * barrel under bundler module conversion. This entry pulls no
 * route-dispatch estate. The barrel re-exports these symbols for
 * catalogue consumers only.
 */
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
} from "./defineOperation";
export {
  registerMcpOperations,
  type OperationAuditEvent,
  type OperationCaller,
  type RegisterMcpOperationsDeps,
  type SubmitQueuedOperationJob,
} from "./registerMcpOperations";
export {
  readGatewayInput,
  type GatewayInputResult as GatewayTransportInputResult,
} from "./readGatewayInput";
export {
  registerApiOperations,
  type GatewayInputResult,
  type ApiRegistrarDeps,
} from "./registerApiOperations";
export const SUPRAVIA_GATEWAY = [
  "defineOperation",
  "registerMcpOperations",
  "registerApiOperations",
] as const;
export {
  gatewayMiddlewareChain,
  gatewayErrorFormatMiddleware,
  gatewayAuditMiddleware,
  gatewayCallerMiddleware,
  gatewayRateLimitMiddleware,
  gatewayInputLimitMiddleware,
  gatewayJsonValidationMiddleware,
  gatewayErrorBody,
  InMemoryGatewayRateLimiter,
  type GatewayCaller,
  type GatewayAuditEvent,
  type GatewayAuditSink,
  type GatewayMiddlewareDeps,
  type GatewayOperationPolicy,
  type GatewayRateLimitPort,
} from "./middleware";
