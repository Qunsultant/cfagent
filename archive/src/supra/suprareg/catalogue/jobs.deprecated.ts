// superseded-by: src/supra/suprareg/catalogue/jobs.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7953 — job picker DERIVED from feed job seeds (SupraTap seeds
 * home). SupraFlo executes, SupraTik schedules; universe is a run
 * input. Job-definition-spec families (screener/feed/research/
 * opportunity-hunt, now in supraflo/seeds/jobDefinitionCatalog)
 * cannot be derived here yet: that module cycles through
 * jobDefinitionParamRegistry -> trading barrel -> pipeline jobs
 * -> @supra/tap at module load (re-proven 2026-12-18,
 * FEED_PIPELINE_CATALOG undefined); tracked as #7827 remainder,
 * not a literal copy here. */
import { FEED_JOB_SEEDS } from "../../supratap/seeds/feedJobs";
import { picker, type PickerEntry } from "./types";

const JOB_KIND = "job" as const;
export const JOBS: readonly PickerEntry[] = FEED_JOB_SEEDS.map((s, i) =>
  picker(JOB_KIND, s.jobId, s.label,
    `Feed job ${s.sourceId} x ${s.dataset}; universe is a run input.`,
    `feed:${s.dataset}`, i + 1),
);
