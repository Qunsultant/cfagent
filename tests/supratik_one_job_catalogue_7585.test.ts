/**
 * #7585 — one job catalogue, derived pin (SW-23).
 * Invariants derived from the three config files themselves;
 * no hand-maintained counts or lists. Every system duty and
 * builtin goal must resolve to exactly one catalogue entry
 * stating the same default schedule, so a default cannot drift
 * between homes. Residue named in docs: system-schedules and
 * builtin-goals files still exist as seed sources until the
 * derived-reader slice lands; tick riders/discrete jobs are
 * not yet catalogue entries.
 */
import { describe, expect, it } from "vitest";
import catalogue from "../src/supra/supratik/config/job-catalogue.json";
import systemSchedules from "../src/supra/supratik/config/system-schedules.json";
import builtinGoals from "../src/supra/supratik/config/builtin-scheduled-goals.json";

type Job = {
  id: string;
  callback?: string;
  operation?: string;
  defaultCron?: string;
  defaultIntervalSeconds?: number;
};
const jobs = catalogue.jobs as Job[];

describe("#7585 one job catalogue derived pin", () => {
  it("catalogue ids are unique", () => {
    expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length);
  });

  it("every stored system duty resolves to one catalogue entry with same callback and default", () => {
    for (const duty of systemSchedules.filter((d) => d.type === "interval")) {
      const matches = jobs.filter((j) => j.id === duty.id);
      expect(matches, duty.id).toHaveLength(1);
      expect(matches[0].callback).toBe(duty.callback);
      expect(matches[0].defaultIntervalSeconds, duty.id).toBe(
        duty.intervalSeconds,
      );
    }
  });

  it("cron baseline callback resolves to exactly one catalogue entry (baseline entry itself is named residue)", () => {
    for (const duty of systemSchedules.filter((d) => d.type === "cron")) {
      const matches = jobs.filter((j) => j.callback === duty.callback);
      expect(matches, duty.id).toHaveLength(1);
    }
  });

  it("every builtin goal operation resolves to one catalogue entry with same default cron", () => {
    for (const goal of builtinGoals) {
      const matches = jobs.filter((j) => j.operation === goal.operation);
      expect(matches, goal.id).toHaveLength(1);
      expect(matches[0].defaultCron, goal.id).toBe(goal.cron);
    }
  });
});
