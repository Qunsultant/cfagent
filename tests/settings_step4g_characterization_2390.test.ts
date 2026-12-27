// @vitest-environment node
/**
 * Issue #2390 (#1976 step 4g, gate G-7 ruled 2026-10-29) —
 * CHARACTERIZATION for the mas_settings ownership slice. Written
 * against the PRISTINE (pre-slice) code and required to stay
 * green, byte-for-byte in substance, after the rewire: every
 * assertion here describes behaviour the four legacy writers
 * exhibit TODAY, over their real call paths.
 *
 * The population under characterization:
 *  - reportDispatch's writeSetting/readSettingRaw doors (the
 *    ctx.writeSetting / ctx.readSettingRaw route surface),
 *    including readSettingRaw's fail-soft null and the HITL
 *    toggle's default-ON semantics;
 *  - screeningFlags' settingReadFromSql/settingWriteFromSql
 *    factories — ensure-on-every-call (a read on a FRESH
 *    instance, no table anywhere, returns null rather than
 *    throwing), the DELETE+INSERT write idiom, and the
 *    corpus-sync marker write through the same factory the
 *    knowledgeCorpus route uses;
 *  - governedHalt's setGovernedHalt dual-write protocol —
 *    ORDER evidence (SET: mirror before DO; CLEAR: DO before
 *    mirror) and partial-failure behaviour (as found: errors
 *    surface, never swallowed; the tick-facing mirror is left
 *    halted or the system unchanged);
 *  - the enrichment adapter's killswitch write/read pair,
 *    including its fail-closed read;
 *  - the adaptation kill-switch read path seeing governedHalt's
 *    DO write (the two kill-switch domains share the table).
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readSettingRaw, writeSetting, type ReportDispatchDeps } from "@supra/pub/research";
import {
  getReportDispatchHitlD1,
  setReportDispatchHitlD1,
} from "../src/supra/supraset/core/settings/hitl";
import type { AsyncSettingsPort } from "../src/supra/supraset/core/settings/settingsPort";
import {
  settingReadFromEnv,
  settingWriteFromEnv,
  setScreeningSetting,
  readScreeningControls,
  SCREENING_FLAG_KEYS,
} from "../src/services/screeningFlags";
import { CORPUS_SYNC_LAST_RUN_KEY } from "../src/supra/suprakno/corpusSync";
import {
  setGovernedHalt,
  seedGovernanceHalt,
} from "../src/data/governedHalt";
import { InMemoryGovernanceAdapter } from "../src/data/inMemoryGovernanceAdapter";
import type {
  GovernanceHaltRow,
  GovernanceProjectionWriter,
} from "../src/data/governancePorts";
import {
  ADAPTATION_KILL_SWITCH_KEY,
  isAdaptationHalted,
} from "../src/services/adaptationAudit";
import { D1EnrichmentStore } from "../src/supra/supratap/adapters/d1EnrichmentAdapter";
import { createSettingsPort } from "../src/data/createSettingsPorts";
import { FakeD1Database } from "./helpers/fakeD1";
import { ENRICHMENT_KILLSWITCH_KEY } from "../src/enrichment/enrichmentPorts";

/** node:sqlite-backed SqlStorage double (step-4d harness shape). */
class SqliteTestStorage {
  private db = new DatabaseSync(":memory:");
  exec(query: string, ...args: unknown[]): unknown[] {
    const stmt = this.db.prepare(query);
    const verb = query.trimStart().slice(0, 6).toUpperCase();
    if (verb === "SELECT" || query.trimStart().toUpperCase().startsWith("PRAGMA")) {
      return stmt.all(...(args as any[])) as unknown[];
    }
    const info = stmt.run(...(args as any[]));
    return [{ rowsWritten: Number(info.changes) }];
  }
  tableNames(): string[] {
    const rows = this.exec(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    ) as Array<{ name: string }>;
    return rows.map((r) => r.name);
  }
  raw(query: string, ...args: unknown[]): unknown[] {
    return this.exec(query, ...args);
  }
}

const SETTINGS_DDL =
  "CREATE TABLE IF NOT EXISTS mas_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)";

/** A reportDispatch ctx carrying the D1 binding (#7530). */
function dispatchCtx(db: FakeD1Database): ReportDispatchDeps {
  return { env: { AGENT_DB: db } } as unknown as ReportDispatchDeps;
}

describe("reportDispatch settings doors (D1, #7530)", () => {
  it("writeSetting then readSettingRaw round-trips; overwrite keeps one row", async () => {
    const db = new FakeD1Database();
    const ctx = dispatchCtx(db);
    await writeSetting(undefined, undefined, ctx, "pipeline.key", "v1");
    expect(await readSettingRaw(undefined, undefined, ctx, "pipeline.key")).toBe("v1");
    await writeSetting(undefined, undefined, ctx, "pipeline.key", "v2");
    expect(await readSettingRaw(undefined, undefined, ctx, "pipeline.key")).toBe("v2");
    const row = db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM mas_settings WHERE key = ?")
      .get("pipeline.key") as { n: number };
    expect(Number(row.n)).toBe(1);
    expect(await readSettingRaw(undefined, undefined, ctx, "absent.key")).toBeNull();
  });

  it("readSettingRaw is fail-soft: an unbound store reads as null", async () => {
    const ctx = { env: {} } as unknown as ReportDispatchDeps;
    expect(await readSettingRaw(undefined, undefined, ctx, "any.key")).toBeNull();
  });

  it("HITL toggle (#7577: SupraSet D1): unset reads enabled (default ON); explicit 0 disables; 1 re-enables", async () => {
    const rows = new Map<string, string>();
    const port: AsyncSettingsPort = {
      get: async (key) => rows.get(key) ?? null,
      set: async (key, value) => { rows.set(key, value); },
      has: async (key) => rows.has(key),
      delete: async (key) => rows.delete(key),
    };
    expect(await getReportDispatchHitlD1(port)).toBe(true);
    await setReportDispatchHitlD1(port, false);
    expect(await getReportDispatchHitlD1(port)).toBe(false);
    await setReportDispatchHitlD1(port, true);
    expect(await getReportDispatchHitlD1(port)).toBe(true);
  });
});

describe("screeningFlags factories (D1, #7530)", () => {
  it("read of an absent key returns null, not a throw (pre-deployed schema)", async () => {
    const db = new FakeD1Database();
    const read = settingReadFromEnv({ AGENT_DB: db as never });
    expect(await read(SCREENING_FLAG_KEYS.rolloutStage)).toBeNull();
  });

  it("write/read round-trip; controls snapshot reflects the writes", async () => {
    const db = new FakeD1Database();
    const read = settingReadFromEnv({ AGENT_DB: db as never });
    const write = settingWriteFromEnv({ AGENT_DB: db as never });
    await setScreeningSetting(write, SCREENING_FLAG_KEYS.rolloutStage, "paper");
    await write(SCREENING_FLAG_KEYS.channelsEnabled, "on");
    const controls = await readScreeningControls(read);
    expect(controls.rolloutStage).toBe("paper");
    expect(controls.channelsEnabled).toBe(true);
    expect(controls.scheduledPaused).toBe(false);
  });

  it("setScreeningSetting rejects an unknown rollout stage before writing", async () => {
    const db = new FakeD1Database();
    const write = settingWriteFromEnv({ AGENT_DB: db as never });
    await expect(
      setScreeningSetting(write, SCREENING_FLAG_KEYS.rolloutStage, "everywhere"),
    ).rejects.toThrow(/Invalid rollout stage/);
    expect(
      await settingReadFromEnv({ AGENT_DB: db as never })(
        SCREENING_FLAG_KEYS.rolloutStage,
      ),
    ).toBeNull();
  });

  it("corpus-sync marker: the route's factory write is readable back", async () => {
    const db = new FakeD1Database();
    await settingWriteFromEnv({ AGENT_DB: db as never })(
      CORPUS_SYNC_LAST_RUN_KEY,
      "2026-10-30T00:00:00.000Z",
    );
    expect(
      await settingReadFromEnv({ AGENT_DB: db as never })(
        CORPUS_SYNC_LAST_RUN_KEY,
      ),
    ).toBe("2026-10-30T00:00:00.000Z");
  });
});

/** A D1 handle that records statement verbs into a shared order log. */
function recordingDb(db: FakeD1Database, log: string[]): FakeD1Database {
  return {
    prepare(sql: string) {
      log.push(`d1:${sql.trimStart().slice(0, 6).toUpperCase()}`);
      return db.prepare(sql);
    },
    batch: db.batch.bind(db),
  } as unknown as FakeD1Database;
}

function readKillSwitch(db: FakeD1Database): string | null {
  const row = db.sqlite
    .prepare("SELECT value FROM mas_settings WHERE key = ?")
    .get(ADAPTATION_KILL_SWITCH_KEY) as { value: string } | undefined;
  return row?.value ?? null;
}

function recordingWriter(
  inner: InMemoryGovernanceAdapter,
  log: string[]
): GovernanceProjectionWriter {
  return {
    async recordHalt(row: GovernanceHaltRow) {
      log.push("mirror:recordHalt");
      return inner.recordHalt(row);
    },
  };
}

const HALT_INPUT = {
  tenantId: "primary",
  setBy: "tester",
  reason: "characterization",
  nowMs: 5000,
} as const;

describe("governedHalt dual-write protocol (D1, #7530)", () => {
  it("SET order: mirror first, then the D1 setting; both read halted after", async () => {
    const db = new FakeD1Database();
    const log: string[] = [];
    const mirror = new InMemoryGovernanceAdapter();
    await setGovernedHalt({
      ...HALT_INPUT,
      db: recordingDb(db, log) as never,
      writer: recordingWriter(mirror, log),
      state: "halted",
    });
    expect(log[0]).toBe("mirror:recordHalt");
    expect(log.slice(1).every((e) => e.startsWith("d1:"))).toBe(true);
    expect(log.length).toBeGreaterThan(1);
    expect(readKillSwitch(db)).toBe("on");
    expect(await mirror.isHalted("primary")).toBe(true);
    expect(await isAdaptationHalted({ AGENT_DB: db } as never)).toBe(true);
  });

  it("CLEAR order: D1 setting first, then the mirror; both read clear after", async () => {
    const db = new FakeD1Database();
    const mirror = new InMemoryGovernanceAdapter();
    await setGovernedHalt({
      ...HALT_INPUT,
      db: db as never,
      writer: mirror,
      state: "halted",
    });
    const log: string[] = [];
    await setGovernedHalt({
      ...HALT_INPUT,
      db: recordingDb(db, log) as never,
      writer: recordingWriter(mirror, log),
      state: "clear",
      nowMs: 6000,
    });
    expect(log[log.length - 1]).toBe("mirror:recordHalt");
    expect(log.slice(0, -1).every((e) => e.startsWith("d1:"))).toBe(true);
    expect(readKillSwitch(db)).toBe("off");
    expect(await mirror.isHalted("primary")).toBe(false);
    expect(await isAdaptationHalted({ AGENT_DB: db } as never)).toBe(false);
  });

  it("SET with a failing mirror: D1 untouched, error surfaces", async () => {
    const db = new FakeD1Database();
    const log: string[] = [];
    const failing: GovernanceProjectionWriter = {
      async recordHalt() {
        throw new Error("mirror unavailable");
      },
    };
    await expect(
      setGovernedHalt({
        ...HALT_INPUT,
        db: recordingDb(db, log) as never,
        writer: failing,
        state: "halted",
      }),
    ).rejects.toThrow(/mirror unavailable/);
    expect(log).toEqual([]);
    expect(readKillSwitch(db)).toBeNull();
  });

  it("SET with an unbound D1: mirror already halted, error surfaces (fail closed)", async () => {
    const mirror = new InMemoryGovernanceAdapter();
    await expect(
      setGovernedHalt({
        ...HALT_INPUT,
        db: undefined,
        writer: mirror,
        state: "halted",
      }),
    ).rejects.toThrow(/AGENT_DB/);
    expect(await mirror.isHalted("primary")).toBe(true);
  });

  it("CLEAR with a failing mirror: D1 cleared first, mirror still halted (safe side)", async () => {
    const db = new FakeD1Database();
    const mirror = new InMemoryGovernanceAdapter();
    await setGovernedHalt({
      ...HALT_INPUT,
      db: db as never,
      writer: mirror,
      state: "halted",
    });
    const failing: GovernanceProjectionWriter = {
      async recordHalt() {
        throw new Error("mirror unavailable");
      },
    };
    await expect(
      setGovernedHalt({
        ...HALT_INPUT,
        db: db as never,
        writer: failing,
        state: "clear",
        nowMs: 6000,
      }),
    ).rejects.toThrow(/mirror unavailable/);
    expect(readKillSwitch(db)).toBe("off");
    expect(await mirror.isHalted("primary")).toBe(true);
  });

  it("CLEAR with an unbound D1: nothing changes (mirror untouched), error surfaces", async () => {
    const mirror = new InMemoryGovernanceAdapter();
    let mirrorCalls = 0;
    const counting: GovernanceProjectionWriter = {
      async recordHalt(row: GovernanceHaltRow) {
        mirrorCalls++;
        return mirror.recordHalt(row);
      },
    };
    const db = new FakeD1Database();
    await setGovernedHalt({
      ...HALT_INPUT,
      db: db as never,
      writer: counting,
      state: "halted",
    });
    mirrorCalls = 0;
    await expect(
      setGovernedHalt({
        ...HALT_INPUT,
        db: undefined,
        writer: counting,
        state: "clear",
        nowMs: 6000,
      }),
    ).rejects.toThrow(/AGENT_DB/);
    expect(mirrorCalls).toBe(0);
    expect(await mirror.isHalted("primary")).toBe(true);
  });

  it("seed reads the D1 state and never writes the D1 setting", async () => {
    const db = new FakeD1Database();
    db.sqlite
      .prepare(
        "INSERT INTO mas_settings (key, value, updated_at) VALUES (?, ?, ?)",
      )
      .run(ADAPTATION_KILL_SWITCH_KEY, "on", "2026-01-01T00:00:00.000Z");
    const mirror = new InMemoryGovernanceAdapter();
    const log: string[] = [];
    const result = await seedGovernanceHalt({
      db: recordingDb(db, log) as never,
      writer: mirror,
      tenantId: "primary",
      setBy: "tester",
      nowMs: 7000,
    });
    expect(result).toEqual({ seeded: true, state: "halted" });
    expect(log.filter((e) => e !== "d1:SELECT")).toEqual([]);
    const again = await seedGovernanceHalt({
      db: db as never,
      writer: mirror,
      tenantId: "primary",
      setBy: "tester",
      nowMs: 8000,
    });
    expect(again.seeded).toBe(false);
  });
});

describe("enrichment killswitch (D1, #7530)", () => {
  it("setKillswitch writes the key; getKillswitchState reads it back", async () => {
    const db = new FakeD1Database();
    const store = new D1EnrichmentStore(db as never, undefined, {
      settings: createSettingsPort(db as never),
    });
    expect(await store.getKillswitchState()).toBe("clear");
    expect(await store.setKillswitch("halted", "tester", "drill")).toBe("halted");
    expect(await store.getKillswitchState()).toBe("halted");
    const row = db.sqlite
      .prepare("SELECT value FROM mas_settings WHERE key = ?")
      .get(ENRICHMENT_KILLSWITCH_KEY) as { value: string };
    expect(row.value).toBe("on");
    await store.setKillswitch("clear", "tester", "drill over");
    expect(await store.getKillswitchState()).toBe("clear");
  });

  it("killswitch read is fail-closed: a broken settings read reads halted", async () => {
    const db = new FakeD1Database();
    const broken = {
      get: async () => {
        throw new Error("storage gone");
      },
      set: async () => {},
    };
    const store = new D1EnrichmentStore(db as never, undefined, {
      settings: broken as never,
    });
    expect(await store.getKillswitchState()).toBe("halted");
    // No settings port wired at all also fails closed (#7530).
    expect(await new D1EnrichmentStore(db as never).getKillswitchState()).toBe(
      "halted",
    );
  });
});
