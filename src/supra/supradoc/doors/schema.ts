/** One schema for both doors: V2 API and MCP derive from these field-level Zod contracts.
 * One input path: canonical payload -> SupraDoc core. Doors are transport only. */
import { z } from "zod";
export const SUPRADOC_TYPES = ["screener","options","research","opportunity-hunt","goal-screen","discovery"] as const;
export const SUPRADOC_FORMAT_LIST = ["pdf","xlsx","csv","json","markdown","ux","chat"] as const;
const rec = z.record(z.string(), z.unknown());
const base = { title: z.string().min(1).optional(), summary: z.string().optional() };
export const SupraDocDataByType = {
  screener: z.object({ ...base, opportunities: z.array(rec) }).passthrough(),
  options: z.object({ ...base, scannedAt: z.string().optional(), generatedAt: z.string().optional(), contracts: z.array(rec).optional(), opportunities: z.array(rec).optional() }).passthrough()
    .refine(d=>d.scannedAt||d.generatedAt||d.contracts||d.opportunities,{message:"options data requires scannedAt, generatedAt, contracts, or opportunities"}),
  research: z.object({ ...base, runId: z.string().min(1), ideas: z.array(rec) }).passthrough(),
  "opportunity-hunt": z.object({ ...base, setups: z.array(rec), asOf: z.string().min(1) }).passthrough(),
  "goal-screen": z.object({ ...base, goalKind: z.string().min(1), hits: z.array(rec), counts: rec }).passthrough(),
  discovery: z.object({ ...base, symbols: z.array(z.string()), outcomes: z.array(rec) }).passthrough(),
} as const;
const common = {
  formats: z.array(z.enum(SUPRADOC_FORMAT_LIST)).min(1).max(7).optional(),
  config: z.object({ title: z.string().optional(), summary: z.string().optional() }).optional(),
  schedule: z.object({ cron: z.string().min(1), timezone: z.string().optional() }).optional(),
  publish: z.object({ channels: z.array(z.enum(["slack","email","webhook","chat"])).min(1), destination: z.string().optional() }).optional(),
  payment: z.object({ mode: z.enum(["entitled","pay-to-publish","pay-to-send"]), receiptId: z.string().optional() }).optional(),
  queue: z.object({ priority: z.enum(["low","normal","high"]).optional(), idempotencyKey: z.string().min(1).optional() }).optional(),
  key: z.string().optional(), fileName: z.string().optional(),
};
export const SupraDocGenerateInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("screener"), data: SupraDocDataByType.screener, ...common }),
  z.object({ type: z.literal("options"), data: SupraDocDataByType.options, ...common }),
  z.object({ type: z.literal("research"), data: SupraDocDataByType.research, ...common }),
  z.object({ type: z.literal("opportunity-hunt"), data: SupraDocDataByType["opportunity-hunt"], ...common }),
  z.object({ type: z.literal("goal-screen"), data: SupraDocDataByType["goal-screen"], ...common }),
  z.object({ type: z.literal("discovery"), data: SupraDocDataByType.discovery, ...common }),
]);
export type SupraDocGenerateInputT = z.infer<typeof SupraDocGenerateInput>;
/** MCP inputSchema must be an object schema (#7055); per-type data
 * validation stays in the door via SupraDocGenerateInput. */
export const SupraDocGenerateMcpInput = z.object({
  type: z.enum(SUPRADOC_TYPES),
  data: rec,
  ...common,
});
export const SupraDocGetInput = z.object({ key: z.string().min(1) });
export const SupraDocListInput = z.object({ limit: z.number().int().min(1).max(200).optional() });
export const SUPRADOC_OPERATIONS = {
  generate_report_asset: { input: SupraDocGenerateInput },
  get_report_asset: { input: SupraDocGetInput },
  list_report_assets: { input: SupraDocListInput },
} as const;
export type SupraDocOperation = keyof typeof SUPRADOC_OPERATIONS;
/** Queue-ready request envelope; SupraFlo registration later consumes this shape unchanged. */
export interface SupraDocQueuedRequest { operation: SupraDocOperation; actingLogin: string; input: unknown; queuedAt: string; stages: readonly ["generate","store","serve-register","publish"]; }
