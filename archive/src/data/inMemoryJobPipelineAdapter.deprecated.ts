/** @deprecated superseded-by: src/supra/supraflo/adapters/inMemoryJobPipelineAdapter.ts (#7665 residency slice 3; consumers import @supra/flo; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Issue #3534 (Pipeline J1), ORM conformance #3548 — the
 * in-memory implementation of the job-pipeline stores: the
 * test double every engine/control test runs against, built
 * on the foundation's InMemoryRepository (the conformance
 * twin of the DO Repository core — same create/update/upsert
 * semantics, same ordering rules). Definitions, instances,
 * and artifacts persist as the same flat row shapes the SQL
 * residencies store (JSON in text columns), so a value read
 * back is a fresh parse in every residency — the incumbent
 * adapters' deep-clone semantics, by construction.
 * Constructed explicitly by its users (tests, local
 * development) — never as a silent production fallback.
 */
import { InMemoryRepository } from "./inMemoryOrmAdapters";
import type {
  jobPipelineArtifacts,
  jobPipelineDefinitions,
  jobPipelineInstances,
} from "./drizzleSchema";
import {
  JOB_PIPELINE_ARTIFACTS_TABLE,
  JOB_PIPELINE_DEFINITIONS_TABLE,
  JOB_PIPELINE_INSTANCES_TABLE,
  parseRunProvenance,
  type JobDefinition,
  type JobInstanceRecord,
  type JobPipelineStores,
} from "./jobPipelinePorts";

type JobDefinitionRow = Omit<
  typeof jobPipelineDefinitions.$inferSelect,
  "seedHash" | "seedVersion" | "operatorModified"
>; // #7827 item 5 provenance lives on the D1 table; this store does not carry it
type JobInstanceRow = typeof jobPipelineInstances.$inferSelect;
type JobArtifactRow = typeof jobPipelineArtifacts.$inferSelect;

/**
 * Issue #6117 (S3 key atomization) — an in-memory repository keyed
 * by a composite key. The flat map key is the JSON tuple of the
 * key fields — an in-memory lookup key only, never persisted and
 * never leaving this adapter, so it is not the retired encoded
 * id. Predicate reads (findOne/findMany) iterate the rows and
 * are unaffected by the key.
 */
class CompositeKeyMemoryRepository<T extends Record<string, any>> extends InMemoryRepository<T> {
  constructor(
    tableName: string,
    private readonly keyFields: string[],
  ) {
    super(tableName, keyFields[0]);
  }

  protected compositeKeyOf(record: T): string {
    return JSON.stringify(this.keyFields.map((f) => record[f] ?? null));
  }

  protected compositeKey(...parts: unknown[]): string {
    return JSON.stringify(parts);
  }

  findByComposite(...parts: unknown[]): T | null {
    return this.findById(this.compositeKey(...parts));
  }

  override create(record: T): T {
    const id = this.compositeKeyOf(record);
    if (this.rows.has(id)) {
      throw new Error(`UNIQUE constraint failed: ${this.tableName}(${this.keyFields.join(",")})`);
    }
    this.rows.set(id, { ...record });
    return record;
  }

  override createOrIgnore(record: T): boolean {
    const id = this.compositeKeyOf(record);
    if (this.rows.has(id)) return false;
    this.rows.set(id, { ...record });
    return true;
  }

  override createOrReplace(record: T): T {
    this.rows.set(this.compositeKeyOf(record), { ...record });
    return record;
  }

  override update(id: string, updates: Partial<T>): T | null {
    const existing = this.rows.get(id);
    if (!existing) return null;
    const next = { ...existing };
    for (const [prop, val] of Object.entries(updates)) {
      if (!this.keyFields.includes(prop) && val !== undefined) {
        (next as Record<string, unknown>)[prop] = val;
      }
    }
    this.rows.set(id, next);
    return { ...next };
  }

  override upsert(record: T): T {
    const id = this.compositeKeyOf(record);
    if (this.findById(id)) {
      this.update(id, record);
      return record;
    }
    return this.create(record);
  }
}

class JobDefinitionMemoryRepository extends InMemoryRepository<JobDefinitionRow> {
  constructor() {
    super(JOB_PIPELINE_DEFINITIONS_TABLE, "jobId");
  }

  save(row: JobDefinitionRow): void {
    if (this.findById(row.jobId)) this.update(row.jobId, row);
    else this.create(row);
  }
}

class JobInstanceMemoryRepository extends CompositeKeyMemoryRepository<JobInstanceRow> {
  constructor() {
    super(JOB_PIPELINE_INSTANCES_TABLE, ["jobId", "runKey"]);
  }

  save(row: JobInstanceRow): void {
    const key = this.compositeKey(row.jobId, row.runKey);
    if (this.findById(key)) this.update(key, row);
    else this.create(row);
  }

  findByKey(jobId: string, runKey: string): JobInstanceRow | null {
    return this.findByComposite(jobId, runKey);
  }
}

class JobArtifactMemoryRepository extends CompositeKeyMemoryRepository<JobArtifactRow> {
  constructor() {
    super(JOB_PIPELINE_ARTIFACTS_TABLE, ["runId", "artifactKey"]);
  }
}

function instanceToRow(record: JobInstanceRecord): JobInstanceRow {
  return {
    // Issue #6117 (S3 key atomization) — the row is keyed by the
    // composite (job_id, run_key). A run row carries its dedup
    // key; a management row carries "" (the defined domain value
    // for "no run key").
    jobId: record.jobId,
    runKey: record.instanceScope === "run" && record.runKey ? record.runKey : "",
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
    runProvenanceJson: record.runProvenance ? JSON.stringify(record.runProvenance) : null,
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

export class InMemoryJobPipelineStores implements JobPipelineStores {
  private readonly definitionsRepo = new JobDefinitionMemoryRepository();
  /** Issue #5865 — append-only history, keyed by (jobId, version) (nested map). */
  private readonly definitionVersions = new Map<string, Map<number, JobDefinition>>();
  private readonly instancesRepo = new JobInstanceMemoryRepository();
  private readonly artifactsRepo = new JobArtifactMemoryRepository();

  readonly definitions = {
    saveDefinition: async (definition: JobDefinition): Promise<void> => {
      this.definitionsRepo.save({
        jobId: definition.jobId,
        name: definition.name,
        definitionJson: JSON.stringify(definition),
        version: definition.version,
        updatedAt: definition.updatedAt,
      });
      let versions = this.definitionVersions.get(definition.jobId);
      if (!versions) {
        versions = new Map();
        this.definitionVersions.set(definition.jobId, versions);
      }
      if (!versions.has(definition.version)) {
        versions.set(definition.version, definition);
      }
    },
    getDefinitionVersion: async (jobId: string, version: number): Promise<JobDefinition | null> =>
      this.definitionVersions.get(jobId)?.get(version) ?? null,
    getDefinition: async (jobId: string): Promise<JobDefinition | null> => {
      const row = this.definitionsRepo.findById(jobId);
      return row ? (JSON.parse(row.definitionJson) as JobDefinition) : null;
    },
    listDefinitions: async (): Promise<JobDefinition[]> => {
      return this.definitionsRepo
        .findMany({ orderBy: "job_id ASC" })
        .map((row) => JSON.parse(row.definitionJson) as JobDefinition);
    },
  };

  readonly instances = {
    getInstance: async (
      jobId: string,
      runKey?: string | null,
    ): Promise<JobInstanceRecord | null> => {
      // Issue #6555 — a run key selects one run's own row;
      // without it, the job's management row (run_key "").
      const row = this.instancesRepo.findByKey(jobId, runKey ?? "");
      return row ? rowToInstance(row) : null;
    },
    saveInstance: async (record: JobInstanceRecord): Promise<void> => {
      this.instancesRepo.save(instanceToRow(record));
    },
    claimInstance: async (record: JobInstanceRecord): Promise<boolean> => {
      // Synchronous read-check-write: no await between the
      // check and the write, so a second claim cannot
      // interleave (the D1 residency's conditional UPDATE is
      // the same claim across writers).
      const row = instanceToRow(record);
      const existing = this.instancesRepo.findByKey(row.jobId, row.runKey);
      if (
        existing &&
        (existing.state === "queued" || existing.state === "running" || existing.state === "paused")
      ) {
        return false;
      }
      this.instancesRepo.save(row);
      return true;
    },
  };

  readonly artifacts = {
    putArtifact: async (runId: string, key: string, value: unknown): Promise<void> => {
      this.artifactsRepo.upsert({
        runId,
        artifactKey: key,
        valueJson: JSON.stringify(value ?? null),
      });
    },
    getArtifact: async (runId: string, key: string): Promise<unknown> => {
      const row = this.artifactsRepo.findOne({ runId, artifactKey: key });
      return row ? (JSON.parse(row.valueJson) as unknown) : null;
    },
    listArtifactKeys: async (runId: string): Promise<string[]> => {
      return this.artifactsRepo
        .findMany({ where: { runId }, orderBy: "artifact_key ASC" })
        .map((row) => row.artifactKey);
    },
  };
}

/** Build a fresh in-memory store triple (one per test / host). */
export function createInMemoryJobPipelineStores(): JobPipelineStores {
  const stores = new InMemoryJobPipelineStores();
  return {
    definitions: stores.definitions,
    instances: stores.instances,
    artifacts: stores.artifacts,
  };
}
