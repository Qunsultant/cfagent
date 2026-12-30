/**
 * #8306 SupraTik move slice D — meshDoors/handler home proof.
 * Derived: scans src/ for old-path imports rather than pinning a
 * hand-maintained consumer list; behaviour suites cover the units.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createGoalScheduleService,
  dispatchScheduledA2A,
  handleSchedulesRoutes,
  listScheduledGoalsViaGateway,
  resolveScheduleControlCaller,
  triggerScheduledGoalViaGateway,
} from "@supra/tik";

const OLD_IMPORTS = [
  "services/goalScheduleService",
  "agents/scheduledA2aDispatch",
  "server/routes/handlers/schedules",
];
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

describe("supratik meshDoors/handler home (#8306)", () => {
  it("barrel exposes the moved units", () => {
    for (const fn of [
      createGoalScheduleService,
      dispatchScheduledA2A,
      handleSchedulesRoutes,
      listScheduledGoalsViaGateway,
      resolveScheduleControlCaller,
      triggerScheduledGoalViaGateway,
    ])
      expect(typeof fn).toBe("function");
  });
  it("old homes absent, archives present, zero old-path imports in src", () => {
    for (const p of [
      "src/services/goalScheduleService.ts",
      "src/agents/scheduledA2aDispatch.ts",
      "src/server/routes/handlers/schedules.ts",
    ])
      expect(existsSync(p), p).toBe(false);
    for (const p of [
      "archive/src/services/goalScheduleService.deprecated.ts",
      "archive/src/agents/scheduledA2aDispatch.deprecated.ts",
      "archive/src/server/routes/handlers/schedules.deprecated.ts",
      "src/supra/supratik/core/goalScheduleService.ts",
      "src/supra/supratik/doors/scheduledA2aDispatch.ts",
      "src/supra/supratik/doors/schedulesHandler.ts",
      "src/supra/supratik/doors/scheduledGoalsDoor.ts",
    ])
      expect(existsSync(p), p).toBe(true);
    const offenders = walk("src")
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => {
        const src = readFileSync(f, "utf8");
        return OLD_IMPORTS.some((o) => src.includes(`from "`) && src.includes(o + '"'));
      });
    expect(offenders).toEqual([]);
    // meshDoors no longer defines the scheduled-goal door (CBO #8193
    // families remain there; only the SupraTik section moved).
    const mesh = readFileSync("src/supra/supraflo/core/pipelineGatewayOperations.ts", "utf8");
    expect(mesh).not.toContain("export async function listScheduledGoalsViaGateway");
    expect(mesh).not.toContain("export async function triggerScheduledGoalViaGateway");
  });
});
