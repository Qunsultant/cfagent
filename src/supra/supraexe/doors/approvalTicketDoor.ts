/**
 * SupraExe approval-ticket door — moved from
 * src/supra/supraflo/core/pipelineGatewayOperations.ts Batch C (#2351) into its
 * SupraExe home (#8388, with the trading family; OpsHub-owned,
 * CBO extraction coordinated). Posting the pre-trade HITL ticket
 * is execution-gate surface, not delivery: SupraExe owns it.
 * The door only REQUESTS the human decision — it approves
 * nothing and executes nothing. The proposer DID is derived
 * server-side from the acting login (getUserDid, the
 * decide_trade_approval authorizer precedent) — never a
 * caller-supplied field (#8388 identity fix). GoF Command
 * (Declared Door) + Adapter seam; SRP: ticket posting only.
 * No webhookUrl:
 * delivery targets are env configuration only.
 */
import type { Env, PreTradeApprovalDraft } from "../../../types";
import { getUserDid } from "../../../agents/did";
import { requireActingLogin } from "@supra/via/door-identity";

export interface SlackApprovalTicketGatewayStub {
  sendPreTradeApprovalTicket(
    draft: PreTradeApprovalDraft,
    options: { channel?: string; threadTs?: string },
  ): Promise<{ success: boolean; payload: unknown; orderId: string }>;
}

export function getSlackApprovalTicketDoor(
  env: Env,
): SlackApprovalTicketGatewayStub {
  // #8143: Worker executor — SlackAgent DO retired, no binding.
  const load = async () =>
    (await import("../../suprapub/doors/slackA2aDispatch")).createSlackWorkerExecutor(env);
  return {
    sendPreTradeApprovalTicket: async (draft, options) =>
      (await load()).sendPreTradeApprovalTicket(draft, options),
  };
}

/**
 * The door-local approval-draft shape: the PreTradeApprovalDraft
 * fields a chat caller may supply. No proposerDid (derived
 * server-side) and no channel (a door option, as on the A2A
 * door). The door builds the draft field-by-field, so no extra
 * caller field travels.
 */
export interface PreTradeApprovalDraftDoorInput {
  orderId: string;
  symbol: string;
  action: "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
  quantity: number;
  orderType?: "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";
  limitPrice?: number;
  estimatedPrice?: number | string;
  estimatedTotal?: number | string;
  commission?: number | string;
  expiresAt?: string;
  notes?: string;
}

function buildPreTradeApprovalDraft(
  input: PreTradeApprovalDraftDoorInput,
  proposerDid: string,
): PreTradeApprovalDraft {
  const draft: PreTradeApprovalDraft = {
    orderId: input.orderId,
    symbol: input.symbol,
    action: input.action,
    quantity: input.quantity,
    proposerDid,
  };
  if (input.orderType !== undefined) draft.orderType = input.orderType;
  if (input.limitPrice !== undefined) draft.limitPrice = input.limitPrice;
  if (input.estimatedPrice !== undefined) draft.estimatedPrice = input.estimatedPrice;
  if (input.estimatedTotal !== undefined) draft.estimatedTotal = input.estimatedTotal;
  if (input.commission !== undefined) draft.commission = input.commission;
  if (input.expiresAt !== undefined) draft.expiresAt = input.expiresAt;
  if (input.notes !== undefined) draft.notes = input.notes;
  return draft;
}

/** The approval-ticket service result, as SlackAgent returns it. */
export interface PreTradeApprovalTicketGatewayResult {
  success: boolean;
  payload: unknown;
  orderId: string;
}

/**
 * Post a pre-trade approval ticket (the strict HITL gate card)
 * to the configured Slack destination through SlackAgent. This
 * door only REQUESTS the human decision: it approves nothing
 * and executes nothing — the trade stays blocked until a human
 * authorizes it through the ticket's own flow. The service
 * result propagates verbatim.
 */
export async function sendPreTradeApprovalTicketViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  input: { draft: PreTradeApprovalDraftDoorInput; channel?: string; threadTs?: string },
): Promise<PreTradeApprovalTicketGatewayResult> {
  const login = requireActingLogin(actingLogin);
  const door = getSlackApprovalTicketDoor(env);
  const options: { channel?: string; threadTs?: string } = {};
  if (input.channel !== undefined) options.channel = input.channel;
  if (input.threadTs !== undefined) options.threadTs = input.threadTs;
  return door.sendPreTradeApprovalTicket(
    buildPreTradeApprovalDraft(input.draft, getUserDid(login)),
    options,
  );
}
