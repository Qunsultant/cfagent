/**
 * Issue #1888: enrichment store — run persistence, killswitch
 * set/get, fail-closed reads, audit on state change.
 */
import { describe, expect, it } from "vitest";
import { InMemoryEnrichmentStore } from "../src/enrichment/enrichmentStore";
import { D1EnrichmentStore } from "../src/supra/supratap/adapters/d1EnrichmentAdapter";
import { FakeD1Database } from "./helpers/fakeD1";
import type { EnrichmentRunRecord } from "../src/enrichment/enrichmentPorts";

function run(id: string): EnrichmentRunRecord {
  return {
    id,
    jobId: "job-1",
    stage: "feed",
    provider: "yahoo",
    mode: "yahoo",
    minuteTimeframe: "1Min",
    symbolsRequested: 1,
    symbolsServed: 1,
    barsFetched: 5,
    dailyBars: 2,
    minuteBars: 3,
    fallbacks: 0,
    errors: [],
    partial: false,
    stopped: false,
    breakerState: [],
    killswitchState: "clear",
    createdAt: new Date(0).toISOString(),
    results: [],
  };
}

/** Async settings port stand-in (killswitch key only, G-7 owner). */
function mockSettings() {
  const settings = new Map<string, string>();
  return {
    settings,
    get: async (key: string) => settings.get(key) ?? null,
    set: async (key: string, value: string) => {
      settings.set(key, value);
    },
  };
}

describe("D1EnrichmentStore", () => {
  it("persists and lists runs", async () => {
    const store = new D1EnrichmentStore(new FakeD1Database() as never, undefined, {
      settings: mockSettings(),
    });
    await store.recordRun(run("enr-1"));
    await store.recordRun(run("enr-2"));
    const listed = await store.listRuns(10);
    expect(listed).toHaveLength(2);
    expect((await store.getRun("enr-1"))?.jobId).toBe("job-1");
    expect(await store.getRun("missing")).toBeNull();
  });

  it("killswitch defaults clear, sets halted, audits, and clears again (manual only)", async () => {
    const audits: unknown[] = [];
    const store = new D1EnrichmentStore(
      new FakeD1Database() as never,
      async (t, a, p) => {
        audits.push({ t, a, p });
      },
      { settings: mockSettings() },
    );
    expect(await store.getKillswitchState()).toBe("clear");
    await store.setKillswitch("halted", "operator", "testing stop");
    expect(await store.getKillswitchState()).toBe("halted");
    expect(audits).toHaveLength(1);
    await store.setKillswitch("clear", "operator", "testing resume");
    expect(await store.getKillswitchState()).toBe("clear");
    expect(audits).toHaveLength(2);
  });

  it("killswitch read failure fails closed to halted", async () => {
    const broken = {
      get: async () => {
        throw new Error("storage down");
      },
      set: async () => {},
    };
    const store = new D1EnrichmentStore(new FakeD1Database() as never, undefined, {
      settings: broken,
    });
    expect(await store.getKillswitchState()).toBe("halted");
    // No settings port wired at all also fails closed (#7530).
    const unwired = new D1EnrichmentStore(new FakeD1Database() as never);
    expect(await unwired.getKillswitchState()).toBe("halted");
  });
});

describe("InMemoryEnrichmentStore", () => {
  it("unreadable reads fail closed and sets still audit", () => {
    const store = new InMemoryEnrichmentStore();
    store.unreadable = true;
    expect(store.getKillswitchState()).toBe("halted");
    store.unreadable = false;
    store.setKillswitch("halted", "operator", "reason");
    expect(store.getKillswitchState()).toBe("halted");
    expect(store.auditCalls).toHaveLength(1);
    expect(store.auditCalls[0].payload.state).toBe("halted");
  });
});
