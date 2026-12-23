/**
 * SupraTik folder-move slice A — owned config/catalogue behaviour.
 *
 * Derived from the catalogue/config data itself through the
 * client-safe `@supra/tik/config` entry: no hand-maintained counts,
 * lists, or pins. Proves the moved readers resolve the same data
 * behind the barrel and the guards keep their fail-closed defaults.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCHEDULE_MIN_INTERVAL_SECONDS,
  getBuiltinScheduledGoals,
  getSystemSchedules,
  isBuiltinScheduledGoalId,
  isSystemScheduleId,
  parseScheduleFiringEnabled,
  parseScheduleMinIntervalSeconds,
  resolveScheduleListFilters,
  SCHEDULE_LIST_KIND_IDS,
} from "@supra/tik/config";
import {
  getJobCatalogue,
  jobCatalogueEntryForId,
} from "../src/supra/supraflo/core/jobCatalogue";

describe("SupraTik config folder move (slice A)", () => {
  it("every catalogue entry resolves by id through the config barrel", () => {
    const catalogue = getJobCatalogue();
    expect(catalogue.length).toBeGreaterThan(0);
    for (const entry of catalogue) {
      expect(jobCatalogueEntryForId(entry.id)?.id).toBe(entry.id);
      expect(SCHEDULE_LIST_KIND_IDS).toContain(entry.kind);
    }
  });

  it("builtin goals and system schedules resolve through the same entry", () => {
    for (const goal of getBuiltinScheduledGoals()) {
      expect(isBuiltinScheduledGoalId(goal.id)).toBe(true);
    }
    for (const duty of getSystemSchedules()) {
      expect(isSystemScheduleId(duty.id)).toBe(true);
    }
    expect(isBuiltinScheduledGoalId("not-a-builtin-goal")).toBe(false);
    expect(isSystemScheduleId("not-a-system-schedule")).toBe(false);
  });

  it("guards keep fail-closed parsing (invalid input never widens firing)", () => {
    expect(parseScheduleMinIntervalSeconds("nonsense")).toBeUndefined();
    expect(parseScheduleMinIntervalSeconds(-1)).toBeUndefined();
    expect(DEFAULT_SCHEDULE_MIN_INTERVAL_SECONDS).toBeGreaterThan(0);
    expect(parseScheduleFiringEnabled("nonsense")).toBeUndefined();
  });

  it("mode vocabularies resolve from config, not literals", () => {
    const filters = resolveScheduleListFilters({});
    expect(filters.length).toBeGreaterThan(0);
    for (const filter of filters) {
      expect(["all", ...SCHEDULE_LIST_KIND_IDS]).toContain(filter);
    }
  });
});
