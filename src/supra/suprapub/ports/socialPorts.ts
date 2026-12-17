/**
 * SupraPub social ports (#7579 slice 4, SW-60): the minimal surfaces
 * the social channel adapters depend on. The platform transport is
 * injected (tests use a fake; production supplies the fetch
 * transport), and the draft/approval stores stay with their owners
 * (agent-resident remainder, slice 5) behind these port shapes —
 * SupraPub never imports the agent home.
 */
import type { SocialDraft } from "../core/socialDraft";

export interface SocialTransportResponse {
  status: number;
  body: unknown;
}

/** Minimal transport surface: one POST. Tests inject a fake; no global fetch. */
export interface SocialTransport {
  post(
    url: string,
    headers: Record<string, string>,
    body: string,
  ): Promise<SocialTransportResponse>;
}

/**
 * Read half of the social draft ledger the approval-card delivery
 * needs. The full ledger (put/list, idempotent create) stays with
 * its store owner; this port is the delivery-facing shape only.
 */
export interface SocialDraftStorePort {
  getDraft(
    date: string,
    channel: string,
  ): SocialDraft | undefined | Promise<SocialDraft | undefined>;
}

/** One pending-approval record, as the delivery pass reads/marks it. */
export interface PendingApprovalRecord {
  date: string;
  channel: string;
  draftId: string;
  requestedAtMs: number;
  /** draftId a Slack approval card was last delivered for (idempotency). */
  deliveredDraftId?: string;
}

/**
 * Pending-approval store half the delivery pass needs: list the
 * pending records for a date and mark one delivered. Approval
 * decisions (approve/reject/clear) stay with the store owner.
 */
export interface PendingApprovalStorePort {
  listPending(
    date: string,
  ): PendingApprovalRecord[] | Promise<PendingApprovalRecord[]>;
  recordPending(approval: PendingApprovalRecord): void | Promise<void>;
}
