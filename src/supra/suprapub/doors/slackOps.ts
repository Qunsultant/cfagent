/**
 * SupraPub Slack dispatch operation (#7884 registry survivor,
 * #8388 corrected homes): the transaction snap dispatch alone
 * is SupraPub — one strict field-level Zod input + output
 * schema generating REST `/api/v2/pub/slack-transaction-snaps`
 * and MCP `pub_slack_transaction_snap` from
 * SUPRAPUB_DOOR_OPERATIONS, executing through the SupraPub
 * snapDoor (no meshDoors, no DO). The pre-trade approval
 * ticket is a SupraExe Declared Door
 * (`slack_send_pre_trade_approval`, #8388); snap/capture/scrape
 * are SupraRSI Browser Declared Doors. Caller-supplied
 * humanApproved is removed — approval state is never
 * caller-asserted.
 *
 * Discipline preserved from the commands: delivery goes only
 * where environment configuration sends it — no operation
 * accepts a webhook URL; the approval ticket only REQUESTS
 * the human decision (approves and executes nothing); the
 * caller's verified identity is required. Output is projected
 * field-by-field: a Slack webhook URL or screenshot payload
 * from the agent result never leaves this door.
 *
 * The snap door loads lazily so the doors barrel stays light
 * for catalogue/OpenAPI generation and tekhub.
 */
import { z } from "zod";
import { SupraPubDoorError } from "./doorError";
import type { SupraPubOperationCaller } from "./sendDoors";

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

type SnapInput = z.infer<typeof SupraPubSlackTransactionSnapInputSchema>;

function requireCaller(
  caller: SupraPubOperationCaller | null | undefined,
): SupraPubOperationCaller {
  if (!caller) {
    throw new SupraPubDoorError(
      401,
      "unauthenticated",
      "Unauthorized: Please log in.",
    );
  }
  return caller;
}

export async function supraPubSlackTransactionSnap(
  env: unknown,
  input: SnapInput,
  caller?: SupraPubOperationCaller | null,
) {
  const who = requireCaller(caller);
  const { dispatchTransactionSnapViaDoor } = await import("./snapDoor");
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
