/**
 * SupraTik core — scheduled-callback dispatch guard (#7406).
 *
 * Split by ownership from `src/supra/supratik/core/scheduledCallbackHandlers.ts`:
 * dispatch authorization sequencing and denial auditing are SupraTik's
 * (when a firing may run, and the record when it may not); the callback
 * bodies that consume the decision are product riders and stay with
 * their owners. Authorization facts themselves stay behind SupraSec
 * doors, consumed here, never reimplemented. COO owns SupraTik; CFO is
 * optimizing placement only. Behaviour is verbatim: same precedence,
 * same denial reasons, same audit payload, schedule preserved on denial.
 *
 * Patterns: GoF Chain of Responsibility (identity -> broker -> owner /
 * service membership, first denial short-circuits); SOLID Single
 * Responsibility + Open/Closed (new denial reasons extend the chain
 * without touching product bodies) + Dependency Inversion (host surface
 * arrives via the ScheduledCallbacksDeps port); GRASP Controller +
 * Information Expert (the dispatch decision lives with the capability
 * that owns firing) and Protected Variations (SupraSec door changes do
 * not ripple into rider bodies).
 */
import {
  enforceBrokerDispatch,
  enforceServiceDispatch,
  resolveDispatchCandidate,
  type DispatchDenialReason,
} from "@supra/sec/authz/serviceDispatch";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { enforceOwnerDispatch } from "@supra/sec/authz/runRevocationGate";
import { wiredAliasKv } from "@supra/sec";
import { lookupInternalUserIdByLogin } from "@supra/sec/identity/iaaaMigration";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ScheduledCallbacksDeps } from "../ports/scheduledCallbackDeps";

/**
 * #2331 slice 2: one dispatch decision for every schedule callback.
 * Resolution preserves each callback's existing precedence (the caller
 * passes its already-resolved login); the broker check runs before the
 * membership check, so brokerage-attached work denies as
 * BROKER_REQUIRED even for an unprovisioned service identity. A denied
 * dispatch never runs: the caller audits and returns, and the schedule
 * is preserved (unlike the unowned case, which removes the schedule),
 * so a provisioned-later retry still fires.
 */
export type CallbackDispatch =
  | { allowed: true; kind: "owner" | "service"; login: string }
  | { denied: true; reason: DispatchDenialReason; detail?: string };

export async function resolveCallbackDispatch(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  candidate: string | undefined,
  needsBroker: boolean,
): Promise<CallbackDispatch> {
  void execution;
  void universal;
  const serviceLogin = getServiceUserLogin(deps.env);
  const identity = resolveDispatchCandidate(candidate, serviceLogin);
  if ("denied" in identity) return identity;
  const broker = enforceBrokerDispatch(identity.kind, needsBroker);
  if ("denied" in broker) return broker;
  if (identity.kind === "owner") {
    // #3154 (Q6): revocation-mid-run consumer — an owner firing
    // re-checks live membership at dispatch, mirroring the service
    // tier's membership check. The resolver is the iaaa-alias login
    // lookup over the D1 alias kv; an unresolvable login, a missing
    // store, or a lookup failure preserves pre-existing behavior
    // (allow, logged inside enforceOwnerDispatch) — see
    // runRevocationGate.ts. A denial audits via auditCallbackDenial
    // at the call sites and preserves the schedule.
    const owner = await enforceOwnerDispatch({
      store: deps.serviceMembershipStore,
      resolveInternalUserId:
        deps.resolveOwnerInternalUserId ??
        ((login) => lookupInternalUserIdByLogin(wiredAliasKv(deps.env), login)),
      login: identity.login,
      nowMs: Date.now(),
    });
    if ("denied" in owner) {
      // Issue #6160 — the reason comes from the gate: REVOKED only
      // for a genuinely revoked record, EXPIRED for expired bindings.
      return { denied: true, reason: owner.reason, detail: owner.detail };
    }
    return { allowed: true, kind: "owner", login: identity.login };
  }
  const store = deps.serviceMembershipStore;
  const decision = store
    ? await enforceServiceDispatch(store, {
        serviceLogin: serviceLogin ?? identity.login,
        tier: "platform",
        nowMs: Date.now(),
      })
    : {
        denied: true as const,
        reason: "SERVICE_NOT_PROVISIONED" as const,
        detail: "no membership store on the callback context",
      };
  if ("denied" in decision) return decision;
  return { allowed: true, kind: "service", login: identity.login };
}

export function auditCallbackDenial(
  // #6983: the composed pair leads every handler signature (see resolveCallbackDispatch).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledCallbacksDeps,
  callback: string,
  decision: { reason: DispatchDenialReason; detail?: string },
): void {
  void execution;
  void universal;
  // A denial that names only its code is not diagnosable from the audit
  // trail: the operator sees "schedule.dispatch_denied" with nothing to act
  // on. Each reason carries the action that clears it, recorded here and
  // rendered by the schedules audit trail.
  const action: Record<DispatchDenialReason, string> = {
    NO_IDENTITY:
      "Recreate the schedule from an authenticated session so it carries a real owner login.",
    SHARED_ADDRESS:
      "The schedule resolved an instance address, not a user. Recreate it from an authenticated session.",
    SERVICE_NOT_CONFIGURED:
      "Run the schedule as its owner, or configure SERVICE_USER_LOGIN for unattended work.",
    SERVICE_NOT_PROVISIONED:
      "Provision the service identity with a live platform membership, or run the schedule as its owner.",
    SERVICE_TENANT_MISMATCH:
      "The service identity is bound to another tenant. Recreate the schedule under this tenant's identity.",
    BROKER_REQUIRED:
      "Attach the schedule to an owner identity: brokerage work never runs under the service identity.",
    OWNER_MEMBERSHIP_REVOKED:
      "The owner's membership is revoked. Restore the membership, then resume the schedule.",
    OWNER_MEMBERSHIP_EXPIRED:
      "The owner's membership expired (no live binding). Renew the membership, then resume the schedule.",
    PDP_DENIED:
      "The owner lacks task:create in this tenant. Grant the permission, then resume the schedule.",
  };
  deps.audit?.("schedule.dispatch_denied", "orchestrator", {
    callback,
    reason: decision.reason,
    action: action[decision.reason],
    ...(decision.detail ? { detail: decision.detail } : {}),
  });
}
