/**
 * Issue #7146 — Zod schemas derived from the Drizzle tables
 * (`src/data/drizzleSchema.ts`), via drizzle-zod. The schema is
 * the single source of truth; these schemas are derived from it,
 * never hand-written to match it.
 *
 * Two consumers:
 * 1. The seed generator (`scripts/ci/jobDefinitionSeedRows.ts`)
 *    validates every seed row at generation time, so a row that
 *    cannot be inserted never reaches the SQL seed file.
 * 2. The D1 insert paths (`d1JobPipelineAdapter`,
 *    `d1JobRunRecordAdapter`, `d1JobStageEventAdapter`) validate
 *    the row before the insert, so a shape violation fails at
 *    the adapter with a named Zod error instead of surfacing as
 *    a bare SQLite constraint failure at the call site.
 *
 * Only the tables on the #7146 FK-failure path are covered here:
 * the definition parents, the instance, the run record, the stage
 * event, and the two spine parents the seed writes (`tenants`,
 * `platforms`). A table not listed here is out of scope for this
 * issue, not an oversight — it gets its schema when its insert
 * path is next touched.
 */
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import {
  jobPipelineDefinitionVersions,
  jobPipelineDefinitions,
  jobPipelineInstances,
  jobRunRecords,
  jobStageEvents,
  platforms,
  researchTasks,
  researchTaskHistory,
  tenants,
} from "./drizzleSchema";

// --- Insert schemas (the shapes the adapters write) ---

export const jobPipelineDefinitionInsertSchema = createInsertSchema(
  jobPipelineDefinitions,
);
export const jobPipelineDefinitionVersionInsertSchema = createInsertSchema(
  jobPipelineDefinitionVersions,
);
export const jobPipelineInstanceInsertSchema = createInsertSchema(
  jobPipelineInstances,
);
export const jobRunRecordInsertSchema = createInsertSchema(jobRunRecords);
export const jobStageEventInsertSchema = createInsertSchema(jobStageEvents);
export const tenantInsertSchema = createInsertSchema(tenants);
export const platformInsertSchema = createInsertSchema(platforms);

// --- Select schemas (the shapes the read paths return) ---

export const jobPipelineDefinitionSelectSchema = createSelectSchema(
  jobPipelineDefinitions,
);
export const jobPipelineDefinitionVersionSelectSchema = createSelectSchema(
  jobPipelineDefinitionVersions,
);
export const jobPipelineInstanceSelectSchema = createSelectSchema(
  jobPipelineInstances,
);
export const jobRunRecordSelectSchema = createSelectSchema(jobRunRecords);
export const jobStageEventSelectSchema = createSelectSchema(jobStageEvents);

export type JobPipelineDefinitionInsert = z.infer<
  typeof jobPipelineDefinitionInsertSchema
>;
export type JobPipelineDefinitionVersionInsert = z.infer<
  typeof jobPipelineDefinitionVersionInsertSchema
>;
export type JobPipelineInstanceInsert = z.infer<
  typeof jobPipelineInstanceInsertSchema
>;
export type JobRunRecordInsert = z.infer<typeof jobRunRecordInsertSchema>;
export type JobStageEventInsert = z.infer<typeof jobStageEventInsertSchema>;

// --- Research task ledger (#7895) ---
// One schema drives every surface (supravia-SW-2/3): the D1
// adapter validates writes with the insert projection and parses
// reads with the select projection; the ledger core validates
// domain records with researchTaskRecordSchema, itself derived
// from the select projection (JSON columns projected to their
// parsed shapes). Door/API/MCP shapes for the ledger derive from
// these projections, never from hand-written copies.

export const researchTaskStatusSchema = z.enum([
  "queued",
  "claimed",
  "running",
  "completed",
  "failed",
  "escalated",
  "cancelled",
]);

export const researchTaskInsertSchema = createInsertSchema(researchTasks, {
  status: researchTaskStatusSchema,
  trigger: z.enum(["manual", "scheduled"]),
  path: z.enum(["executor", "workflow"]).nullable().optional(),
});
export const researchTaskSelectSchema = createSelectSchema(researchTasks, {
  status: researchTaskStatusSchema,
  trigger: z.enum(["manual", "scheduled"]),
  path: z.enum(["executor", "workflow"]).nullable(),
});

export type ResearchTaskInsert = z.infer<typeof researchTaskInsertSchema>;
export type ResearchTaskSelect = z.infer<typeof researchTaskSelectSchema>;

/**
 * One ledger transition = one research_task_history row (#7895).
 * The wire/domain transition shape is the history select
 * projection minus its storage keys (id, taskId), with the note
 * column's null normalized away.
 */
export const researchTaskHistoryInsertSchema = createInsertSchema(
  researchTaskHistory,
  { status: researchTaskStatusSchema },
);
export const researchTaskHistorySelectSchema = createSelectSchema(
  researchTaskHistory,
  { status: researchTaskStatusSchema },
);

export const researchTaskTransitionSchema = researchTaskHistorySelectSchema
  .omit({ id: true, taskId: true })
  .extend({ note: z.string().optional() });

export const researchTaskEvaluationSchema = z.strictObject({
  verdict: z.enum(["pass", "fail"]),
  evaluatedAt: z.string(),
  checks: z.array(
    z.strictObject({
      name: z.string(),
      ok: z.boolean(),
      detail: z.string(),
    }),
  ),
});

/**
 * The ledger's domain record shape, derived from the select
 * projection: the evaluation JSON column becomes its parsed shape
 * and history is the related research_task_history rows (assembled
 * relationally — `with: { history }`); every other field is the
 * projection's own.
 */
export const researchTaskRecordSchema = researchTaskSelectSchema
  .omit({ evaluationJson: true })
  .extend({
    evaluation: researchTaskEvaluationSchema.optional(),
    history: z.array(researchTaskTransitionSchema),
  });

export type ResearchTaskRecord = z.infer<typeof researchTaskRecordSchema>;
