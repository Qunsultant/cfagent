/**
 * Issue #7146 — the file-based job definitions, as the seed rows the one
 * seed place writes.
 *
 * The SQL seed migrations create zero job-definition rows today, so the
 * instance, run-record and stage-event writes fail their definition FKs
 * (the run-scoped chain id can never be pre-seeded). The fix seeds the
 * definition rows from the file-based definitions, in the one seed place
 * (the SQL seed migration the generator emits). This module is that
 * translation: it reads the file-based definitions — the job-definition
 * catalog, the feed pipeline catalog, the screener family ids, the
 * maintenance ledger identities — and returns the definition rows to
 * seed, each a valid resolved JobDefinition at version 1.
 *
 * No application code calls this at runtime. The generator
 * (scripts/ci/generate-job-definition-seeds.mjs) bundles this module,
 * emits src/data/migrations/0006_job_definition_seeds.sql, and the
 * migration runner applies it. A wiped DB rebuilds from the files
 * because the generator re-derives the rows from the same catalogs.
 *
 * What is seeded (all stable ids — nothing timestamped, nothing
 * run-scoped):
 *  - One definition per job-definition catalog spec, under BOTH its
 *    spec id and its shortId (where they differ): a run may write
 *    either (the spec route defines by shortId; the catalog id is
 *    the spec's own name). The screener's stable id is "screener".
 *  - One definition per feed pipeline catalog entry (the per-provider
 *    feed jobs), built by the feed family's own builder, so the seed
 *    matches what the runtime builds.
 *  - One definition per screener family derivative (the enrich /
 *    analyze / generate members of each nasdaq100-quotes feed job):
 *    the dataset tables record these as job ids, so their FKs need
 *    the rows. They are stages of the screener, so they share the
 *    screener spec's root.
 *  - One minimal definition per maintenance ledger identity (the two
 *    sweeps and the schedule watchdog heartbeat): they write ledger
 *    rows under these ids but are not pipeline jobs, so their root
 *    is a single "maintenance" node that is never executed.
 *
 * Deliberately NOT seeded (runtime parents, not file-based): users
 * (created by IAAA at sign-in), agent_data_providers (registered by
 * the provider-config flow), agent_async_jobs / iaaa_sessions /
 * agent_report_identities (created by their owning flows). Those FKs
 * resolve when their flows create the parent row.
 */
import { listJobDefinitionSpecs } from "../../src/config/jobDefinitionCatalog";
import {
  jobPipelineDefinitionInsertSchema,
  jobPipelineDefinitionVersionInsertSchema,
} from "../../src/data/drizzleSchemas";
import {
  buildAllFeedPipelineJobDefinitions,
  FEED_PIPELINE_CATALOG,
} from "../../src/services/feedPipelineJobs";
import { buildJobConfigFromSpec } from "../../src/services/jobDefinitionSpecBuilder";
import {
  STALE_ASYNC_JOB_SWEEP_RECORD_ID,
  STALE_LEDGER_SWEEP_RECORD_ID,
} from "../../src/services/sweepWatchdogSchedule";
import { SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID } from "../../src/services/scheduleWatchdog";
import { resolveJobDefinition } from "../../src/supra/supraflo/config/jobPipelineConfig";
import type { JobDefinition } from "../../src/data/jobPipelinePorts";

/**
 * The seed's fixed updated_at. A constant, not the generation time, so
 * re-generation is byte-identical and the pin test can compare the
 * emitted SQL exactly.
 */
export const JOB_DEFINITION_SEED_UPDATED_AT = "2026-12-10T00:00:00.000Z";

/** One seed row: the definition to insert into both definition tables. */
export interface JobDefinitionSeedRow {
  jobId: string;
  definition: JobDefinition;
}

/** Build one stored definition (version 1) from a raw job config. */
function toSeedDefinition(raw: unknown): JobDefinition {
  const resolved = resolveJobDefinition(raw);
  return {
    jobId: resolved.jobId,
    name: resolved.name,
    root: resolved.root,
    rawConfig: raw,
    config: resolved.config,
    version: 1,
    updatedAt: JOB_DEFINITION_SEED_UPDATED_AT,
  };
}

/** The screener family's derivative members for one feed job id. */
function familyDerivatives(feedJobId: string): string[] {
  return [
    `${feedJobId}-enrich`,
    `${feedJobId}-enrich-analyze`,
    `${feedJobId}-enrich-analyze-generate`,
  ];
}

/**
 * Every definition row the seed writes, in a stable order (spec ids,
 * feed catalog jobs, family derivatives, maintenance identities).
 * Throws if any id would be seeded twice — a duplicate means two
 * sources disagree about the same job id, and the seed must not
 * silently pick one.
 */
export function buildJobDefinitionSeedRows(): JobDefinitionSeedRow[] {
  const rows: JobDefinitionSeedRow[] = [];
  const seen = new Set<string>();
  const add = (definition: JobDefinition) => {
    if (seen.has(definition.jobId)) {
      throw new Error(
        `Job definition seed would duplicate job id "${definition.jobId}" — refusing to pick one source.`,
      );
    }
    seen.add(definition.jobId);
    // Issue #7146 — the seed data validates against the
    // schema-derived Zod types at generation time: a row that
    // cannot be inserted never reaches the SQL seed file.
    const definitionJson = JSON.stringify(definition);
    jobPipelineDefinitionInsertSchema.parse({
      jobId: definition.jobId,
      name: definition.name,
      definitionJson,
      version: definition.version,
      updatedAt: definition.updatedAt,
    });
    jobPipelineDefinitionVersionInsertSchema.parse({
      id: `${definition.jobId}:${definition.version}`,
      jobId: definition.jobId,
      version: definition.version,
      definitionJson,
      updatedAt: definition.updatedAt,
    });
    rows.push({ jobId: definition.jobId, definition });
  };

  // 1. One definition per catalog spec, under its spec id and its
  //    shortId (where they differ).
  const specs = listJobDefinitionSpecs();
  for (const spec of specs) {
    const ids = [spec.id, ...(spec.shortId && spec.shortId !== spec.id ? [spec.shortId] : [])];
    for (const id of ids) {
      add(toSeedDefinition(buildJobConfigFromSpec(spec, id, {}, {})));
    }
  }

  // 2. One definition per feed pipeline catalog entry, built by the
  //    feed family's own builder (empty env: the file defaults).
  const feedRaws = buildAllFeedPipelineJobDefinitions({});
  for (const raw of feedRaws) {
    add(toSeedDefinition(raw));
  }

  // 3. One definition per screener family derivative, sharing the
  //    screener spec's root (they are stages of the screener).
  const screenerSpec = specs.find((s) => s.id === "screener");
  if (!screenerSpec) {
    throw new Error('Job definition catalog has no "screener" spec — cannot seed the family derivatives.');
  }
  const nasdaqQuotes = FEED_PIPELINE_CATALOG.filter(
    (e) => e.dataset === "quotes" && e.jobId.endsWith("-nasdaq100-quotes"),
  );
  for (const entry of nasdaqQuotes) {
    for (const derivative of familyDerivatives(entry.jobId)) {
      add(toSeedDefinition(buildJobConfigFromSpec(screenerSpec, derivative, {}, {})));
    }
  }

  // 4. One minimal definition per maintenance ledger identity.
  const maintenance: Array<{ jobId: string; name: string }> = [
    {
      jobId: STALE_ASYNC_JOB_SWEEP_RECORD_ID,
      name: "Sweep — stale async jobs (maintenance ledger identity)",
    },
    {
      jobId: STALE_LEDGER_SWEEP_RECORD_ID,
      name: "Sweep — stale ledger tasks (maintenance ledger identity)",
    },
    {
      jobId: SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID,
      name: "Schedule watchdog heartbeat (maintenance ledger identity)",
    },
  ];
  for (const { jobId, name } of maintenance) {
    add(
      toSeedDefinition({
        jobId,
        name,
        root: { kind: "maintenance" },
      }),
    );
  }

  return rows;
}

/** The seeded job ids, in seed order (for the pin test). */
export function jobDefinitionSeedJobIds(): string[] {
  return buildJobDefinitionSeedRows().map((r) => r.jobId);
}
