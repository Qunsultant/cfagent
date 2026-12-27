// superseded-by: src/supra/supratik/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraTik seed set (#7951): the seeded schedule catalogue —
 * 7 built-in scheduled goals (`config/builtin-scheduled-goals.json`,
 * one reader `src/config/builtinScheduledGoals.ts`) + 7 system
 * schedules (`config/system-schedules.json`, one reader
 * `src/config/systemSchedules.ts`). SupraTik schedules; SupraFlo
 * executes. Duplicate home noted, not deleted here (contested,
 * outside this scope): the spine `schedules` area in
 * `src/supra/suprareg/core/seedRows.ts` re-states 13 of these rows
 * as D1 seed rows; singularity requires that area derive from
 * these two lists (or retire) in the seedRows owner's slice.
 */
import { getBuiltinScheduledGoals } from "../../../config/builtinScheduledGoals";
import { getSystemSchedules } from "../../../config/systemSchedules";

export { getBuiltinScheduledGoals, isBuiltinScheduledGoalId } from "../../../config/builtinScheduledGoals";
export { getSystemSchedules, isSystemScheduleId } from "../../../config/systemSchedules";

export interface SeedAreaCount { name: string; table: string; expected: number; }

export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "builtinScheduledGoals", table: "unified_schedules", expected: getBuiltinScheduledGoals().length },
  { name: "systemSchedules", table: "unified_schedules", expected: getSystemSchedules().length },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supratik-seeds",
  owner: "supratik",
  dependencies: ["suprareg"],
  version: 1,
} as const;
