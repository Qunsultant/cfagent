/**
 * Issue #7523 — SupraTik feed scheduling: the feed-scheduling
 * surface is the ONE place feed jobs are scheduled (owner,
 * 2026-12-10). No schedule controls live on the feed job itself
 * or anywhere else — the SupraTik page carries the feeds filter
 * ("all feeds") and the bulk buttons ("pause all feeds", "run all
 * feeds"); the per-job Run Now button is immediate execution, not
 * a schedule, and stays on the single job page.
 *
 * This module is the classifier both the panel and the bulk
 * actions read: a schedule is a feed schedule exactly when its
 * job id is one of the 13 seeded feed jobs.
 *
 * The classifier reads the seed file directly (`@supra/tap/seeds`),
 * not the derived `FEED_PIPELINE_CATALOG`: the catalogue lives in
 * the @supra/tap barrel, whose import graph cycles back through
 * the schedule services into this module — reading it at module
 * scope broke the OpenAPI codegen bundle (undefined catalogue at
 * init). The seed file is the canonical list and the catalogue is
 * derived from it in the same order, so the classification is
 * identical.
 */
import { FEED_JOB_SEEDS } from "@supra/tap/seeds";

/** The SupraTik list filter id for the feed schedules. */
export const FEED_SCHEDULE_FILTER_ID = "feeds";

/** The label the SupraTik page shows for the feeds filter. */
export const FEED_SCHEDULE_FILTER_LABEL = "Feeds";

/** True when the job id is one of the 13 seeded feed jobs. */
export function isFeedJobSchedule(jobId: string): boolean {
  return FEED_JOB_SEEDS.some((entry) => entry.jobId === jobId);
}

/** The feed job ids, in catalogue order (the bulk actions' scope). */
export const FEED_JOB_IDS: readonly string[] = FEED_JOB_SEEDS.map(
  (entry) => entry.jobId,
);
