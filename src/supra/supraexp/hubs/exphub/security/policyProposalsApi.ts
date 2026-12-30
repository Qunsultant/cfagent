/**
 * Client for the PAP policy-proposal endpoints (issue #2838):
 * GET /api/v2/sec/iaaa/policy-proposals, GET /api/v2/sec/iaaa/policy-proposals/active,
 * POST /api/v2/sec/iaaa/policy-proposals/propose|approve|reject|promote|preview.
 *
 * Roles and permissions here are never declared: the panel renders
 * whatever the server's active snapshot carries (its roles and its
 * permission list), and the server validates every submitted
 * snapshot against ALL_ROLES via parsePolicySnapshot(). Nothing
 * client-side decides authorization.
 *
 * All calls go through the typed `createPlatformApiClient` client
 * (#7390 slice 7): the path, body and response are typed against the
 * generated OpenAPI spec.
 */

import { platformApiClient } from "../../../../../client/v2/apiClient";

export interface PolicySnapshotInfo {
  version: string;
  permissions: string[];
  roleGrants: Record<string, string[]>;
}

export interface PolicyProposalInfo {
  proposalId: string;
  status: "proposed" | "approved" | "rejected" | "promoted";
  proposer: string;
  /** #6164 (F10) — proposer login resolved server-side, null when no alias exists. */
  proposerLogin?: string | null;
  approver?: string;
  /** #6164 (F10) — approver login resolved server-side, null when no alias exists. */
  approverLogin?: string | null;
  exceptionReason?: string;
  proposedSnapshot: PolicySnapshotInfo;
  beforeRef: string;
  afterRef: string;
  tenantScope: string;
  correlationId: string;
  createdAtMs: number;
  reviewedAtMs?: number;
  promotedAtMs?: number;
}

export interface PolicyGrantChange {
  role: string;
  permission: string;
  change: "added" | "removed";
}

export interface PolicyDecisionChange {
  role: string;
  permission: string;
  before: string;
  after: string;
  changed: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSnapshot(value: unknown): PolicySnapshotInfo {
  if (!isRecord(value)) throw new Error("Policy response was not an object.");
  if (typeof value.version !== "string" || !Array.isArray(value.permissions)) {
    throw new Error("Policy response was malformed.");
  }
  if (!isRecord(value.roleGrants)) throw new Error("Policy response was malformed.");
  const roleGrants: Record<string, string[]> = {};
  for (const [role, grants] of Object.entries(value.roleGrants)) {
    if (!Array.isArray(grants) || grants.some((g) => typeof g !== "string")) {
      throw new Error("Policy response was malformed.");
    }
    roleGrants[role] = grants as string[];
  }
  return {
    version: value.version,
    permissions: value.permissions as string[],
    roleGrants,
  };
}

function parseProposal(value: unknown): PolicyProposalInfo {
  if (!isRecord(value)) throw new Error("Policy-proposal response was not an object.");
  const {
    proposalId,
    status,
    proposer,
    beforeRef,
    afterRef,
    tenantScope,
    correlationId,
    createdAtMs,
  } = value;
  if (
    typeof proposalId !== "string" ||
    (status !== "proposed" &&
      status !== "approved" &&
      status !== "rejected" &&
      status !== "promoted") ||
    typeof proposer !== "string" ||
    typeof beforeRef !== "string" ||
    typeof afterRef !== "string" ||
    typeof tenantScope !== "string" ||
    typeof correlationId !== "string" ||
    typeof createdAtMs !== "number"
  ) {
    throw new Error("Policy-proposal response was malformed.");
  }
  return {
    proposalId,
    status,
    proposer,
    ...(typeof value.proposerLogin === "string" ? { proposerLogin: value.proposerLogin } : {}),
    ...(typeof value.approver === "string" ? { approver: value.approver } : {}),
    ...(typeof value.approverLogin === "string" ? { approverLogin: value.approverLogin } : {}),
    ...(typeof value.exceptionReason === "string"
      ? { exceptionReason: value.exceptionReason }
      : {}),
    proposedSnapshot: parseSnapshot(value.proposedSnapshot),
    beforeRef,
    afterRef,
    tenantScope,
    correlationId,
    createdAtMs,
    ...(typeof value.reviewedAtMs === "number" ? { reviewedAtMs: value.reviewedAtMs } : {}),
    ...(typeof value.promotedAtMs === "number" ? { promotedAtMs: value.promotedAtMs } : {}),
  };
}

/**
 * #7390 slice 7 — typed-call helper: the request goes through
 * `createPlatformApiClient`; a failure throws the service's error
 * message, or the call-site fallback when the body carries none.
 * A malformed (empty) body throws, as the old postJson did.
 */
async function apiTyped<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
  fallback: string,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) {
    const body = error as { error?: unknown } | undefined;
    const message = typeof body?.error === "string" && body.error !== "" ? body.error : fallback;
    throw new Error(message);
  }
  const parsed = (data ?? null) as T | null;
  if (!parsed) throw new Error("Policy-proposal response was malformed.");
  return parsed;
}

export async function fetchPolicyProposals(): Promise<PolicyProposalInfo[]> {
  const body = await apiTyped<{ proposals?: unknown }>(
    platformApiClient.GET("/api/v2/sec/iaaa/policy-proposals"),
    "Failed to load policy proposals.",
  );
  if (!body || !Array.isArray(body.proposals)) {
    throw new Error("Policy-proposal response was malformed.");
  }
  return body.proposals.map(parseProposal);
}

export async function fetchActivePolicy(): Promise<{
  active: PolicySnapshotInfo;
  source: string;
}> {
  const body = await apiTyped<{ active?: unknown; source?: unknown }>(
    platformApiClient.GET("/api/v2/sec/iaaa/policy-proposals/active"),
    "Failed to load active policy.",
  );
  if (!body) throw new Error("Policy response was malformed.");
  return {
    active: parseSnapshot(body.active),
    source: typeof body.source === "string" ? body.source : "unknown",
  };
}

export async function proposePolicy(snapshot: PolicySnapshotInfo): Promise<PolicyProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/policy-proposals/propose", {
      body: { snapshot: { ...snapshot } },
    }),
    "Request to /api/v2/sec/iaaa/policy-proposals/propose failed.",
  );
  return parseProposal(body.proposal);
}

export async function approvePolicyProposal(
  proposalId: string,
  exceptionReason?: string,
): Promise<PolicyProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/policy-proposals/approve", {
      body: {
        proposalId,
        ...(exceptionReason !== undefined && exceptionReason !== "" ? { exceptionReason } : {}),
      },
    }),
    "Request to /api/v2/sec/iaaa/policy-proposals/approve failed.",
  );
  return parseProposal(body.proposal);
}

export async function rejectPolicyProposal(proposalId: string): Promise<PolicyProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/policy-proposals/reject", { body: { proposalId } }),
    "Request to /api/v2/sec/iaaa/policy-proposals/reject failed.",
  );
  return parseProposal(body.proposal);
}

export async function promotePolicyProposal(proposalId: string): Promise<PolicyProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/policy-proposals/promote", { body: { proposalId } }),
    "Request to /api/v2/sec/iaaa/policy-proposals/promote failed.",
  );
  return parseProposal(body.proposal);
}

export async function previewPolicy(snapshot: PolicySnapshotInfo): Promise<{
  beforeRef: string;
  afterRef: string;
  diff: PolicyGrantChange[];
  changedDecisions: PolicyDecisionChange[];
}> {
  const body = await apiTyped<Record<string, unknown>>(
    platformApiClient.POST("/api/v2/sec/iaaa/policy-proposals/preview", {
      body: { snapshot: { ...snapshot } },
    }),
    "Request to /api/v2/sec/iaaa/policy-proposals/preview failed.",
  );
  if (
    typeof body.beforeRef !== "string" ||
    typeof body.afterRef !== "string" ||
    !Array.isArray(body.diff) ||
    !Array.isArray(body.changedDecisions)
  ) {
    throw new Error("Policy preview response was malformed.");
  }
  return {
    beforeRef: body.beforeRef,
    afterRef: body.afterRef,
    diff: body.diff as PolicyGrantChange[],
    changedDecisions: body.changedDecisions as PolicyDecisionChange[],
  };
}

export function fmtPolicyTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
}
