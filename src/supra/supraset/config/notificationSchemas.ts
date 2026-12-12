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
}).strict();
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
}).strict();
export type HeldCopilotSelection = z.infer<typeof HeldCopilotSelectionSchema>;

/** The notifier callback type is owned by @supra/pub
 *  (SettingsChangeNotifier); the direct-call implementation
 *  lives in the SupraSet service (#7577 (f)). */

/** D1 key for the held selection (login-prefixed by the service). */
export const HELD_COPILOT_SELECTION_KEY = "stock_copilot:held_selection";

export const SettingsChangedAcceptedSchema = z
  .object({ ok: z.literal(true), accepted: z.boolean() })
  .strict();
