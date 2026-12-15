/** One schema for both doors (#7153): V2 API and MCP derive from these field-level Zod contracts. */
import { z } from "zod";
export const SupraDocGenerateInput = z.object({
  type: z.enum(["research", "screener", "options", "opportunity-hunt"]),
  data: z.unknown(),
  key: z.string().optional(),
  fileName: z.string().optional(),
});
export const SupraDocGetInput = z.object({ key: z.string().min(1) });
export const SupraDocListInput = z.object({ limit: z.number().int().min(1).max(200).optional() });
export const SUPRADOC_OPERATIONS = {
  generate_report_asset: { input: SupraDocGenerateInput },
  get_report_asset: { input: SupraDocGetInput },
  list_report_assets: { input: SupraDocListInput },
} as const;
export type SupraDocOperation = keyof typeof SUPRADOC_OPERATIONS;
