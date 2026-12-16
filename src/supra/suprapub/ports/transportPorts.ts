/**
 * SupraPub transport port (#7579 slice 2, SW-60): every channel is an
 * adapter behind this one port. Core claims through the suppressor
 * before invoking `send`; adapters never claim, record, or fork the
 * delivery contract.
 */
import type { SupraPubChannel } from "../core/channels";

/** The outcome every transport send reports, per invocation. */
export interface DeliverySendResult {
  ok: boolean;
  error?: string;
  /** Platform post id when the channel mints one (social, #7579 slice 4). */
  platformPostId?: string;
}

/**
 * One channel transport. `Payload` is the channel adapter's own
 * delivery shape (Slack message, webhook dispatch, …); the port
 * fixes only the invocation discipline.
 */
export interface DeliveryTransportPort<Payload> {
  readonly channel: SupraPubChannel;
  send(payload: Payload): Promise<DeliverySendResult>;
}
