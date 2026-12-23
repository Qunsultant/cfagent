// @vitest-environment node
/**
 * #7530 DO-exit: data composition roots compose D1 only and
 * fail closed without AGENT_DB. #CDO-mha7
 */
import { describe, expect, it } from "vitest";
import { FakeD1Database } from "./helpers/fakeD1";
import { createJobPipelineStoresFromD1 } from "../src/data/createJobPipelinePorts";
import { createMarketplacePorts } from "../src/data/createMarketplacePorts";
import { createOrchestratorTablePorts } from "../src/data/createOrchestratorTablePorts";
import { createOrmPorts } from "../src/data/createOrmPorts";
import { createResearchStorePorts } from "../src/data/createResearchStorePorts";
import { createD1RunRegistryPorts } from "../src/data/createRunRegistryPorts";
import { createD1ScreenRunLockPort } from "../src/data/createScreenRunLockPorts";
import { createSettingsPort } from "../src/data/createSettingsPorts";
import {
  createStockCopilotControlPort,
  createStockCopilotPositionPort,
} from "../src/data/createStockCopilotStorePorts";
import { createD1UnifiedSchedulePorts } from "../src/supra/supratik/adapters/createUnifiedSchedulePorts";
import { createUserRequestQuotaPort } from "../src/data/createUserRequestQuotaPorts";
import { DatabaseORM } from "../src/data/ormFacade";

function db() {
  return new FakeD1Database() as unknown as D1Database;
}

describe("7530 composition roots fail closed without AGENT_DB", () => {
  it("every root throws on a missing binding", async () => {
    expect(() => createJobPipelineStoresFromD1(undefined)).toThrow(/AGENT_DB/);
    await expect(createMarketplacePorts(null)).rejects.toThrow(/AGENT_DB/);
    expect(() => createOrchestratorTablePorts(undefined)).toThrow(/AGENT_DB/);
    expect(() => createOrmPorts(null)).toThrow(/AGENT_DB/);
    expect(() => createResearchStorePorts(undefined)).toThrow(/AGENT_DB/);
    expect(() => createD1RunRegistryPorts(null)).toThrow(/AGENT_DB/);
    expect(() => createD1ScreenRunLockPort(undefined)).toThrow(/AGENT_DB/);
    expect(() => createSettingsPort(null)).toThrow(/AGENT_DB/);
    expect(() => createStockCopilotPositionPort(undefined)).toThrow(/AGENT_DB/);
    expect(() => createStockCopilotControlPort(null)).toThrow(/AGENT_DB/);
    expect(() => createD1UnifiedSchedulePorts({ d1: undefined })).toThrow(/AGENT_DB/);
    expect(() => createUserRequestQuotaPort(null)).toThrow(/AGENT_DB/);
    expect(() => new DatabaseORM(undefined)).toThrow(/AGENT_DB/);
  });
});

describe("7530 composition roots over D1", () => {
  it("settings roundtrip", async () => {
    const port = createSettingsPort(db());
    await port.ensureSchema();
    expect(await port.get("k1")).toBeNull();
    await port.set("k1", "v1");
    expect(await port.get("k1")).toBe("v1");
    expect(await port.has("k1")).toBe(true);
    expect(await port.delete("k1")).toBe(true);
    expect(await port.get("k1")).toBeNull();
  });

  it("orm ports + facade watchlist/options/memory", async () => {
    const orm = new DatabaseORM(db());
    await orm.memory.create({ key: "k", value: "v", updatedAt: new Date().toISOString() } as never);
    expect((await orm.memory.findById("k"))?.value).toBe("v");
    const wl = await orm.saveWatchlist({ name: "Main", userLogin: "u1", symbols: ["aapl", "AAPL"] });
    expect((await orm.getWatchlistByName("main", "u1"))?.id).toBe(wl.id);
    await orm.setOptionsChain("AAPL", [], [{ pairs: [{ call: {}, put: null }] }]);
    expect((await orm.getOptionsChain("aapl"))?.contractCount).toBe(1);
    const tables = await orm.listTables();
    expect(tables.some((t) => t.name === "mas_memory")).toBe(true);
    const data = await orm.getTableData("mas_memory", { search: "k" });
    expect(data.total).toBeGreaterThanOrEqual(1);
    expect(await orm.getRevenueSummary()).toBeTruthy();
  });

  it("marketplace seeds and reads", async () => {
    const ports = await createMarketplacePorts(db());
    expect(await ports.categories.count()).toBeGreaterThan(0);
  });

  it("orchestrator presets + confirmations", async () => {
    const ports = createOrchestratorTablePorts(db());
    const now = new Date().toISOString();
    await ports.presets.insertPreset({
      id: "p1", user_login: "u1", name: "P", asset_class: "stocks",
      criteria_json: "{}", created_at: now, updated_at: now,
    });
    expect(await ports.presets.existsForUser("p1", "u1")).toBe(true);
    expect((await ports.presets.listByUser("u1")).length).toBe(1);
    await ports.confirmations.insertConfirmation({
      id: "c1", kind: "email", payloadJson: "{}", status: "pending",
      createdAt: now, reportId: null, createdBy: "u1",
    });
    expect((await ports.confirmations.getById("c1"))?.id).toBe("c1");
    await ports.autopilot.putValue("k", "v", now);
    expect(await ports.autopilot.getValue("k")).toBe("v");
  });

  it("research, stock copilot, lock, schedule, quota, registry", async () => {
    const d1 = db();
    const research = createResearchStorePorts(d1);
    await research.settings.set("k", "v");
    expect(await research.settings.get("k")).toBe("v");

    const control = createStockCopilotControlPort(d1);
    await control.setControl({ userLogin: "u1", paused: true, updatedAt: new Date().toISOString(), updatedBy: "u1" });
    expect((await control.getControl("u1"))?.paused).toBe(true);

    const lock = createD1ScreenRunLockPort(d1);
    const acq = await lock.acquire("u1", "sp500");
    expect(acq.acquired).toBe(true);
    await lock.release("u1", "sp500", acq.token);

    const schedules = createD1UnifiedSchedulePorts({ d1 }).unifiedSchedules;
    const now = new Date().toISOString();
    await schedules.save({
      id: "s1", kind: "cron" as never, state: "active" as never,
      definition: { expr: "0 9 * * *" }, createdAt: now, updatedAt: now,
    });
    expect((await schedules.get("s1"))?.id).toBe("s1");

    const quota = createUserRequestQuotaPort(d1);
    const probe = await quota.probe({
      tenantId: "t1", userLogin: "u1", windowKind: "day" as never, windowKey: "2026-12-22",
    } as never);
    expect(probe.usage).toBe(0);

    const registry = createD1RunRegistryPorts(d1);
    expect(registry.record).toBe(registry.resolve);
    expect(await registry.resolve.resolveId("legacy-1")).toMatchObject({ found: false });

    expect(createJobPipelineStoresFromD1(d1)).toBeTruthy();
    expect(createOrmPorts(d1).settings).toBeTruthy();
  });
});
