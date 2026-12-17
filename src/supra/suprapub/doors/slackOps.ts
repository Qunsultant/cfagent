/**
 * SupraPub Slack operations (#7884, #7579 registry completion
 * slice A): the precheck approval ticket and the transaction
 * snap as registry operations — one strict field-level Zod
 * input + output schema each, generating REST
 * `/api/v2/pub/slack/*` and MCP `pub_slack_*` from
 * SUPRAPUB_DOOR_OPERATIONS. These replace the hand
 * `IMcpToolCommand` delivery tools
 * `slack_send_pre_trade_approval` /
 * `slack_dispatch_transaction_snap` (deleted, no alias).
 *
 * Discipline preserved from the commands: delivery goes only
 * where environment configuration sends it — no operation
 * accepts a webhook URL; the approval ticket only REQUESTS
 * the human decision (approves and executes nothing); the
 * caller's verified identity is required. Output is projected
 * field-by-field: a Slack webhook URL or screenshot payload
 * from the agent result never leaves this door.
 *
 * The mesh door helpers load lazily so the doors barrel stays
 * light for catalogue/OpenAPI generation and tekhub.
 */
import { z } from "zod";
import { SupraPubDoorError } from "./doorError";
import type { SupraPubDoorCaller } from "./sendDoors";

export const SupraPubSlackPrecheckApprovalInputSchema = z
  .object({
    draft: z
      .object({
        orderId: z.string().min(1),
        symbol: z.string().min(1),
        action: z.enum(["BUY", "SELL", "BUY_TO_COVER", "SELL_SHORT"]),
        quantity: z.number().positive(),
        orderType: z
          .enum(["MARKET", "LIMIT", "STOP", "STOP_LIMIT"])
          .optional(),
        limitPrice: z.number().positive().optional(),
        estimatedPrice: z.union([z.number(), z.string()]).optional(),
        estimatedTotal: z.union([z.number(), z.string()]).optional(),
        commission: z.union([z.number(), z.string()]).optional(),
        proposerDid: z.string().optional(),
        expiresAt: z.string().optional(),
        notes: z.string().optional(),
      })
      .strict(),
    channel: z.string().min(1).optional(),
    threadTs: z.string().min(1).optional(),
  })
  .strict();

export const SupraPubSlackPrecheckApprovalOutputSchema = z
  .object({
    success: z.boolean(),
    orderId: z.string(),
    payload: z.unknown(),
  })
  .strict();

export const SupraPubSlackTransactionSnapInputSchema = z
  .object({
    transaction: z
      .object({
        transactionId: z.string().min(1),
        symbol: z.string().min(1),
        action: z.string().min(1),
        quantity: z.number(),
        status: z.string().min(1),
        price: z.number().optional(),
        orderType: z.string().optional(),
        totalValue: z.number().optional(),
        environment: z.string().optional(),
        accountKey: z.string().optional(),
        commission: z.number().optional(),
        timestamp: z.string().optional(),
        humanApproved: z.boolean().optional(),
        notes: z.string().optional(),
        legs: z
          .array(
            z
              .object({
                action: z.string().min(1),
                symbol: z.string().min(1),
                strike: z.number().optional(),
                expiry: z.string().optional(),
                type: z.string().optional(),
              })
              .strict(),
          )
          .optional(),
      })
      .strict(),
    channel: z.string().min(1).optional(),
    caption: z.string().optional(),
  })
  .strict();

export const SupraPubSlackTransactionSnapOutputSchema = z
  .object({
    success: z.boolean(),
    transactionId: z.string().optional(),
    symbol: z.string().optional(),
    url: z.string().optional(),
    channel: z.string().optional(),
    caption: z.string().optional(),
    error: z.string().optional(),
    timestamp: z.string(),
  })
  .strict();

type PrecheckInput = z.infer<
  typeof SupraPubSlackPrecheckApprovalInputSchema
>;
type SnapInput = z.infer<typeof SupraPubSlackTransactionSnapInputSchema>;

function requireCaller(
  caller: SupraPubDoorCaller | null | undefined,
): SupraPubDoorCaller {
  if (!caller) {
    throw new SupraPubDoorError(
      401,
      "unauthenticated",
      "Unauthorized: Please log in.",
    );
  }
  return caller;
}

export async function supraPubSlackPrecheckApproval(
  env: unknown,
  input: PrecheckInput,
  caller?: SupraPubDoorCaller | null,
) {
  const who = requireCaller(caller);
  const { sendPreTradeApprovalTicketViaDoor: sendPrecheckApprovalTicketViaDoor } = await import(
    "../../../agents/orchestrator/meshDoors"
  );
  const result = await sendPrecheckApprovalTicketViaDoor(
    env as never,
    who.userLogin,
    input,
  );
  return {
    success: result.success,
    orderId: result.orderId,
    payload: result.payload,
  };
}

export async function supraPubSlackTransactionSnap(
  env: unknown,
  input: SnapInput,
  caller?: SupraPubDoorCaller | null,
) {
  const who = requireCaller(caller);
  const { dispatchTransactionSnapViaDoor } = await import(
    "../../../agents/orchestrator/meshDoors"
  );
  const result = await dispatchTransactionSnapViaDoor(
    env as never,
    who.userLogin,
    input,
  );
  // Projected: slackWebhookUrl and screenshotBase64 from the
  // agent result are never returned by this door.
  return {
    success: result.success,
    ...(result.transactionId !== undefined
      ? { transactionId: result.transactionId }
      : {}),
    ...(result.symbol !== undefined ? { symbol: result.symbol } : {}),
    ...(result.url !== undefined ? { url: result.url } : {}),
    ...(result.channel !== undefined ? { channel: result.channel } : {}),
    ...(result.caption !== undefined ? { caption: result.caption } : {}),
    ...(result.error !== undefined ? { error: result.error } : {}),
    timestamp: result.timestamp,
  };
}
