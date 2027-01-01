/**
 * SupraTap slice D — platform context as validated claims.
 *
 * Cross-hub communication is protocol-only: SupraTap never imports
 * another capability's context object, composer, or types. The entry
 * boundary (SupraWho identity, SupraSec authorization) resolves and
 * validates identity once; what travels with each generated API/MCP
 * operation call is this versioned, schema-validated claims set.
 * The receiving gateway revalidates authorization at point of use.
 *
 * Run state (run/job/chain/schedule/trigger/trace identifiers) is
 * NOT claims: it rides as operation parameters and run records.
 * Credentials are never claims: only a credential *reference* that
 * SupraSec resolves at the point of use.
 */
import { z } from "zod";

export const validatedClaimsSchema = z
  .object({
    version: z.literal(1),
    tenantId: z.string().min(1),
    workspaceId: z.string().min(1).optional(),
    principalId: z.string().min(1),
    principalType: z.string().min(1),
    persona: z.string().min(1).optional(),
    actingLogin: z.string().min(1).optional(),
    delegationId: z.string().min(1).optional(),
    serviceId: z.string().min(1).optional(),
    policyVersion: z.string().min(1).optional(),
    sessionId: z.string().min(1).optional(),
    environment: z
      .object({
        platformId: z.string().min(1).optional(),
        name: z.string().min(1),
        modes: z.record(z.string(), z.string()).optional(),
      })
      .strict(),
    /** Broker selection: identity, mode, asset/account type, account reference. */
    broker: z
      .object({
        brokerId: z.string().min(1),
        mode: z.enum(["paper", "live"]),
        assetType: z.string().min(1),
        accountType: z.string().min(1),
        accountRef: z.string().min(1),
      })
      .strict()
      .optional(),
    /** Data-provider selection, independent of broker identity. */
    providerId: z.string().min(1).optional(),
    deliveryChannelId: z.string().min(1).optional(),
    /** SupraSec credential reference only — never a secret value. */
    credentialRef: z.string().min(1).optional(),
    issuedAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime().optional(),
  })
  .strict();

export type ValidatedClaims = z.infer<typeof validatedClaimsSchema>;

export class ValidatedClaimsError extends Error {
  readonly code = "FAILURE_SUPRATAP_CLAIMS_INVALID";
  constructor(message: string) {
    super(`FAILURE_SUPRATAP_CLAIMS_INVALID: ${message}`);
    this.name = "ValidatedClaimsError";
  }
}

/**
 * Parse and validate claims fail-closed: unknown fields, missing
 * identity, unsupported version, or an expired claims set refuse by
 * name before any operation is invoked. `now` is injectable so the
 * expiry verdict is deterministic under test.
 */
export function parseValidatedClaims(
  input: unknown,
  now: Date = new Date(),
): ValidatedClaims {
  const parsed = validatedClaimsSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidatedClaimsError(
      parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "claims"}: ${issue.message}`)
        .join("; "),
    );
  }
  const claims = parsed.data;
  if (claims.expiresAt && Date.parse(claims.expiresAt) <= now.getTime()) {
    throw new ValidatedClaimsError(`claims expired at ${claims.expiresAt}`);
  }
  if (
    claims.issuedAt &&
    claims.expiresAt &&
    Date.parse(claims.issuedAt) > Date.parse(claims.expiresAt)
  ) {
    throw new ValidatedClaimsError("issuedAt is after expiresAt");
  }
  return Object.freeze(claims);
}

/**
 * Structural shape of a caller-resolved stable context. Declared
 * here, in SupraTap's own port home, so converting it to claims
 * needs no import of the composing capability (SupraSet) or the
 * identity capability (SupraSec/SupraWho). This is the migration
 * bridge: callers that still hold a composed context hand SupraTap
 * claims; the composed object itself never crosses the boundary.
 */
export interface StableContextShape {
  version: number;
  identity: {
    tenantId: string;
    workspaceId?: string;
    principalId: string;
    principalType: string;
    userLogin?: string;
    persona?: string;
    actingLogin?: string;
    delegationId?: string;
    serviceId?: string;
    policyVersion?: string;
    sessionId?: string;
  };
  environment: {
    platformId?: string;
    name: string;
    modes?: Record<string, string>;
  };
  brokers: ReadonlyArray<{
    brokerId: string;
    mode: "paper" | "live";
    assetType: string;
    accountType: string;
    accountId: string;
  }>;
  providers: ReadonlyArray<{ providerId: string }>;
  delivery: {
    channels: ReadonlyArray<{ channelId: string; target?: string }>;
  };
}

export function validatedClaimsFromContext(
  context: StableContextShape,
  selection: { providerId?: string; brokerId?: string } = {},
): ValidatedClaims {
  if (context.version !== 1) {
    throw new ValidatedClaimsError(
      `unsupported context version ${context.version}`,
    );
  }
  const broker = selection.brokerId
    ? context.brokers.find((b) => b.brokerId === selection.brokerId)
    : context.brokers[0];
  if (selection.brokerId && !broker) {
    throw new ValidatedClaimsError(
      `broker ${selection.brokerId} is not in the validated selection`,
    );
  }
  const providerId = selection.providerId ?? context.providers[0]?.providerId;
  if (
    selection.providerId &&
    context.providers.length > 0 &&
    !context.providers.some((p) => p.providerId === selection.providerId)
  ) {
    throw new ValidatedClaimsError(
      `provider ${selection.providerId} is not in the validated selection`,
    );
  }
  return parseValidatedClaims({
    version: 1,
    tenantId: context.identity.tenantId,
    workspaceId: context.identity.workspaceId,
    principalId: context.identity.principalId,
    principalType: context.identity.principalType,
    persona: context.identity.persona,
    actingLogin: context.identity.actingLogin ?? context.identity.userLogin,
    delegationId: context.identity.delegationId,
    serviceId: context.identity.serviceId,
    policyVersion: context.identity.policyVersion,
    sessionId: context.identity.sessionId,
    environment: context.environment,
    broker: broker
      ? {
          brokerId: broker.brokerId,
          mode: broker.mode,
          assetType: broker.assetType,
          accountType: broker.accountType,
          accountRef: broker.accountId,
        }
      : undefined,
    providerId,
    deliveryChannelId: context.delivery.channels[0]?.channelId,
  });
}
