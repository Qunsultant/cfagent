/**
 * Client for the bootstrap-proposal endpoints (issue 3077, 945 Q3):
 * GET /api/v2/sec/iaaa/bootstrap-proposals, GET /api/v2/sec/iaaa/bootstrap-proposals/current,
 * POST /api/v2/sec/iaaa/bootstrap-proposals/propose|approve|reject|confirm-applied.
 *
 * Nothing client-side decides authorization: every button calls a real
 * endpoint, and a server refusal surfaces as an error instead of a
 * hidden button. The list itself stays in the IAAA_BOOTSTRAP_ADMINS
 * env var: the panel manages proposals/approvals/audit, and an
 * approved change is applied through the secrets channel, then
 * confirmed here — the panel never writes the env var.
 *
 * All calls go through the typed `createPlatformApiClient` client
 * (#7390 slice 7): the path, body and response are typed against the
 * generated OpenAPI spec.
 */

import { platformApiClient } from "./v2/apiClient";

export interface BootstrapProposalInfo {
  proposalId: string;
  status: "proposed" | "approved" | "rejected" | "applied";
  action: "add" | "remove";
  identifier: string;
  reason: string;
  proposer: string;
  /** #6164 (F5) — proposer login resolved server-side, null when no alias exists. */
  proposerLogin?: string | null;
  approver?: string;
  /** #6164 (F5) — approver login resolved server-side, null when no alias exists. */
  approverLogin?: string | null;
  exceptionReason?: string;
  retained?: { internalUserId: string; membershipId: string; login?: string | null };
  correlationId: string;
  createdAtMs: number;
  reviewedAtMs?: number;
  appliedAtMs?: number;
  appliedBy?: string;
  /** #6164 (F5) — applier login resolved server-side, null when no alias exists. */
  appliedByLogin?: string | null;
  applicationNote?: string;
}

export interface BootstrapDivergenceInfo {
  internalUserId: string;
  /** #6164 (F5) — login resolved server-side, null when no alias exists. */
  login?: string | null;
  membershipId: string;
  roles: string[];
  grantedVia: string;
}

export interface BootstrapCurrentInfo {
  entries: string[];
  resolvedInternalUserIds: string[];
  /** #6164 (F5) — logins parallel to resolvedInternalUserIds, null when no alias exists. */
  resolvedLogins?: (string | null)[];
  unresolvedEntries: string[];
  divergence: BootstrapDivergenceInfo[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseProposal(value: unknown): BootstrapProposalInfo {
  if (!isRecord(value)) throw new Error("Bootstrap-proposal response was not an object.");
  const { proposalId, status, action, identifier, reason, proposer, correlationId, createdAtMs } = value;
  if (
    typeof proposalId !== "string" ||
    (status !== "proposed" && status !== "approved" && status !== "rejected" && status !== "applied") ||
    (action !== "add" && action !== "remove") ||
    typeof identifier !== "string" ||
    typeof reason !== "string" ||
    typeof proposer !== "string" ||
    typeof correlationId !== "string" ||
    typeof createdAtMs !== "number"
  ) {
    throw new Error("Bootstrap-proposal response was malformed.");
  }
  return {
    proposalId,
    status,
    action,
    identifier,
    reason,
    proposer,
    ...(typeof value.proposerLogin === "string" ? { proposerLogin: value.proposerLogin } : {}),
    ...(typeof value.approver === "string" ? { approver: value.approver } : {}),
    ...(typeof value.approverLogin === "string" ? { approverLogin: value.approverLogin } : {}),
    ...(typeof value.exceptionReason === "string" ? { exceptionReason: value.exceptionReason } : {}),
    ...(isRecord(value.retained) &&
    typeof value.retained.internalUserId === "string" &&
    typeof value.retained.membershipId === "string"
      ? {
          retained: {
            internalUserId: value.retained.internalUserId,
            membershipId: value.retained.membershipId,
            ...(typeof value.retained.login === "string" ? { login: value.retained.login } : {}),
          },
        }
      : {}),
    correlationId,
    createdAtMs,
    ...(typeof value.reviewedAtMs === "number" ? { reviewedAtMs: value.reviewedAtMs } : {}),
    ...(typeof value.appliedAtMs === "number" ? { appliedAtMs: value.appliedAtMs } : {}),
    ...(typeof value.appliedBy === "string" ? { appliedBy: value.appliedBy } : {}),
    ...(typeof value.appliedByLogin === "string" ? { appliedByLogin: value.appliedByLogin } : {}),
    ...(typeof value.applicationNote === "string" ? { applicationNote: value.applicationNote } : {}),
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
    const message =
      typeof body?.error === "string" && body.error !== "" ? body.error : fallback;
    throw new Error(message);
  }
  const parsed = (data ?? null) as T | null;
  if (!parsed) throw new Error("Bootstrap-proposal response was malformed.");
  return parsed;
}

export async function fetchBootstrapProposals(): Promise<BootstrapProposalInfo[]> {
  const body = await apiTyped<{ proposals?: unknown }>(
    platformApiClient.GET("/api/v2/sec/iaaa/bootstrap-proposals"),
    "Failed to load bootstrap proposals.",
  );
  if (!body || !Array.isArray(body.proposals)) {
    throw new Error("Bootstrap-proposal response was malformed.");
  }
  return body.proposals.map(parseProposal);
}

export async function fetchBootstrapCurrent(): Promise<BootstrapCurrentInfo> {
  const body = await apiTyped<Record<string, unknown>>(
    platformApiClient.GET("/api/v2/sec/iaaa/bootstrap-proposals/current"),
    "Failed to load current bootstrap list.",
  );
  if (
    !body ||
    !Array.isArray(body.entries) ||
    !Array.isArray(body.resolvedInternalUserIds) ||
    !Array.isArray(body.unresolvedEntries) ||
    !Array.isArray(body.divergence)
  ) {
    throw new Error("Bootstrap-current response was malformed.");
  }
  return {
    entries: body.entries as string[],
    resolvedInternalUserIds: body.resolvedInternalUserIds as string[],
    ...(Array.isArray(body.resolvedLogins)
      ? {
          resolvedLogins: (body.resolvedLogins as unknown[]).map((l) =>
            typeof l === "string" ? l : null,
          ),
        }
      : {}),
    unresolvedEntries: body.unresolvedEntries as string[],
    divergence: (body.divergence as BootstrapDivergenceInfo[]).map((d) => ({
      ...d,
      ...(typeof (d as { login?: unknown }).login === "string"
        ? { login: (d as { login: string }).login }
        : {}),
    })),
  };
}

export async function proposeBootstrapChange(
  action: "add" | "remove",
  identifier: string,
  reason: string,
): Promise<BootstrapProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/bootstrap-proposals/propose", {
      body: { action, identifier, reason },
    }),
    "Request to /api/v2/sec/iaaa/bootstrap-proposals/propose failed.",
  );
  return parseProposal(body.proposal);
}

export async function approveBootstrapProposal(
  proposalId: string,
  exceptionReason?: string,
): Promise<BootstrapProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/bootstrap-proposals/approve", {
      body: {
        proposalId,
        ...(exceptionReason !== undefined && exceptionReason !== "" ? { exceptionReason } : {}),
      },
    }),
    "Request to /api/v2/sec/iaaa/bootstrap-proposals/approve failed.",
  );
  return parseProposal(body.proposal);
}

export async function rejectBootstrapProposal(proposalId: string): Promise<BootstrapProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/bootstrap-proposals/reject", { body: { proposalId } }),
    "Request to /api/v2/sec/iaaa/bootstrap-proposals/reject failed.",
  );
  return parseProposal(body.proposal);
}

export async function confirmBootstrapApplied(
  proposalId: string,
  applicationNote?: string,
): Promise<BootstrapProposalInfo> {
  const body = await apiTyped<{ proposal?: unknown }>(
    platformApiClient.POST("/api/v2/sec/iaaa/bootstrap-proposals/confirm-applied", {
      body: {
        proposalId,
        ...(applicationNote !== undefined && applicationNote !== "" ? { applicationNote } : {}),
      },
    }),
    "Request to /api/v2/sec/iaaa/bootstrap-proposals/confirm-applied failed.",
  );
  return parseProposal(body.proposal);
}

export function fmtBootstrapTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
}
