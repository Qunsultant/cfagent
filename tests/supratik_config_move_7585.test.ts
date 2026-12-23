/**
 * #7585 slice 1 — SupraTik catalogue/config owned-code move.
 * Behaviour proof, derived from the moved modules themselves:
 * the light `@supra/tik/config` entry serves the catalogue and
 * config readers the client/pipeline graphs consume, the
 * server-only resolution rides the main barrel, and the light
 * entry pulls no host/service graph (no cycle back into the
 * engine). No hand-maintained counts or pin lists.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import {
  evaluateCronExpression,
  getBuiltinScheduledGoals,
  getSystemSchedules,
  isBuiltinScheduledGoalId,
  resolveMissedScheduleGraceMs,
  resolveScheduleListFilters,
} from "@supra/tik/config";
import {
  creatableJobCatalogueEntries,
  getJobCatalogue,
  jobCatalogueEntryForCallback,
} from "@supra/tik/catalogue";
import { jobCatalogueIdOf } from "@supra/tik";

const root = path.resolve(__dirname, "..");

describe("#7585 SupraTik config move (slice 1)", () => {
  it("light entry serves catalogue, builtin goals and system schedules consistently", () => {
    const catalogue = getJobCatalogue();
    expect(catalogue.length).toBeGreaterThan(0);
    expect(new Set(catalogue.map((j) => j.id)).size).toBe(catalogue.length);
    for (const goal of getBuiltinScheduledGoals()) {
      expect(isBuiltinScheduledGoalId(goal.id)).toBe(true);
      expect(
        catalogue.some((j) => j.operation === goal.operation),
        goal.id,
      ).toBe(true);
    }
    for (const duty of getSystemSchedules()) {
      expect(
        catalogue.some(
          (j) => j.id === duty.id || j.callback === duty.callback,
        ),
        duty.id,
      ).toBe(true);
    }
    expect(creatableJobCatalogueEntries().length).toBeGreaterThan(0);
    const withCallback = catalogue.find((j) => j.callback);
    expect(withCallback).toBeDefined();
    expect(jobCatalogueEntryForCallback(withCallback!.callback!)).toBeDefined();
  });

  it("light entry config readers behave (modes, grace, cron)", () => {
    expect(resolveScheduleListFilters({})).toContain("all");
    expect(resolveMissedScheduleGraceMs({})).toBeGreaterThan(0);
    expect(evaluateCronExpression("0 * * * *").valid).toBe(true);
    expect(evaluateCronExpression("not a cron").valid).toBe(false);
  });

  it("server-only catalogue resolution resolves through the main barrel", () => {
    const entry = getJobCatalogue().find((j) => j.callback);
    expect(entry).toBeDefined();
    expect(jobCatalogueIdOf({ callback: entry!.callback })).toBe(entry!.id);
    expect(jobCatalogueIdOf({ callback: "no-such-callback-7585" })).toBeNull();
    expect(jobCatalogueIdOf(null)).toBeNull();
  });

  it("light entry pulls no host, service or engine graph (no cycle)", () => {
    const light = readFileSync(
      path.join(root, "src/supra/supratik/config/client.ts"),
      "utf8",
    );
    for (const forbidden of [
      "./host",
      "jobCatalogueResolution",
      "scheduleControls",
      "unifiedScheduleManagement",
      "../core",
      "../doors",
    ]) {
      expect(light, forbidden).not.toContain(`from "${forbidden}`);
      expect(light, forbidden).not.toContain(`from './${forbidden}`);
    }
    // Every re-export target is a sibling config module.
    for (const match of light.matchAll(/export \* from "([^"]+)"/g)) {
      expect(match[1]).toMatch(/^\.\/[A-Za-z0-9]+$/);
    }
  });

  it("old homes are emptied — no re-export shim remains", () => {
    for (const oldPath of [
      "config/job-catalogue.json",
      "config/builtin-scheduled-goals.json",
      "config/system-schedules.json",
      "src/config/jobCatalogue.ts",
      "src/config/builtinScheduledGoals.ts",
      "src/config/systemSchedules.ts",
      "src/services/jobCatalogueResolution.ts",
    ]) {
      expect(existsSync(path.join(root, oldPath)), oldPath).toBe(false);
    }
  });
});
