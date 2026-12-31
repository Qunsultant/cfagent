// superseded-by: src/supra/suprasec/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraSec public surface — the barrel, only importable entry.
 * Consumers import via the @supra/sec alias; no deep imports (SW-45).
 * Deterministic only: no agents, no Durable Objects, no SessionQuota.
 * Existing security capability transformed (#7666 PR 1 of 3): all
 * families landed; gateway/adapters/ports complete in PR 2.
 */
export { SUPRASEC_FAMILIES, suprasecFamily, type SupraSecFamily, type SupraSecFamilyStatus } from "./registry";
export { requireSeedingDispatchIdentity } from "./core/seedingDispatch";
export * from "./config/idpProfileConfig";
export * from "./config/sessionLimits";
export * from "./ports/envPort";
export * from "./ports/kvResilience";
export * from "./ports/pdpPorts";
export * from "./core/crypto/fieldEncryption";
export * from "./core/crypto/tokenService";
export * from "./adapters/d1AliasKv";
export * from "./adapters/d1GenesisMarkerKv";
export * from "./adapters/envAdapter";
export * from "./core/sessions/iaaaEnforcement";
export * from "./core/sessions/iaaaLoggedInUsers";
export * from "./core/sessions/iaaaSessionActivity";
export * from "./core/sessions/iaaaSessionRegistry";
export * from "./core/sessions/session";
export * from "./core/sessions/sessionCache";
export * from "./core/sessions/sessionCap";
export * from "./core/sessions/sessionRotation";
export * from "./core/identity/apiKeys";
export * from "./core/identity/appleClientSecret";
export * from "./core/identity/authOutcome";
export * from "./core/identity/backgroundAttribution";
export * from "./core/identity/brokerTokenRejection";
export * from "./core/identity/emailPrincipals";
export * from "./core/identity/etradeOAuth";
export * from "./core/identity/etradeTokenCache";
export * from "./core/identity/githubOAuth";
export * from "./core/identity/iaaaLogin";
export * from "./core/identity/iaaaLoginKey";
export * from "./core/identity/iaaaMigration";
export * from "./core/identity/iaaaStaleCleanup";
export * from "./core/identity/ibkrOAuth";
export * from "./core/identity/identityBinding";
export * from "./core/identity/identityDisplay";
export * from "./core/identity/idpAttributes";
export * from "./core/identity/idpProfileAccess";
export * from "./core/identity/oauth2Core";
export * from "./core/identity/oauthClient";
export * from "./core/identity/oidcProvider";
export * from "./core/identity/payerWalletIdentity";
export * from "./core/identity/providers";
export * from "./core/identity/publicOAuth";
export * from "./core/identity/returnTarget";
export * from "./core/identity/serviceIdentity";
export * from "./core/identity/serviceTokens";
export * from "./core/membership/bootstrapProposals";
export * from "./core/membership/grantProposals";
export * from "./core/membership/grantRules";
export * from "./core/membership/iaaaAccessRequests";
export * from "./core/membership/iaaaAutoProvision";
export * from "./core/membership/iaaaBootstrap";
export * from "./core/membership/iaaaLifecycleWiring";
export * from "./core/membership/iaaaMembershipStore";
export * from "./core/membership/lifecycle";
export * from "./core/membership/roleGrants";
export * from "./core/membership/storeOperatorMigration";
export * from "./core/membership/tenantQueueMapping";
export * from "./core/authz/agentAccess";
export * from "./core/authz/authorization";
export * from "./core/authz/delegation";
export * from "./core/authz/iaaaGates";
export * from "./core/authz/iaaaPdpSeam";
export * from "./core/authz/iaaaPermissionDenialStore";
export * from "./core/authz/obligations";
export * from "./core/authz/pepGateway";
export * from "./core/authz/permissionDenials";
export * from "./core/authz/policyProposals";
export * from "./core/authz/revocationTargets";
export * from "./core/authz/runRevocationGate";
export * from "./core/authz/serviceDispatch";
export * from "./core/authz/stepUpActions";
export * from "./core/authz/storeOperatorGate";
export * from "./core/audit/attributionEnvelope";
export * from "./core/audit/auditChain";
export * from "./core/audit/iaaaAudit";
export * from "./core/audit/iaaaAuditStore";
export * from "./core/audit/iaaaAuthAudit";
export * from "./core/audit/storageRetention";
export * from "./core/throttle/outboundRateLimiter";
export * from "./core/throttle/promptInjectionSanitize";
export * from "./core/throttle/rateLimiter";
export * from "./core/throttle/sessionQuotaResilience";
export * from "./core/throttle/userRequestQuota";
export * from "./core/throttle/webhookReplay";
export * from "./core/throttle/webhookSecurity";
export * from "./gateway/apiRequestContext";
export * from "./gateway/commercialExecutionContext";
export * from "./gateway/doRoutePlatformContext";
export * from "./gateway/executionContext";
export * from "./gateway/iaaaAdminOverview";
export * from "./gateway/iaaaGithubEndToEnd";
export * from "./gateway/mcpToolContext";
export * from "./gateway/platformContext";
export * from "./gateway/platformContextInvalidate";
export * from "./gateway/staticAssets";
export * from "./gateway/workerErrorBoundary";

// Settings estate (#7577): IdP profile + governed halt composed
// into the CISO-owned SupraSec home (Mars ruling 2026-12-13).
export {
  IdpProfileConfigSchema,
  IdpProfileConfigWriteSchema,
  type IdpProfileConfigShape,
  type IdpProfileConfigWrite,
} from "./config/idpSchemas";
export {
  GovernedHaltStateSchema,
  GovernedHaltWriteSchema,
  GovernedHaltRowSchema,
  GovernedHaltStateResponseSchema,
  SupraSecEmptyInputSchema,
  type GovernedHaltState,
  type GovernedHaltWrite,
  type GovernedHaltRowShape,
} from "./config/governanceSchemas";
export {
  readIdpProfileConfigD1,
  writeIdpProfileConfigD1,
} from "./core/idpProfile/idpProfileConfig";
export {
  setGovernedHaltD1,
  getGovernedHaltD1,
  isGovernedHaltedD1,
  createSupraSecGovernanceDb,
  type SetGovernedHaltD1Input,
} from "./core/governance/governedHalt";
export {
  resolveSupraSec,
  type SupraSecServices,
  type EnvWithAgentDb,
} from "./service/securitySettingsService";
export { registerSupraSecMcpTools } from "./mcp/securitySettingsTools";
export {
  SUPRASEC_API_ENDPOINTS,
  SUPRASEC_API_NAMES,
  SUPRASEC_GATEWAY_OPERATIONS,
  SUPRASEC_MCP_TOOLS,
  SUPRASEC_MCP_TOOL_METADATA,
  SupraSecGatewayCatalogueSchema,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecOperationRemainder,
  deriveSupraSecMcpToolName,
  renameSupraSecOperation,
  supraSecApiName,
  supraSecApiPath,
  supraSecGatewayCatalogue,
  supraSecMcpToolName,
  supraSecOperation,
  type SupraSecGatewayCatalogue,
  type SupraSecOperation,
} from "./gateway/operations";
// #7829: registry binding owned by SupraReg (one registry).
// Direct leaf import, never the @supra/reg barrel: the barrel
// reaches seed handlers/catalog routes -> workflows ->
// jobPipelineConfig -> @supra/set, a cycle that left
// JobPipelineError undefined at class-definition time (#7827).
export { SUPRASEC_REGISTRY_ENTRY } from "../suprareg/core/capabilityBindings";
export * from "./core/seedingDispatch";
