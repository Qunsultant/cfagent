/**
 * SupraSec public surface — the barrel, only importable entry.
 * Consumers import via the @supra/sec alias; no deep imports (SW-45).
 * Deterministic only: no agents, no Durable Objects, no SessionQuota.
 * Existing security capability transformed (#7666 PR 1 of 3): all
 * families landed; doors/adapters/ports complete in PR 2.
 */
export {
  SUPRASEC_FAMILIES,
  suprasecFamily,
  type SupraSecFamily,
  type SupraSecFamilyStatus,
} from "./registry";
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
export * from "./core/identity/serviceIdentity";
export * from "./core/identity/serviceTokens";
export * from "./core/identity/tastytradeOAuth";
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
export * from "./doors/apiRequestContext";
export type { V2CallerState, V2HonoEnv } from "./doors/callerMiddleware";
export * from "./doors/commercialExecutionContext";
export * from "./doors/doRoutePlatformContext";
export * from "./doors/executionContext";
export * from "./doors/iaaaAdminOverview";
export * from "./doors/iaaaGithubEndToEnd";
export * from "./doors/mcpToolContext";
export * from "./doors/platformContext";
export * from "./doors/platformContextInvalidate";
export * from "./doors/staticAssets";
export * from "./doors/workerErrorBoundary";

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
  SUPRASEC_DOOR_OPERATIONS,
  SUPRASEC_MCP_TOOLS,
  SUPRASEC_MCP_TOOL_METADATA,
  SupraSecDoorCatalogueSchema,
  deriveSupraSecApiName,
  deriveSupraSecApiPath,
  deriveSupraSecOperationRemainder,
  deriveSupraSecMcpToolName,
  renameSupraSecOperation,
  supraSecApiName,
  supraSecApiPath,
  supraSecDoorCatalogue,
  supraSecMcpToolName,
  supraSecOperation,
  type SupraSecDoorCatalogue,
  type SupraSecOperation,
} from "./doorCatalogue";
export { SUPRASEC_REGISTRY_ENTRY } from "./doorCatalogue";
export * from "./core/seedingDispatch";
// #7388 Phase B batch 1: registerSupraSecCommercialRoutes lives in
// ./doors/commercialRoutes and is deliberately NOT re-exported here:
// this barrel is client-reachable (session/broker-OAuth re-exports),
// and the door pulls server handlers into the browser bundle
// (vite build fails on cloudflare:workers). The composition root
// imports the door directly, as supradocRoutes does for SupraDoc.
export {
  SESSION_ACCESS_REQUEST_KEY_PREFIX,
  SESSION_BINDING_KEY_PREFIX,
  SESSION_MEMBERSHIP_KEY_PREFIX,
} from "./ports/sessionPorts";
export type {
  SessionAccessRequestPort,
  SessionBindingPort,
  SessionFamilyPorts,
  SessionMembershipPort,
  SessionRecordPort,
  SessionUpdateResult,
} from "./ports/sessionPorts";
export {
  ETRADE_ACCESS_TOKEN_KEY_PREFIX,
  ETRADE_REQUEST_TOKEN_KEY_PREFIX,
  ETRADE_TOKEN_BUCKET,
  PUBLIC_PENDING_KEY_PREFIX,
  PUBLIC_TOKEN_BUCKET,
  PUBLIC_TOKEN_KEY_PREFIX,
  etradeAccessTokenKey,
  etradeRequestTokenKey,
  publicPendingKey,
  publicTokenKey,
} from "./ports/tokenPorts";
export type {
  EtradeTokenCallOptions,
  EtradeTokenPort,
  PublicTokenPort,
  TokenFamilyHost,
  TokenFamilyPorts,
} from "./ports/tokenPorts";
export { assertOperatorLogin } from "./ports/storeOperatorsPorts";
export type {
  EffectiveOperatorEntry,
  OperatorSource,
  StoreOperatorEntry,
  StoreOperators,
} from "./ports/storeOperatorsPorts";
export type {
  AttributeMatch,
  IdpRefreshInput,
  IdpRefreshResult,
  UserProfile,
  UserProfileStore,
} from "./ports/profilePorts";
export type {
  SlackLinkCodeRecord,
  SlackPrincipalLink,
  SlackPrincipalLinkStore,
} from "./ports/slackLinkPorts";
export type { AsyncWebhookReplayPort, WebhookReplayPort } from "./ports/webhookReplayPorts";
export type {
  UserRequestQuotaAsyncPort,
  UserRequestQuotaChargeInput,
  UserRequestQuotaOverride,
  UserRequestQuotaOverrideInput,
  UserRequestQuotaPort,
  UserRequestQuotaProbe,
  UserRequestQuotaProbeInput,
  UserRequestQuotaSqlExecutor,
  UserRequestQuotaWindowKind,
} from "./ports/userRequestQuotaPorts";
export {
  APPROVED_FREE_QUOTA_ERROR_CODES,
  APPROVED_FREE_QUOTA_FAMILIES,
  ApprovedFreeQuotaError,
  approvedFreeQuotaPeriodKey,
  approvedFreeQuotaWeekKey,
  assertApprovedFreeQuotaAtLimitAction,
  assertApprovedFreeQuotaCap,
  assertApprovedFreeQuotaFamily,
  assertApprovedFreeQuotaSettings,
  assertApprovedFreeQuotaWindowKind,
  assertTenantLogin,
} from "./ports/approvedFreeQuotaPorts";
export type {
  ApprovedFreeQuota,
  ApprovedFreeQuotaAtLimitAction,
  ApprovedFreeQuotaConsumption,
  ApprovedFreeQuotaErrorKind,
  ApprovedFreeQuotaSettings,
  ApprovedFreeQuotaUsageInput,
  ApprovedFreeQuotaWindowKind,
} from "./ports/approvedFreeQuotaPorts";
export {
  assertFreeAccessGrantInput,
  assertFreeAccessGrantKind,
  isFreeAccessGrantActive,
} from "./ports/freeAccessGrantPorts";
export type {
  FreeAccessGrantKind,
  FreeAccessGrantPort,
  FreeAccessGrantRecord,
} from "./ports/freeAccessGrantPorts";
export {
  D1IdentityBindingStore,
  D1LoginAliasStore,
  D1SessionFamilyAdapter,
  D1SessionQuota,
  D1UserLoginCountsStore,
  createD1SessionDb,
  createD1SessionFamilyPorts,
  ensureIaaaSessionsSchema,
  sessionToRow,
} from "./adapters/d1SessionAdapter";
export type { D1LoginAlias, IaaaSessionsDb, UserLoginCounts } from "./adapters/d1SessionAdapter";
export {
  D1AgentAccessKvStore,
  D1ApiKeyKvStore,
  D1BrokerTokenKvStore,
  D1ServiceTokenKvStore,
  createD1AgentAccessKv,
  createD1ApiKeyKv,
  createD1BrokerKv,
  createD1CredentialDb,
  createD1ServiceTokenKv,
  ensureIaaaCredentialsSchema,
} from "./adapters/d1CredentialAdapter";
export type { IaaaCredentialsDb } from "./adapters/d1CredentialAdapter";
export {
  D1GenesisMarkerStore,
  D1MembershipStore,
  GENESIS_MARKER_GLOBAL_USER,
  createD1MembershipDb,
  createD1MembershipKv,
  ensureIaaaMembershipsSchema,
  membershipToRow,
  rowToMembership,
} from "./adapters/d1MembershipAdapter";
export type { D1GenesisMarker, IaaaMembershipsDb } from "./adapters/d1MembershipAdapter";
export { createKvBackedSessionFamily } from "./adapters/sessionFamilyKvImpl";
export type { SessionLister } from "./adapters/sessionFamilyKvImpl";
export { createKvBackedTokenFamily } from "./adapters/tokenFamilyKvImpl";
export type { TokenFamilyBackend, TokenLister } from "./adapters/tokenFamilyKvImpl";
export { InMemorySessionFamilyAdapter } from "./adapters/inMemorySessionFamilyAdapter";
export { InMemoryTokenFamilyAdapter } from "./adapters/inMemoryTokenFamilyAdapter";
export {
  createInMemoryTokenPorts,
  createTokenFamilyBucketKv,
  createTokenPorts,
} from "./adapters/createTokenPorts";
export {
  createStoreOperatorsAdapter,
  ensureStoreOperatorsSchema,
  listEffectiveOperatorLogins,
  parseEnvOperators,
} from "./adapters/createStoreOperatorsPorts";
export {
  D1StoreOperatorsAdapter,
  createD1StoreOperatorsDb,
} from "./adapters/d1StoreOperatorsAdapter";
export type { StoreOperatorsDb } from "./adapters/d1StoreOperatorsAdapter";
export { InMemoryStoreOperatorsAdapter } from "./adapters/inMemoryStoreOperatorsAdapter";
export { createProfileAdapter } from "./adapters/createProfilePorts";
export {
  D1ProfileAdapter,
  createD1ProfileDb,
  ensureUserProfileSchema,
} from "./adapters/d1ProfileAdapter";
export type { ProfileDb } from "./adapters/d1ProfileAdapter";
export { InMemoryProfileAdapter } from "./adapters/inMemoryProfileAdapter";
export {
  SLACK_LINK_CODE_TTL_MS,
  SLACK_LINK_STORE_NAMESPACE,
  createD1SlackLinkDb,
  createD1SlackPrincipalLinkStore,
} from "./adapters/d1SlackLinkAdapter";
export type { SlackLinkDb } from "./adapters/d1SlackLinkAdapter";
export { D1WebhookReplayAdapter } from "./adapters/d1WebhookReplayAdapter";
export {
  createInMemoryUserRequestQuotaPort,
  createUserRequestQuotaPort,
} from "./adapters/createUserRequestQuotaPorts";
export {
  D1UserRequestQuota,
  createD1UserRequestQuotaDb,
  createD1UserRequestQuotaPort,
  ensureUserRequestQuotaSchema,
} from "./adapters/d1UserRequestQuotaAdapter";
export type { UserRequestQuotaDb } from "./adapters/d1UserRequestQuotaAdapter";
export { InMemoryUserRequestQuota } from "./adapters/inMemoryUserRequestQuotaAdapter";
export {
  D1QuotaPort,
  D1QuotaStore,
  createD1QuotaDb,
  createD1QuotaPort,
  ensureIaaaQuotasSchema,
  quotaWindowId,
} from "./adapters/d1QuotaAdapter";
export type { IaaaQuotasDb, IaaaUserQuotaRow, QuotaCounter } from "./adapters/d1QuotaAdapter";
export {
  createApprovedFreeQuotaAdapter,
  ensureApprovedFreeQuotaSchema,
} from "./adapters/createApprovedFreeQuotaPorts";
export {
  APPROVED_FREE_QUOTA_SETTINGS_ID,
  D1ApprovedFreeQuotaAdapter,
  createD1ApprovedFreeQuotaDb,
} from "./adapters/d1ApprovedFreeQuotaAdapter";
export type { ApprovedFreeQuotaDb } from "./adapters/d1ApprovedFreeQuotaAdapter";
export { InMemoryApprovedFreeQuotaAdapter } from "./adapters/inMemoryApprovedFreeQuotaAdapter";
export type { InMemoryApprovedFreeQuotaSeed } from "./adapters/inMemoryApprovedFreeQuotaAdapter";
export {
  createFreeAccessGrantAdapter,
  ensureFreeAccessGrantSchema,
} from "./adapters/createFreeAccessGrantPorts";
export {
  D1FreeAccessGrantAdapter,
  createD1FreeAccessGrantDb,
} from "./adapters/d1FreeAccessGrantAdapter";
export type { FreeAccessGrantDb } from "./adapters/d1FreeAccessGrantAdapter";
export { InMemoryFreeAccessGrantAdapter } from "./adapters/inMemoryFreeAccessGrantAdapter";
export { sessionSecretFromEnv } from "./config/sessionSecret";
export {
  A2A_SHARED_TOKEN_ENV,
  A2A_SURFACE_CREDENTIAL_ENVS,
  a2aSurfaceCredentialEnv,
  authenticateA2A,
} from "./core/identity/meshCredentials";
export type {
  A2AAttribution,
  A2AAuthOutcome,
  A2ACredentialKind,
} from "./core/identity/meshCredentials";
/** Seed areas (#7951): SupraReg seeding consumes through the barrel only. */
export { SEED_AREAS as SUPRASEC_SEED_AREAS } from "./seeds/index";
