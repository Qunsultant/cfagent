/** Issue #7743 — catalogue: channel picker. */
import { picker, type PickerEntry } from "./types";

export const CHANNELS: readonly PickerEntry[] = [
  picker("channel", "email", "Email", "Delivery by email.", "delivery", 1),
  picker("channel", "slack", "Slack", "Delivery to a Slack channel.", "delivery", 2),
  picker("channel", "webhook", "Webhook", "Delivery to a webhook URL.", "delivery", 3),
  picker("channel", "chat", "Chat", "Delivery in chat.", "delivery", 4),
  picker("channel", "ui", "UI", "Delivery in the app UI.", "delivery", 5),
];
