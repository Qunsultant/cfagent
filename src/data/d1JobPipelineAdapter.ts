/**
 * Issue #3534 (Pipeline J1), ORM conformance #3548 — the D1
 * implementation of the job-pipeline stores (workflow-hosted
 * residency), built on the foundation's drizzle D1 pattern
 * (the d1AuditPolicyAdapter family): the tables are the
 * foundation's (src/data/drizzleSchema.ts; DDL authority
 * migration 0046 in src/data/migrationRunner.ts — the same
 * shapes in every residency), the schema is ensured through
 * the foundation's versioned migration runner, and all
 * query-builder sites live here, inside src/data/ — never
 * above the layer (global D-D census surface 3).
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { and, asc, count, eq, gt, notInArray } from "drizzle-orm";
import {
  jobPipelineArtifacts,
  jobPipelineDefinitionVersions,
  jobPipelineDefinitions,
  jobPipelineInstances,
} from "./drizzleSchema";
import {
  jobPipelineDefinitionInsertSchema,
  jobPipelineDefinitionVersionInsertSchema,
  jobPipelineInstanceInsertSchema,
} from "./drizzleSchemas";
import {
  parseRunProvenance,
  type JobDefinition,
  type JobInstanceRecord,
  type JobPipelineStores,
} from "./jobPipelinePorts";

/** Drizzle D1 database object carrying the job-pipeline schema. */
export type JobPipelineDb = DrizzleD1Database<{
  jobPipelineDefinitions: typeof jobPipelineDefinitions;
  jobPipelineInstances: typeof jobPipelineInstances;
  jobPipelineArtifacts: typeof jobPipelineArtifacts;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1JobPipelineDb(d1: D1Database): JobPipelineDb {
  return createDrizzleD1Db(d1, {
    schema: {
      jobPipelineDefinitions,
      jobPipelineDefinitionVersions,
      jobPipelineInstances,
      jobPipelineArtifacts,
    },
  });
}

/** Idempotent schema-ensure: applies migrations 0046 + 0061 + 0065 + 0067 + 0071 if unapplied.
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 */
export async function ensureJobPipelineSchema(db: JobPipelineDb): Promise<number[]> {
  void db;
  return []; // D1 DDL runs pre-deployment (#7331)
}

type JobInstanceRow = typeof jobPipelineInstances.$inferSelect;

function instanceToRow(record: JobInstanceRecord): JobInstanceRow {
  return {
    // Issue #6117 (S3 key atomization) — the row is keyed by the
    // composite (job_id, run_key). A run row carries its dedup
    // key; a management row carries "" (the defined domain value
    // for "no run key", #6555's scope rule unchanged).
    jobId: record.jobId,
    runKey:
      record.instanceScope === "run" && record.runKey ? record.runKey : "", 
    state: record.state,
    desiredState: record.desiredState,
    currentRunId: record.currentRunId,
    runStartedAt: record.runStartedAt,
    runTrigger: record.runTrigger,
    runKind: record.runKind,
    runOriginId: record.runOriginId,
    runScheduleId: record.runScheduleId,
    runAsyncJobId: record.runAsyncJobId,
    runWorkflowInstanceId: record.runWorkflowInstanceId,
    runDefinitionVersion: record.runDefinitionVersion ?? null,
    runProvenanceJson: record.runProvenance
      ? JSON.stringify(record.runProvenance)
      : null,
    checkpointJson: record.checkpoint ? JSON.stringify(record.checkpoint) : null,
    stageCheckpointJson: record.stageCheckpoint ? JSON.stringify(record.stageCheckpoint) : null,
    stageDesiredJson: record.stageDesired ? JSON.stringify(record.stageDesired) : null,
    lastError: record.lastError,
    updatedAt: record.updatedAt,
  };
}

function rowToInstance(row: JobInstanceRow): JobInstanceRecord {
  // Issue #6117 (S3 key atomization) — the run key is a column
  // now: a non-empty run_key is a run row (scope "run"); an
  // empty run_key is a management row, whose scope fields stay
  // absent (absent means "job") so the historical record shape
  // is unchanged for existing rows.
  const isRunRow = row.runKey !== "";
  return {
    jobId: row.jobId,
    ...(isRunRow ? { instanceScope: "run" as const, runKey: row.runKey } : {}),
    state: row.state as JobInstanceRecord["state"],
    desiredState: row.desiredState as JobInstanceRecord["desiredState"],
    currentRunId: row.currentRunId,
    runStartedAt: row.runStartedAt,
    runTrigger: row.runTrigger as JobInstanceRecord["runTrigger"],
    runKind: row.runKind as JobInstanceRecord["runKind"],
    runOriginId: row.runOriginId ?? null,
    runScheduleId: row.runScheduleId ?? null,
    runAsyncJobId: row.runAsyncJobId ?? null,
    runWorkflowInstanceId: row.runWorkflowInstanceId ?? null,
    runDefinitionVersion: row.runDefinitionVersion ?? null,
    runProvenance: parseRunProvenance(row.runProvenanceJson),
    checkpoint: row.checkpointJson
      ? (JSON.parse(row.checkpointJson) as JobInstanceRecord["checkpoint"])
      : null,
    stageCheckpoint: row.stageCheckpointJson
      ? (JSON.parse(row.stageCheckpointJson) as JobInstanceRecord["stageCheckpoint"])
      : null,
    stageDesired: row.stageDesiredJson
      ? (JSON.parse(row.stageDesiredJson) as JobInstanceRecord["stageDesired"])
      : null,
    lastError: row.lastError,
    updatedAt: row.updatedAt,
  };
}

/** The D1 pipeline stores over the shared AgentDB binding. */
export class D1JobPipelineStores implements JobPipelineStores {
  private ensured: Promise<void> | null = null;

  constructor(private readonly db: JobPipelineDb) {}

  private ensure(): Promise<void> {
    if (!this.ensured) {
      this.ensured = ensureJobPipelineSchema(this.db).then(() => undefined);
    }
    return this.ensured;
  }

  readonly definitions = {
    saveDefinition: async (definition: JobDefinition): Promise<void> => {
      await this.ensure();
      const row = {
        jobId: definition.jobId,
        name: definition.name,
        definitionJson: JSON.stringify(definition),
        version: definition.version,
        updatedAt: definition.updatedAt,
      };
      // Issue #7146 — the row validates against the
      // schema-derived Zod type before the insert, so a shape
      // violation fails here with a named error instead of
      // surfacing as a bare SQLite constraint failure.
      jobPipelineDefinitionInsertSchema.parse(row);
      jobPipelineDefinitionVersionInsertSchema.parse({
        jobId: definition.jobId,
        version: definition.version,
        definitionJson: row.definitionJson,
        updatedAt: definition.updatedAt,
      });
      // #7523 — the pointer never moves backwards: ensuring an
      // older version row (the engine's FK parent for a run
      // executing a file-composed definition) must not revert a
      // newer stored definition. The version row below is still
      // appended either way. Read-then-write, no sql template
      // (#4384 DML catalogue pin).
      const existing = await this.db
        .select({ version: jobPipelineDefinitions.version })
        .from(jobPipelineDefinitions)
        .where(eq(jobPipelineDefinitions.jobId, definition.jobId))
        .limit(1);
      if (!existing.length || existing[0].version <= definition.version) {
        await this.db
          .insert(jobPipelineDefinitions)
          .values(row)
          .onConflictDoUpdate({
            target: jobPipelineDefinitions.jobId,
            set: {
              name: row.name,
              definitionJson: row.definitionJson,
              version: row.version,
              updatedAt: row.updatedAt,
            },
          });
      }
      // Issue #5865 — append-only history: the pointer row above can be
      // overwritten, this one cannot. A re-save of the same version is a
      // no-op, so a retry never forks the history.
      await this.db
        .insert(jobPipelineDefinitionVersions)
        .values({
          jobId: definition.jobId,
          version: definition.version,
          definitionJson: row.definitionJson,
          updatedAt: definition.updatedAt,
        })
        .onConflictDoNothing();
    },
    getDefinitionVersion: async (
      jobId: string,
      version: number,
    ): Promise<JobDefinition | null> => {
      await this.ensure();
      const rows = await this.db
        .select()
        .from(jobPipelineDefinitionVersions)
        .where(
          and(
            eq(jobPipelineDefinitionVersions.jobId, jobId),
            eq(jobPipelineDefinitionVersions.version, version),
          ),
        )
        .limit(1);
      return rows.length ? (JSON.parse(rows[0].definitionJson) as JobDefinition) : null;
    },
    getDefinition: async (jobId: string): Promise<JobDefinition | null> => {
      await this.ensure();
      const rows = await this.db
        .select()
        .from(jobPipelineDefinitions)
        .where(eq(jobPipelineDefinitions.jobId, jobId))
        .limit(1);
      return rows.length ? (JSON.parse(rows[0].definitionJson) as JobDefinition) : null;
    },
    countDefinitions: async (): Promise<number> => {
      await this.ensure();
      const rows = await this.db.select({ n: count() }).from(jobPipelineDefinitions);
      return rows[0]?.n ?? 0;
    },
    listDefinitions: async (): Promise<JobDefinition[]> => {
      await this.ensure();
      // #7916 bounded pages: raw rows never all resident; keyset
      // pagination on jobId, one column selected.
      const out: JobDefinition[] = [];
      let after = "";
      for (;;) {
        const rows = await this.db
          .select({ jobId: jobPipelineDefinitions.jobId, definitionJson: jobPipelineDefinitions.definitionJson })
          .from(jobPipelineDefinitions)
          .where(gt(jobPipelineDefinitions.jobId, after))
          .orderBy(asc(jobPipelineDefinitions.jobId))
          .limit(100);
        if (rows.length === 0) break;
        for (const r of rows) out.push(JSON.parse(r.definitionJson) as JobDefinition);
        after = rows[rows.length - 1].jobId;
        if (rows.length < 100) break;
      }
      return out;
    },
  };

  readonly instances = {
    getInstance: async (
      jobId: string,
      runKey?: string | null,
    ): Promise<JobInstanceRecord | null> => {
      await this.ensure();
      // Issue #6555 — a run key selects one run's own row;
      // without it, the job's management row (run_key "").
      const rows = await this.db
        .select()
        .from(jobPipelineInstances)
        .where(
          and(
            eq(jobPipelineInstances.jobId, jobId),
            eq(jobPipelineInstances.runKey, runKey ?? ""),
          ),
        )
        .limit(1);
      return rows.length ? rowToInstance(rows[0]) : null;
    },
    saveInstance: async (record: JobInstanceRecord): Promise<void> => {
      await this.ensure();
      const row = instanceToRow(record);
      // Issue #7146 — the row validates against the
      // schema-derived Zod type before the insert.
      jobPipelineInstanceInsertSchema.parse(row);
      await this.db
        .insert(jobPipelineInstances)
        .values(row)
        .onConflictDoUpdate({
          target: [jobPipelineInstances.jobId, jobPipelineInstances.runKey],
          set: {
            state: row.state,
            desiredState: row.desiredState,
            currentRunId: row.currentRunId,
            runStartedAt: row.runStartedAt,
            runTrigger: row.runTrigger,
            // #7523 — kind/origin/provenance land on re-save too;
            // omitting them silently dropped the executeRun stamp
            // on the pre-existing row (the common case).
            runKind: row.runKind,
            runOriginId: row.runOriginId,
            runProvenanceJson: row.runProvenanceJson,
            // Issue #4357 — the join key MUST survive a re-save:
            // settle paths reload the instance from the store and
            // stamp its terminal record from it.
            runAsyncJobId: row.runAsyncJobId,
            // Issue #4427 — the schedule link MUST survive a re-save too,
            // and must be able to LAND on a row that already exists:
            // defineJob mints the instance before any run, so the
            // schedule id is stamped by a later save that hits this
            // conflict path. Omitting it here meant the stamp never
            // landed, and resume-after-restart lost the link (#4427).
            runScheduleId: row.runScheduleId,
            // Issue #4454 — the replay proof MUST survive a re-save
            // too, and must be able to LAND on a row that already
            // exists: executeRun stamps it on the running instance
            // through this conflict path.
            runWorkflowInstanceId: row.runWorkflowInstanceId,
            runDefinitionVersion: row.runDefinitionVersion,
            checkpointJson: row.checkpointJson,
            stageCheckpointJson: row.stageCheckpointJson,
            stageDesiredJson: row.stageDesiredJson,
            lastError: row.lastError,
            updatedAt: row.updatedAt,
          },
        });
    },
    claimInstance: async (record: JobInstanceRecord): Promise<boolean> => {
      await this.ensure();
      const row = instanceToRow(record);
      // Issue #7146 — the row validates against the
      // schema-derived Zod type before the claim write.
      jobPipelineInstanceInsertSchema.parse(row);
      // One conditional UPDATE is the claim: it lands only while
      // no live run holds the row. D1 serializes writers, so two
      // concurrent claims cannot both land.
      const updated = await this.db
        .update(jobPipelineInstances)
        .set({
          state: row.state,
          desiredState: row.desiredState,
          currentRunId: row.currentRunId,
          runStartedAt: row.runStartedAt,
          runTrigger: row.runTrigger,
          runKind: row.runKind,
          runOriginId: row.runOriginId,
          runScheduleId: row.runScheduleId,
          runAsyncJobId: row.runAsyncJobId,
          runWorkflowInstanceId: row.runWorkflowInstanceId,
          runDefinitionVersion: row.runDefinitionVersion,
          runProvenanceJson: row.runProvenanceJson,
          checkpointJson: row.checkpointJson,
          stageCheckpointJson: row.stageCheckpointJson,
          stageDesiredJson: row.stageDesiredJson,
          lastError: row.lastError,
          updatedAt: row.updatedAt,
        })
        .where(
          and(
            eq(jobPipelineInstances.jobId, row.jobId),
            eq(jobPipelineInstances.runKey, row.runKey),
            notInArray(jobPipelineInstances.state, ["queued", "running", "paused"]),
          ),
        )
        .returning({ jobId: jobPipelineInstances.jobId });
      if (updated.length > 0) return true;
      const inserted = await this.db
        .insert(jobPipelineInstances)
        .values(row)
        .onConflictDoNothing()
        .returning({ jobId: jobPipelineInstances.jobId });
      return inserted.length > 0;
    },
  };

  readonly artifacts = {
    putArtifact: async (runId: string, key: string, value: unknown): Promise<void> => {
      await this.ensure();
      const row = {
        runId,
        artifactKey: key,
        valueJson: JSON.stringify(value ?? null),
      };
      await this.db
        .insert(jobPipelineArtifacts)
        .values(row)
        .onConflictDoUpdate({
          target: [jobPipelineArtifacts.runId, jobPipelineArtifacts.artifactKey],
          set: { valueJson: row.valueJson },
        });
    },
    getArtifact: async (runId: string, key: string): Promise<unknown> => {
      await this.ensure();
      const rows = await this.db
        .select()
        .from(jobPipelineArtifacts)
        .where(
          and(eq(jobPipelineArtifacts.runId, runId), eq(jobPipelineArtifacts.artifactKey, key)),
        )
        .limit(1);
      return rows.length ? (JSON.parse(rows[0].valueJson) as unknown) : null;
    },
    listArtifactKeys: async (runId: string): Promise<string[]> => {
      await this.ensure();
      const rows = await this.db
        .select({ artifactKey: jobPipelineArtifacts.artifactKey })
        .from(jobPipelineArtifacts)
        .where(eq(jobPipelineArtifacts.runId, runId))
        .orderBy(asc(jobPipelineArtifacts.artifactKey));
      return rows.map((r) => r.artifactKey);
    },
  };
}
