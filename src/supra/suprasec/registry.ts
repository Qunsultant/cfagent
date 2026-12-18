/**
 * SupraSec family registry (#7666 slice 1) — the one list of the
 * security capability's families, their home folders, and the move
 * slice that lands each family in this home.
 *
 * SupraSec is deterministic only (owner directive 2026-12-13): no
 * agent classes, no Durable Objects, no SessionQuota, no chat/turn
 * logic ever lands here. Anything agentic is thinned to nothing and
 * retired in place, superseded by deterministic SupraSec operations, never moved in. The census pin
 * (tests/suprasec_home_7666.test.ts) proves this registry against
 * the folders on disk and greps the home for agentic remnants.
 *
 * A family is "landed" when its first occupants live in the home;
 * "planned" families name the slice that moves them (sequenced
 * family slices, discuss after each PR). Occupants list the files
 * that live in the family folder today — the registry is updated in
 * the same PR that moves a file in, never ahead of it.
 */

export type SupraSecFamilyStatus = "landed" | "planned";

export interface SupraSecFamily {
  /** Family name, as named in the #7666 move plan. */
  family: string;
  /** Folder under src/supra/suprasec/. */
  folder: string;
  /** Move slice that lands (or landed) this family. */
  slice: number;
  status: SupraSecFamilyStatus;
  /** Files living in the folder today, relative to the folder. */
  occupants: readonly string[];
}

export const SUPRASEC_FAMILIES: readonly SupraSecFamily[] = [
  {
    family: "identity",
    folder: "core/identity",
    slice: 2,
    status: "landed",
    occupants: ["apiKeys.ts", "appleClientSecret.ts", "authOutcome.ts", "backgroundAttribution.ts", "brokerTokenRejection.ts", "emailPrincipals.ts", "etradeOAuth.ts", "etradeTokenCache.ts", "githubOAuth.ts", "iaaaLogin.ts", "iaaaLoginKey.ts", "iaaaMigration.ts", "iaaaStaleCleanup.ts", "ibkrOAuth.ts", "identityBinding.ts", "identityDisplay.ts", "idpAttributes.ts", "idpProfileAccess.ts", "oauth2Core.ts", "oauthClient.ts", "oidcProvider.ts", "payerWalletIdentity.ts", "providers.ts", "publicOAuth.ts", "returnTarget.ts", "serviceIdentity.ts", "serviceTokens.ts"],
  },
  {
    family: "sessions",
    folder: "core/sessions",
    slice: 2,
    status: "landed",
    occupants: ["iaaaEnforcement.ts", "iaaaLoggedInUsers.ts", "iaaaSessionActivity.ts", "iaaaSessionRegistry.ts", "session.ts", "sessionCache.ts", "sessionCap.ts", "sessionPolicy.ts", "sessionRotation.ts"],
  },
  {
    family: "membership",
    folder: "core/membership",
    slice: 2,
    status: "landed",
    occupants: ["bootstrapProposals.ts", "grantProposals.ts", "grantRules.ts", "iaaaAccessRequests.ts", "iaaaAutoProvision.ts", "iaaaBootstrap.ts", "iaaaLifecycleWiring.ts", "iaaaMembershipStore.ts", "lifecycle.ts", "roleGrants.ts", "storeOperatorMigration.ts", "tenantQueueMapping.ts"],
  },
  {
    family: "authz",
    folder: "core/authz",
    slice: 2,
    status: "landed",
    occupants: ["agentAccess.ts", "authorization.ts", "delegation.ts", "iaaaGates.ts", "iaaaPdpSeam.ts", "iaaaPermissionDenialStore.ts", "mcpPermissionPorts.ts", "obligations.ts", "pepGateway.ts", "permissionDenials.ts", "policyProposals.ts", "revocationTargets.ts", "runRevocationGate.ts", "serviceDispatch.ts", "stepUpActions.ts", "storeOperatorGate.ts"],
  },
  {
    family: "audit",
    folder: "core/audit",
    slice: 2,
    status: "landed",
    occupants: ["attributionEnvelope.ts", "auditChain.ts", "iaaaAudit.ts", "iaaaAuditStore.ts", "iaaaAuthAudit.ts", "storageRetention.ts"],
  },
  {
    family: "throttle",
    folder: "core/throttle",
    slice: 2,
    status: "landed",
    occupants: ["csrf.deprecated.ts", "outboundRateLimiter.ts", "promptInjectionSanitize.ts", "rateLimiter.ts", "sessionQuotaResilience.ts", "userRequestQuota.ts", "webhookReplay.ts", "webhookSecurity.ts"],
  },
  {
    family: "crypto",
    folder: "core/crypto",
    slice: 2,
    status: "landed",
    occupants: ["fieldEncryption.ts", "tokenService.ts"],
  },
  {
    family: "doors",
    folder: "doors",
    slice: 2,
    status: "landed",
    occupants: ["apiRequestContext.ts", "auth.ts", "callerCarrier.ts", "authHandlers.ts", "authPublicRoutes.ts", "callerMiddleware.ts", "commercialExecutionContext.ts", "delegations.ts", "doRoutePlatformContext.ts", "executionContext.ts", "iaaaAdminOverview.ts", "iaaaGithubEndToEnd.ts", "iaaaRoutes.ts", "identityRoutes.ts", "mcpToolContext.ts", "oauthRoutes.ts", "operationHandlers.ts", "operations.ts", "platformContext.ts", "platformContextInvalidate.ts", "platformUsers.ts", "resolveApiCaller.ts", "sechubClient.ts", "routeOperations.ts", "securitySettingsRoutes.ts", "serviceUser.ts", "staticAssets.ts", "workerErrorBoundary.ts"],
  },
  {
    family: "ports",
    folder: "ports",
    slice: 2,
    status: "landed",
    occupants: ["envPort.ts", "kvResilience.ts", "pdpPorts.ts"],
  },
  {
    family: "adapters",
    folder: "adapters",
    slice: 2,
    status: "landed",
    occupants: ["d1AliasKv.ts", "d1GenesisMarkerKv.ts", "envAdapter.ts"],
  },
  {
    family: "config",
    folder: "config",
    slice: 2,
    status: "landed",
    occupants: ["idpProfileConfig.ts", "sessionLimits.ts"],
  },
  {
    family: "data",
    folder: "data",
    slice: 3,
    status: "landed",
    occupants: ["drizzleSchema.ts"],
  },
  {
    family: "seeds",
    folder: "seeds",
    slice: 2,
    status: "planned",
    occupants: [],
  },
];

/** Look up one family by its folder; undefined when unregistered. */
export function suprasecFamily(
  folder: string,
): SupraSecFamily | undefined {
  return SUPRASEC_FAMILIES.find((entry) => entry.folder === folder);
}
