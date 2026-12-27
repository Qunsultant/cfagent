// superseded-by: src/supra/supraflo/seeds/jobDefinitions.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7827 item 1 — SupraFlo seed home (moved from core/catalogueDefinitions.ts,
 * which now re-exports): job definitions are capability seeds;
 * SupraFlo executes, SupraTik schedules.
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
 * Issue #7654 — this IS the runtime catalogue: the seeding job
 * (SupraReg mechanism, SupraFlo R2) inserts these definitions
 * into the empty definitions table, verified by count. Migration
 * is DDL-only; no generated seed SQL. A wiped DB rebuilds from
 * the files because seeding re-derives the rows from the same
 * catalogs.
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
import { listJobDefinitionSpecs } from "./jobDefinitionCatalog";
import {
  jobPipelineDefinitionInsertSchema,
  jobPipelineDefinitionVersionInsertSchema,
} from "../../../data/drizzleSchemas";
import {
  buildAllFeedPipelineJobDefinitions,
  FEED_PIPELINE_CATALOG,
} from "@supra/tap";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { buildJobConfigFromSpec } from "../../../services/jobDefinitionSpecBuilder";
import {
  STALE_ASYNC_JOB_SWEEP_RECORD_ID,
  STALE_LEDGER_SWEEP_RECORD_ID,
} from "../../../services/sweepWatchdogSchedule";
import { SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID } from "../../../services/scheduleWatchdog";
import { resolveJobDefinition } from "../../../supra/supraflo/config/jobPipelineConfig";
import { buildAllEnrichPipelineJobDefinitions } from "../../../services/enrichPipelineJobs";
import { buildAllAnalyzePipelineJobDefinitions } from "../../../services/analyzePipelineJobs";
import { buildAllGeneratePipelineJobDefinitions } from "../../../services/generatePipelineJobs";
import { buildAllDeliverPipelineJobDefinitions } from "@supra/pub/jobs";
import { buildAllChainPipelineJobDefinitions } from "../../../services/chainPipelineJobs";
import { getBuiltinScheduledGoals } from "../../../config/builtinScheduledGoals";
import type { JobDefinition } from "../../../data/jobPipelinePorts";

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
export function buildJobDefinitionSeedRows(
  env: Record<string, string | undefined> = {},
  extraRaws: unknown[] = [],
): JobDefinitionSeedRow[] {
  const rows: JobDefinitionSeedRow[] = [];
  const seen = new Set<string>();
  const add = (definition: JobDefinition) => {
    if (seen.has(definition.jobId)) {
      throw new BusinessError("FAILURE_ASYNC_JOB_FAILED", { detail: 
        `Job definition seed would duplicate job id "${definition.jobId}" — refusing to pick one source.` });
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
  const feedRaws = buildAllFeedPipelineJobDefinitions(env);
  for (const raw of feedRaws) {
    add(toSeedDefinition(raw));
  }

  // 3. #7523 — every downstream family definition, built by each
  //    family's own builder: enrich / analyze / generate / deliver
  //    for every lineage (their dataset tables FK to these ids and
  //    to the provider), plus the chain (pipe:*) definitions. The
  //    old seed carried only nasdaq100 enrich/analyze/generate
  //    derivatives sharing the screener root, so chain and deliver
  //    runs failed the instance definition FK on a cold DB.
  for (const raw of [
    ...buildAllEnrichPipelineJobDefinitions(env),
    ...buildAllAnalyzePipelineJobDefinitions(env),
    ...buildAllGeneratePipelineJobDefinitions(env),
    ...buildAllDeliverPipelineJobDefinitions(env),
    ...buildAllChainPipelineJobDefinitions(env),
  ]) {
    add(toSeedDefinition(raw));
  }

  // 3b. Caller-supplied definitions (seeding + migration jobs,
  //     #7654): their first runs stamp run_definition_version=1
  //     before any step self-seeds, so without these rows they
  //     could never run a first run on a cold DB.
  for (const raw of extraRaws) add(toSeedDefinition(raw));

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
  // #7523 — the built-in scheduled goals write ledger rows under
  // their goal ids; without definition rows those records FK-fail
  // silently. opportunity-hunt already arrives via the catalog.
  for (const goal of getBuiltinScheduledGoals()) {
    if (!seen.has(goal.id)) {
      maintenance.push({
        jobId: goal.id,
        name: `${goal.name} (maintenance ledger identity)`,
      });
    }
  }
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
