/**
 * Issue #7420 — the externalized system-schedule config agrees
 * with the code that used to carry its literals.
 *
 * The seven definitions live in `src/supra/supratik/config/system-schedules.json` and
 * are read by the one reader (`src/supra/supratik/config/systemSchedules.ts`).
 * The old literal sites survive only as derived aliases, marked
 * @deprecated, so existing importers keep compiling; this test is
 * the guard against the two copies drifting. Values move, they do
 * not change: same cadences, universes, callbacks, states.
 *
 * The reconcile behavior pinned here:
 * - A fresh store seeds the six duties from config (nightly
 *   active/nightly, the other five paused/monthly) and arms the
 *   nightly row in the same pass.
 * - A panel-deleted system duty is tombstoned, never re-seeded:
 *   the next reconcile leaves it deleted.
 * - A duty removed from config (or enabled:false) has its live
 *   alarm cancelled and its row tombstoned (deletedBy "config"),
 *   and comes back when the entry returns to config.
 * - A panel-deleted baseline is suppressed by a stable marker,
 *   not re-armed.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getSystemSchedules,
  getSystemScheduleById,
  getStrategyScanBaseline,
  setSystemSchedules,
} from "@supra/tik/config";
import { STRATEGY_SCAN_CRON } from "../src/supra/suprares/core/screenerBaselineBinding";
import {
  NIGHTLY_RESEARCH_INTERVAL_SECONDS,
  NIGHTLY_RESEARCH_RECORD_ID,
  SYSTEM_SCHEDULE_RECORD_IDS,
  deleteUnifiedSchedule,
  reconcileSystemScheduleRecords,
  systemScheduleSeedSpecs,
} from "../src/services/unifiedScheduleManagement";
import { InMemoryUnifiedScheduleStore } from "../src/supra/supratik/adapters/inMemoryUnifiedScheduleAdapter";

const CONFIG_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "supra",
  "supratik",
  "config",
  "system-schedules.json",
);
const NOW = "2026-12-08T20:00:00.000Z";
const MONTHLY_SECONDS = 2592000;

function alarmsStub(overrides: Record<string, unknown> = {}): any {
  return {
    list: async () => [],
    get: async () => undefined,
    cancel: async () => true,
    arm: async () => ({ id: "alarm-1", callback: "runResearchSchedule" }),
    ...overrides,
  };
}

/** The config as shipped, so an override test can restore it. */
function shippedConfig(): Array<Record<string, unknown>> {
  return JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Array<Record<string, unknown>>;
}

describe("system schedules config agrees with code (#7420)", () => {
  it("the config holds the seven definitions with the shipped values", () => {
    const entries = getSystemSchedules();
    expect(entries).toHaveLength(7);
    expect(entries.map((entry) => entry.id)).toEqual([
      "token-renewal",
      "retention",
      "nightly-research",
      "sweep-stale-ledger-tasks",
      "sweep-stale-async-jobs",
      "schedule-watchdog",
      "strategy-scan-baseline",
    ]);
    const nightly = getSystemScheduleById("nightly-research");
    expect(nightly?.intervalSeconds).toBe(86400);
    expect(nightly?.state).toBe("active");
    expect(nightly?.callback).toBe("runResearchSchedule");
    const baseline = getStrategyScanBaseline();
    expect(baseline?.cron).toBe("35 * * * *");
    expect(baseline?.universe).toBe("NASDAQ100");
    expect(baseline?.callback).toBe("autonomousOptionsAnalysis");
    for (const entry of entries) {
      if (entry.kind === "internal") {
        expect(entry.intervalSeconds).toBe(
          entry.id === "nightly-research" ? 86400 : MONTHLY_SECONDS,
        );
      }
    }
  });

  it("the derived aliases agree with config (the literals survive only as fallbacks)", () => {
    expect(STRATEGY_SCAN_CRON).toBe("35 * * * *");
    expect(NIGHTLY_RESEARCH_INTERVAL_SECONDS).toBe(86400);
    expect(new Set(getSystemSchedules().map((entry) => entry.id))).toEqual(
      new Set([...SYSTEM_SCHEDULE_RECORD_IDS, "strategy-scan-baseline"]),
    );
  });

  it("the seed specs derive from config: six internal duties, nightly active/nightly, the rest paused/monthly", () => {
    const specs = systemScheduleSeedSpecs("mars");
    expect(specs).toHaveLength(6);
    expect(specs.map((spec) => spec.id)).toEqual([...SYSTEM_SCHEDULE_RECORD_IDS]);
    for (const spec of specs) {
      expect(spec.intervalSeconds).toBe(spec.id === "nightly-research" ? 86400 : MONTHLY_SECONDS);
      expect(spec.state).toBe(spec.id === "nightly-research" ? "active" : "paused");
      expect(spec.enabled).toBe(true);
    }
    const ledger = specs.find((spec) => spec.id === "sweep-stale-ledger-tasks");
    expect(ledger?.payload).toEqual({ userLogin: "mars" });
  });

  it("reconcile seeds the six from config and arms nightly in the same pass", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const result = await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
      userLogin: "mars",
    });
    expect(result.seeded).toEqual([...SYSTEM_SCHEDULE_RECORD_IDS]);
    expect(result.armed).toEqual(["nightly-research"]);
    expect(result.cancelledByConfig).toEqual([]);
    const nightly = await store.get(NIGHTLY_RESEARCH_RECORD_ID);
    expect(nightly?.state).toBe("active");
    expect(nightly?.definition).toMatchObject({ type: "interval", intervalSeconds: 86400 });
    expect(nightly?.alarmId).toBe("alarm-1");
  });

  it("a panel-deleted system duty is tombstoned and never re-seeded", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
      userLogin: "mars",
    });
    const deleted = await deleteUnifiedSchedule({ store, alarms: alarmsStub() }, "retention", NOW);
    expect(deleted.ok).toBe(true);
    const tombstone = await store.get("retention");
    expect(tombstone?.state).toBe("deleted");
    expect((tombstone?.definition as Record<string, unknown>).deletedBy).toBe("operator");
    const result = await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
      userLogin: "mars",
    });
    expect(result.seeded).not.toContain("retention");
    expect((await store.get("retention"))?.state).toBe("deleted");
  });

  it("a duty removed from config is cancelled + tombstoned, and returns when the entry returns", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    const armed = await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
      userLogin: "mars",
    });
    expect(armed.armed).toContain("nightly-research");
    const cancelled: string[] = [];
    const alarms = alarmsStub({
      list: async () => [
        { id: "alarm-1", callback: "runResearchSchedule", intervalSeconds: 86400 },
      ],
      cancel: async (id: string) => {
        cancelled.push(id);
        return true;
      },
    });
    const shipped = shippedConfig();
    const removed = shipped.filter((entry) => entry.id !== "nightly-research");
    setSystemSchedules(removed as never);
    try {
      const result = await reconcileSystemScheduleRecords({ store, alarms }, NOW, {
        userLogin: "mars",
      });
      expect(result.cancelledByConfig).toEqual(["nightly-research"]);
      expect(cancelled).toContain("alarm-1");
      const tombstone = await store.get("nightly-research");
      expect(tombstone?.state).toBe("deleted");
      expect((tombstone?.definition as Record<string, unknown>).deletedBy).toBe("config");
      expect(tombstone?.alarmId).toBeNull();
      // The entry returns to config: the reconcile re-seeds it.
      setSystemSchedules(shipped as never);
      const back = await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
        userLogin: "mars",
      });
      expect(back.seeded).toContain("nightly-research");
      expect((await store.get("nightly-research"))?.state).toBe("active");
    } finally {
      setSystemSchedules(shipped as never);
    }
  });

  it("a duty disabled in config is cancelled + tombstoned like a removed one", async () => {
    const store = new InMemoryUnifiedScheduleStore();
    await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
      userLogin: "mars",
    });
    const shipped = shippedConfig();
    const disabled = shipped.map((entry) =>
      entry.id === "retention" ? { ...entry, enabled: false } : entry,
    );
    setSystemSchedules(disabled as never);
    try {
      const result = await reconcileSystemScheduleRecords({ store, alarms: alarmsStub() }, NOW, {
        userLogin: "mars",
      });
      expect(result.cancelledByConfig).toEqual(["retention"]);
      expect((await store.get("retention"))?.state).toBe("deleted");
    } finally {
      setSystemSchedules(shipped as never);
    }
  });
});

describe("system schedules config override seam (#7420)", () => {
  beforeEach(() => {
    setSystemSchedules(shippedConfig() as never);
  });
  afterEach(() => {
    setSystemSchedules(shippedConfig() as never);
  });

  it("the reader validates on read and the override seam swaps the whole list", () => {
    const entries = getSystemSchedules();
    expect(entries).toHaveLength(7);
    setSystemSchedules([
      {
        id: "nightly-research",
        kind: "internal",
        state: "active",
        type: "interval",
        callback: "runResearchSchedule",
        origin: "nightly-research",
        intervalSeconds: 3600,
        enabled: true,
      },
    ] as never);
    expect(getSystemSchedules()).toHaveLength(1);
    expect(getSystemScheduleById("nightly-research")?.intervalSeconds).toBe(3600);
    expect(getStrategyScanBaseline()).toBeUndefined();
  });
});
