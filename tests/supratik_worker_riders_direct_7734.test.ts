/**
 * Issue #7734 — Worker-cron tick riders direct (behaviour proof,
 * CISO #8116/#7770 QA direction: behaviour tests, no hand pins).
 *
 * The Worker tick used to POST all five riders to the Orchestrator
 * stub. With `tickRiderFetch` wired to the direct door
 * (`createDirectTickFetch` / `createWorkerTickFetch`), reflection,
 * reports-index-backfill, the lifecycle digest, and the outcome
 * recorder run in process; adaptation runs its route handler in
 * process too (deprecated-archive-all domain C); ONLY corpus-sync
 * falls through to the legacy stub fetch (named residue: corpus
 * meta Orchestrator storage).
 *
 * Retention is NOT swapped in this slice: the Worker retention
 * entry still POSTs trigger-retention to the Orchestrator (its
 * pass needs the DO-host tables/schedules context — no clean
 * Worker `runRetentionDirect` host exists yet), proven below so
 * the residue is behaviour, not a comment.
 */
import { describe, expect, it, vi } from "vitest";

const mockDispatchDiscreteJob = vi.hoisted(() =>
  vi.fn(async () => ({ outcome: { outcome: "success" } })),
);
vi.mock("../src/services/discreteJobDispatch", () => ({
  dispatchDiscreteJob: mockDispatchDiscreteJob,
}));

import {
  runRetentionEntryPoint,
  runTickEntryPoint,
  type CronDispatchRecordInput,
  type CronEntryPointDeps,
} from "../src/services/consolidatedCronEntries";
import { createDirectTickFetch } from "../src/supra/supratik/core/tick";
import { createWorkerTickFetch } from "../src/supra/supratik/core/workerTick";
import { InMemoryObservabilityAdapter } from "../src/observability/inMemoryObservabilityAdapter";
import type { Env } from "../src/types";

const SERVICE_LOGIN = "svc-background";
const env = { SERVICE_USER_LOGIN: SERVICE_LOGIN } as unknown as Env;

function makeDeps(
  overrides: Partial<CronEntryPointDeps>,
): { deps: CronEntryPointDeps; records: CronDispatchRecordInput[] } {
  const records: CronDispatchRecordInput[] = [];
  const deps: CronEntryPointDeps = {
    cron: "*/30 * * * *",
    entryPoint: "tick",
    serviceUserLogin: SERVICE_LOGIN,
    serviceProvisioned: true,
    orchestrator: {
      fetch: async () => {
        throw new Error("orchestrator stub must not be called directly");
      },
    },
    scheduledAgent: {},
    unifiedTick: async () => ({ fired: 0, skipped: 0, errors: [] }) as never,
    renewTokens: async () => undefined,
    createSink: () => new InMemoryObservabilityAdapter(),
    slackPoster: async () => undefined,
    dispatchAndAwait: async (promise) => {
      await promise;
    },
    recordDispatch: async (input) => {
      records.push(input);
    },
    now: () => new Date(),
    logError: () => undefined,
    logInfo: () => undefined,
    ...overrides,
  };
  return { deps, records };
}

describe("#7734 Worker tick riders direct", () => {
  it("runs reflection/adaptation/backfill/digest/outcome in process; legacy fallthrough is only corpus-sync", async () => {
    mockDispatchDiscreteJob.mockClear();
    const legacyPaths: string[] = [];
    const auditTypes: string[] = [];
    const tickRiderFetch = createDirectTickFetch({
      env,
      userLogin: SERVICE_LOGIN,
      getOrm: () => undefined as never,
      readSettingRaw: async () => null,
      audit: (type) => {
        auditTypes.push(type);
      },
      getScreenerDoors: () => ({}) as never,
      persistScreenerReportCanonical: async () => undefined,
      getAutopilotState: async () => ({ running: false }),
      incrementAutopilotOrdersToday: async () => undefined,
      schedule: async () => ({}) as never,
      cancelSchedule: async () => false,
      // Adaptation runs in process; its track-record leg fails so
      // the observer must record that failure through the DIRECT
      // outcome door (audit), never through the legacy stub.
      getResearchAgent: () =>
        ({
          getTrackRecord: async () => {
            throw new Error("adaptation leg failed");
          },
          getResearchConfig: async () => null,
        }) as never,
      writeSetting: async () => undefined,
      legacyFetch: async (request) => {
        const path = new URL(request.url).pathname;
        legacyPaths.push(path);
        return new Response("{}", { status: 200 });
      },
    });
    const { deps, records } = makeDeps({ tickRiderFetch });

    await runTickEntryPoint(deps);

    // Legacy fallthrough: exactly corpus-sync.
    expect(legacyPaths).toEqual(["/knowledge/corpus-sync"]);
    // Reports backfill + digest dispatched as discrete jobs in process.
    expect(
      mockDispatchDiscreteJob.mock.calls.map((call) => call[1]),
    ).toEqual(["reports-index-backfill", "lifecycle-digest"]);
    // Reflection ran in process (its outcome audit landed) and the
    // adaptation failure was recorded through the direct outcome
    // recorder — both are scheduled_job.outcome audits, neither
    // touched the legacy stub (asserted by legacyPaths above).
    expect(
      auditTypes.filter((type) => type === "scheduled_job.outcome").length,
    ).toBeGreaterThanOrEqual(2);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ entryPoint: "tick", outcome: "success" });
  });

  it("createWorkerTickFetch wires the same direct door from Worker legs", async () => {
    mockDispatchDiscreteJob.mockClear();
    const legacyPaths: string[] = [];
    const fetch = createWorkerTickFetch(env, SERVICE_LOGIN, async (request) => {
      legacyPaths.push(new URL(request.url).pathname);
      return new Response("{}", { status: 200 });
    });
    const post = (path: string) =>
      fetch(new Request(`https://agent.internal${path}`, { method: "POST" }));

    const reflection = (await post("/reflection/run")) as Response;
    expect(reflection.status).toBe(200);
    await post("/trading/reports/index-backfill-sweep");
    await post("/lifecycle/digest/run-due");
    const adaptation = (await post("/adaptation/weights/run")) as Response;
    // In process: no RESEARCH_AGENT binding in this env, so the
    // handler answers its named 503 instead of delegating.
    expect(adaptation.status).toBe(503);
    await post("/knowledge/corpus-sync");

    expect(legacyPaths).toEqual(["/knowledge/corpus-sync"]);
    expect(
      mockDispatchDiscreteJob.mock.calls.map((call) => call[1]),
    ).toEqual(["reports-index-backfill", "lifecycle-digest"]);
  });

  it("retention entry remains on the Orchestrator POST (named residue, not swapped)", async () => {
    const paths: string[] = [];
    const { deps, records } = makeDeps({
      cron: "0 4 * * *",
      entryPoint: "retention",
      orchestrator: {
        fetch: async (request) => {
          paths.push(new URL(request.url).pathname);
          return new Response(JSON.stringify({ pruned: 1 }), { status: 200 });
        },
      },
    });
    await runRetentionEntryPoint(deps);
    expect(paths).toEqual(["/schedules/trigger-retention"]);
    expect(records[0]).toMatchObject({
      entryPoint: "retention",
      outcome: "success",
    });
  });
});
