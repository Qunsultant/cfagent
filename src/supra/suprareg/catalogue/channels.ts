/** Issue #7743 — catalogue: channel picker. */
import { picker, type PickerEntry } from "./types";

export const CHANNELS: readonly PickerEntry[] = [
  picker("channel", "email", "Email", "Delivery by email.", "delivery", 1),
  picker("channel", "slack", "Slack", "Delivery to a Slack channel.", "delivery", 2),
  picker("channel", "webhook", "Webhook", "Delivery to a webhook URL.", "delivery", 3),
  picker("channel", "chat", "Chat", "Delivery in chat.", "delivery", 4),
  picker("channel", "ui", "UI", "Delivery in the app UI.", "delivery", 5),
];

/**
 * Deliver-job channel vocabulary (#7884/#7758): the channels a
 * deliver job may use, in recorded-default order. One definition
 * in the SupraReg catalogue — SupraSet `pub.deliverJob.channels`
 * validation/defaults and SupraPub deliverJobs both consume this
 * list; no local copy. `ux` is the platform's own surfaces by
 * verified read-back (distinct from the `ui` picker entry).
 */
export const DELIVER_CHANNEL_IDS = ["slack", "email", "webhook", "ux"] as const;
export type DeliverChannelId = (typeof DELIVER_CHANNEL_IDS)[number];
