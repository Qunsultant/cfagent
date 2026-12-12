/**
 * #7577 (Thin Orchestrator slice 3, #7456) — stock-copilot setting
 * schemas. One responsibility: the per-login copilot key contract.
 *
 * The value shape is validated per key by the owning parser in the
 * service — one parser per shape, never a second definition. No
 * scheduling logic here: the cadence key is a stored VALUE only; its
 * parse is a pure function, never a firing (SupraTik owns firing).
 */
import { z } from "zod";
import { LoginIdSchema } from "./settingsSchemas";

/** Stock-copilot per-login keys (verified literals, prep §3d). */
export const STOCK_COPILOT_SETTING_KEYS = [
  "stock_copilot:cadence",
  "stock_copilot:execution_mode",
  "stock_copilot:chat_execution_mode",
  "stock_copilot:rsi_mode",
  "stock_copilot:sessions",
  "stock_copilot:strategies",
  "stock_copilot:universe",
  "stock_copilot:pause_until",
  "stock_copilot:around_the_clock",
  "stock_copilot:invocation_mode",
  "etrade:environment",
] as const;
export const StockCopilotSettingKeySchema = z.enum(STOCK_COPILOT_SETTING_KEYS);
export type StockCopilotSettingKey = z.infer<typeof StockCopilotSettingKeySchema>;

export const StockCopilotSettingWriteSchema = z.object({
  key: StockCopilotSettingKeySchema,
  value: z.string(),
  /** The owning login; the stored key is login-prefixed by the service. */
  login: LoginIdSchema,
}).strict();
export type StockCopilotSettingWrite = z.infer<
  typeof StockCopilotSettingWriteSchema
>;

export const StockCopilotSettingReadSchema = z.object({
  key: StockCopilotSettingKeySchema,
  value: z.string().nullable(),
  login: LoginIdSchema,
  defaulted: z.boolean(),
}).strict();
export type StockCopilotSettingRead = z.infer<
  typeof StockCopilotSettingReadSchema
>;

/** Field-level value shapes for the enum-valued copilot keys. */
export const CopilotChatExecutionModeSchema = z.enum(["autonomous", "hitl"]);
export const CopilotExecutionModeSchema = z.enum(["deterministic", "agentic"]);
export const CopilotRsiModeSchema = z.enum(["governed", "self"]);
export const CopilotSessionIdSchema = z.enum([
  "pre_market",
  "regular",
  "after_hours",
  "exto",
]);
export const BrokerEnvironmentSchema = z.enum(["paper", "live"]);
export const CopilotAroundTheClockSchema = z.enum(["true", "false", "1", "0"]);

/** Copilot setting operation params/body (REST + MCP, one schema). */
export const CopilotSettingParamsSchema = z
  .object({ login: LoginIdSchema, key: StockCopilotSettingKeySchema })
  .strict();
export const CopilotSettingWriteBodySchema = z
  .object({ key: StockCopilotSettingKeySchema, value: z.string() })
  .strict();
