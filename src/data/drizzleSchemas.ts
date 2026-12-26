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
import type { z } from "zod";
import {
  jobPipelineDefinitionVersions,
  jobPipelineDefinitions,
  jobPipelineInstances,
  jobRunRecords,
  jobStageEvents,
  platforms,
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
