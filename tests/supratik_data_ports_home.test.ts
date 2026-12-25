import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as path from "node:path";
import {
  InMemoryChainScheduleAdapter,
  InMemoryUnifiedScheduleStore,
  createD1UnifiedSchedulePorts,
  isChainOperationAllowed,
  tikGoalGet,
} from "@supra/tik";

// SupraTik data-ports home move (2026-12-23, programme #7675):
// the unified schedule store/ports/adapters, schedule settings,
// tick history, pending approvals, tikGoal store and the chain
// schedule ports/projection/authority/status door live inside
// src/supra/supratik; production consumers outside the capability
// address them only through the @supra/tik barrel. The old
// src/data (and one src/services) paths are archived path-mirrored
// as .deprecated.ts, never deleted, with zero callers.

const MOVED: Array<[string, string]> = [
  ["src/data/unifiedSchedulePorts.ts", "src/supra/supratik/ports/unifiedSchedulePorts.ts"],
  ["src/data/chainSchedulePorts.ts", "src/supra/supratik/ports/chainSchedulePorts.ts"],
  ["src/services/agentScheduleLoopSettings.ts", "src/supra/supratik/config/agentScheduleLoopSettings.ts"],
  ["src/data/createUnifiedSchedulePorts.ts", "src/supra/supratik/adapters/createUnifiedSchedulePorts.ts"],
  ["src/data/d1UnifiedScheduleAdapter.ts", "src/supra/supratik/adapters/d1UnifiedScheduleAdapter.ts"],
  ["src/data/inMemoryUnifiedScheduleAdapter.ts", "src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter.ts"],
  ["src/data/unifiedScheduleIndexSchema.ts", "src/supra/supratik/adapters/unifiedScheduleIndexSchema.ts"],
  ["src/data/d1ScheduleSettings.ts", "src/supra/supratik/adapters/d1ScheduleSettings.ts"],
  ["src/data/d1AgentScheduleLoopSettingsAdapter.ts", "src/supra/supratik/adapters/d1AgentScheduleLoopSettingsAdapter.ts"],
  ["src/data/d1ScheduleTickHistoryAdapter.ts", "src/supra/supratik/adapters/d1ScheduleTickHistoryAdapter.ts"],
  ["src/data/d1PendingScheduleApprovalsAdapter.ts", "src/supra/supratik/adapters/d1PendingScheduleApprovalsAdapter.ts"],
  ["src/data/tikGoalStore.ts", "src/supra/supratik/adapters/tikGoalStore.ts"],
  ["src/data/createChainSchedulePorts.ts", "src/supra/supratik/adapters/createChainSchedulePorts.ts"],
  ["src/data/d1ChainScheduleAdapter.ts", "src/supra/supratik/adapters/d1ChainScheduleAdapter.ts"],
  ["src/data/inMemoryChainScheduleAdapter.ts", "src/supra/supratik/adapters/inMemoryChainScheduleAdapter.ts"],
  ["src/data/chainScheduleProjection.ts", "src/supra/supratik/core/chainScheduleProjection.ts"],
  ["src/data/chainAuthority.ts", "src/supra/supratik/core/chainAuthority.ts"],
  ["src/data/chainStatusRoute.ts", "src/supra/supratik/doors/chainStatusRoute.ts"],
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.resolve(__dirname, "..", dir), {
    withFileTypes: true,
  })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...sourceFiles(rel));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(rel);
  }
  return out;
}

describe("SupraTik data ports home", () => {
  it("every moved unit lives in the capability and its old path is archived", () => {
    for (const [oldPath, newPath] of MOVED) {
      expect(existsSync(path.resolve(__dirname, "..", newPath)), newPath).toBe(true);
      expect(existsSync(path.resolve(__dirname, "..", oldPath)), oldPath).toBe(false);
      const archived = `archive/${oldPath.replace(/\.ts$/, ".deprecated.ts")}`;
      const body = readFileSync(path.resolve(__dirname, "..", archived), "utf8");
      expect(body, archived).toContain(newPath);
    }
  });

  it("no production source imports an old path or deep-imports the moved units", () => {
    const oldModules = MOVED.map(([oldPath]) => oldPath.replace(/^src\//, "").replace(/\.ts$/, ""));
    const movedModules = MOVED.map(([, newPath]) => newPath.replace(/\.ts$/, ""));
    for (const file of sourceFiles("src")) {
      const body = readFileSync(path.resolve(__dirname, "..", file), "utf8");
      for (const mod of oldModules) {
        expect(body, `${file} must not reference ${mod}`).not.toContain(`/${mod}"`);
        expect(body, `${file} must not reference ${mod}`).not.toContain(`/${mod}'`);
      }
      if (!file.startsWith("src/supra/supratik/")) {
        for (const mod of movedModules) {
          expect(body, `${file} must consume via @supra/tik, not ${mod}`).not.toMatch(
            new RegExp(`from ["'][^"']*${mod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`),
          );
        }
      }
    }
  });

  it("the barrel serves the moved store behaviour unchanged", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await store.save({
      id: "s1",
      kind: "goal",
      state: "active",
      definition: { goal: "g" },
      createdAt: "2026-12-23T00:00:00.000Z",
      updatedAt: "2026-12-23T00:00:00.000Z",
    } as never);
    expect((await store.get("s1"))?.id).toBe("s1");
    const chain = new InMemoryChainScheduleAdapter();
    expect(chain).toBeTruthy();
    expect(isChainOperationAllowed("system", "project")).toBe(true);
    expect(typeof createD1UnifiedSchedulePorts).toBe("function");
    expect(typeof tikGoalGet).toBe("function");
    expect(() => createD1UnifiedSchedulePorts({ d1: undefined })).toThrow();
  });
});
