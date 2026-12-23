/**
 * #7577 (Thin Orchestrator slice 3, #7456) — report-dispatch setting
 * schemas. One responsibility: the report HITL flag + confirmation TTL
 * contract (moved off the Orchestrator's reportDispatch doors).
 */
import { z } from "zod";

/** Report-dispatch HITL: default ON (#1144) — unset means enabled. */
export const REPORT_DISPATCH_HITL_KEY = "report_dispatch_hitl";
export const ReportDispatchHitlSchema = z.object({
  enabled: z.boolean(),
}).strict();
export type ReportDispatchHitl = z.infer<typeof ReportDispatchHitlSchema>;

/** Report-confirmation TTL (ms); default 24h — the moved constant's value. */
export const REPORT_CONFIRMATION_TTL_MS_DEFAULT = 86_400_000;
export const REPORT_CONFIRMATION_TTL_KEY = "report_confirmation_ttl_ms";
export const ReportConfirmationTtlSchema = z.object({
  ttlMs: z.number().int().positive(),
  defaulted: z.boolean(),
}).strict();
export type ReportConfirmationTtl = z.infer<typeof ReportConfirmationTtlSchema>;

/** TTL write operation (REST body + MCP input, one schema). */
export const ReportConfirmationTtlWriteSchema = z
  .object({ ttlMs: z.number().int().positive() })
  .strict();
