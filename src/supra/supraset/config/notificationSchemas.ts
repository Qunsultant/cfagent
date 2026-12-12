/**
 * #7577 (Thin Orchestrator slice 3, #7456) — settings-change
 * notification schemas. One responsibility: the push-leg contract
 * (fact only — never values, #3471).
 */
import { z } from "zod";
import { LoginIdSchema } from "./settingsSchemas";

export const SettingsChangeNotificationSchema = z.object({
  kind: z.enum(["broker_selection_changed", "mode_changed"]),
  login: LoginIdSchema,
  changedAt: z.string().datetime(),
});
export type SettingsChangeNotification = z.infer<
  typeof SettingsChangeNotificationSchema
>;

/** Held copilot selection (was Agent state; now a D1 row, #3471). */
export const HeldCopilotSelectionSchema = z.object({
  brokerId: z.string().min(1),
  environment: z.string().min(1),
  mode: z.string().min(1),
  source: z.literal("notified"),
  updatedAt: z.string().datetime(),
});
export type HeldCopilotSelection = z.infer<typeof HeldCopilotSelectionSchema>;

/** The fire-and-forget notification callback the selection write
 * routes receive from their host. Implementations never throw and
 * never block the write's response on the delivery. (Moved from
 * src/agents/settingsWebhookNotify.ts, #7577 (f): the webhook
 * channel is gone; the callback now drives the subscriber
 * directly, in-process.) */
export type SettingsChangeNotifier = (
  change: SettingsChangeNotification,
) => void;

/** D1 key for the held selection (login-prefixed by the service). */
export const HELD_COPILOT_SELECTION_KEY = "stock_copilot:held_selection";
