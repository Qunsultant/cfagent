/**
 * SupraPub send-channel Strategy port (#8831, parent #7579):
 * `pub_send` dispatch is one strategy per channel behind this
 * port, resolved through one dispatch map — never a hand
 * Slack/email/webhook/social if/else chain in the door. A new
 * channel registers its strategy here and in
 * core/channels.ts (SUPRAPUB_CHANNELS); the dispatch builder
 * refuses a duplicate or missing channel by name, so an
 * unregistered channel cannot silently fall through.
 *
 * A strategy only prepares the send (destination resolution,
 * recipient validation, transport binding) or refuses it
 * explicitly (`not_configured` / `failed`) BEFORE any claim is
 * made. Claiming, recording, and retry stay in the one
 * `deliverOnce` contract (core/deliver.ts) — strategies never
 * claim, record, or fork the delivery discipline.
 */
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { SUPRAPUB_CHANNELS, type SupraPubChannel } from "../core/channels";

/** Prepared send, or an explicit pre-claim refusal. */
export type SendChannelPreparation =
  | {
      kind: "send";
      /** Resolved destination the claim is scoped to, when any. */
      destination?: string;
      send: () => Promise<{ ok: boolean; error?: string }>;
    }
  | {
      kind: "refused";
      status: "not_configured" | "failed";
      error: string;
    };

/** One channel's send preparation (Strategy). */
export interface SendChannelStrategy<Context> {
  readonly channel: SupraPubChannel;
  prepare(context: Context): Promise<SendChannelPreparation>;
}

/**
 * Build the one dispatch map from the channel strategies.
 * Fails closed at load: a duplicate channel, or a channel in
 * SUPRAPUB_CHANNELS with no strategy, is a named error — the
 * door can never dispatch to a missing strategy.
 */
export function createSendChannelDispatch<Context>(
  strategies: readonly SendChannelStrategy<Context>[],
): ReadonlyMap<SupraPubChannel, SendChannelStrategy<Context>> {
  const dispatch = new Map<SupraPubChannel, SendChannelStrategy<Context>>();
  for (const strategy of strategies) {
    if (dispatch.has(strategy.channel)) {
      throw new BusinessError(
        `suprapub send dispatch: duplicate strategy for channel "${strategy.channel}"`,
      );
    }
    dispatch.set(strategy.channel, strategy);
  }
  for (const channel of SUPRAPUB_CHANNELS) {
    if (!dispatch.has(channel)) {
      throw new BusinessError(
        `suprapub send dispatch: no strategy registered for channel "${channel}"`,
      );
    }
  }
  return dispatch;
}

/** Resolve one channel's strategy; missing is a named refusal. */
export function resolveSendChannelStrategy<Context>(
  dispatch: ReadonlyMap<SupraPubChannel, SendChannelStrategy<Context>>,
  channel: SupraPubChannel,
): SendChannelStrategy<Context> {
  const strategy = dispatch.get(channel);
  if (!strategy) {
    throw new BusinessError(
      `suprapub send dispatch: no strategy registered for channel "${channel}"`,
    );
  }
  return strategy;
}
