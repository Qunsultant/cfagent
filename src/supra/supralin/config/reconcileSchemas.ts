/**
 * #7790 (Thin Orchestrator slice 4, #7456) — SupraLin field-level
 * strict zod schemas. One schema per operation, shared by the v2
 * Hono API and the MCP tools (supravia-SW-2), so the surfaces
 * cannot drift.
 */
import { z } from "zod";

export const SupraLinEmptyInputSchema = z.object({}).strict();
export type SupraLinEmptyInput = z.infer<typeof SupraLinEmptyInputSchema>;

export const SupraLinAuditEnvelopeSchema = z.object({
  tenantId: z.string().min(1).nullable().optional(),
  principalId: z.string().min(1).nullable().optional(),
  traceId: z.string().min(1).nullable().optional(),
  correlationId: z.string().min(1).nullable().optional(),
}).strict();

export const SupraLinAuditEventWriteSchema = z.object({
  type: z.string().min(1),
  agent: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  envelope: SupraLinAuditEnvelopeSchema.optional(),
}).strict();
export type SupraLinAuditEventWrite = z.infer<typeof SupraLinAuditEventWriteSchema>;

export const SupraLinAuditEventRecordSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  agent: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  created_at: z.string().min(1),
}).strict();
export type SupraLinAuditEventRecord = z.infer<typeof SupraLinAuditEventRecordSchema>;

export const SupraLinUsageReconcileWriteSchema = z.object({
  limit: z.number().int().positive().optional(),
}).strict();
export type SupraLinUsageReconcileWrite = z.infer<typeof SupraLinUsageReconcileWriteSchema>;

export const SupraLinUsageReconcileResultSchema = z.object({
  checked: z.number().int().nonnegative(),
  reconciled: z.number().int().nonnegative(),
  alreadyCurrent: z.number().int().nonnegative(),
  tenantDeterministic: z.number().int().nonnegative(),
  tenantApproximate: z.number().int().nonnegative(),
  tenantUnattributed: z.number().int().nonnegative(),
  prunedDo: z.number().int(),
  prunedMirror: z.number().int(),
  errors: z.array(z.object({
    id: z.string(),
    error: z.string(),
  }).strict()),
  refused: z.string().optional(),
}).strict();
export type SupraLinUsageReconcileResult = z.infer<typeof SupraLinUsageReconcileResultSchema>;

export const SupraLinRailsJobSchema = z.object({
  jobId: z.string().min(1),
  chainId: z.string().min(1).optional(),
  status: z.string().min(1),
  stage: z.string().optional(),
  capability: z.string().min(1),
  error: z.string().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
}).strict();

export const SupraLinShardReconcileWriteSchema = z.object({
  tenantId: z.string().min(1),
  railsJobs: z.array(SupraLinRailsJobSchema),
}).strict();
export type SupraLinShardReconcileWrite = z.infer<typeof SupraLinShardReconcileWriteSchema>;

export const SupraLinShardReconcileReportSchema = z.object({
  checked: z.number().int().nonnegative(),
  reconciled: z.number().int().nonnegative(),
  alreadyCurrent: z.number().int().nonnegative(),
  errors: z.array(z.string()),
}).strict();
export type SupraLinShardReconcileReport = z.infer<typeof SupraLinShardReconcileReportSchema>;
