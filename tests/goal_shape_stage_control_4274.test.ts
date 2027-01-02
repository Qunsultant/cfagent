/**
 * Goal-shape stage control now uses the shared D1 engine stores. This
 * pins that a goal run is addressable by chat control from the same
 * D1 residency used by its dispatch, including re-run/run/resume and
 * stop/cancel behavior on a completed stage.
 */
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import type { SqlStorage } from "../src/orm";
import {
  optionsEngineStoresFromD1,
  optionsStageStorageFromArtifactsDeferred,
  runOptionsScreenViaEngine,
} from "../src/supra/supraflo/workflows/optionsScreenEngine";
import {
  memoryStageClaims,
  memoryStageStorage,
} from "../src/supra/supraflo/workflows/optionsScreenWorkflow";
import {
  createOptionsScreenPorts,
  type OptionsStageStorage,
} from "../src/supra/supraflo/workflows/optionsScreenPorts";
import {
  controlOptionsStage,
  OptionsStageControlError,
} from "../src/supra/supraflo/core/optionsStageControl";
import { createGoalOptionsLegDelivery } from "../src/supra/supraflo/workflows/goalOptionsLeg";
import { DynamicOptionsScreener } from "../src/trading/optionsScreener";
import { MockD1Database } from "./mock-d1";
import type { ETradeOptionChain, ETradeOptionExpireDate } from "../src/types";

function expiryAtDte(dte: number): ETradeOptionExpireDate {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dte));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function makeChain(symbol: string): ETradeOptionChain {
  const expiry = expiryAtDte(30);
  return {
    symbol,
    underlyingPrice: 100,
    selectedExpiry: { year: expiry.year, month: expiry.month, day: expiry.day },
    pairs: [
      {
        call: {
          symbol,
          optionType: "CALL",
          strikePrice: 100,
          bid: 1.0,
          ask: 1.2,
          openInterest: 500,
          volume: 100,
          impliedVolatility: 0.25,
        },
        put: {
          symbol,
          optionType: "PUT",
          strikePrice: 100,
          bid: 1.0,
          ask: 1.2,
          openInterest: 500,
          volume: 100,
          impliedVolatility: 0.25,
        },
      },
    ],
  } as unknown as ETradeOptionChain;
}

/** The node:sqlite DO-storage double (tests/feed_pipeline_host_3543 idiom). */
class SqliteTestStorage {
  readonly sqlite = new DatabaseSync(":memory:");
  exec(query: string, ...params: unknown[]): unknown[] {
    const stmt = this.sqlite.prepare(query);
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return stmt.all(...(params as never[])) as unknown[];
    }
    stmt.run(...(params as never[]));
    return [];
  }
}

function makeDoStorage(): {
  sql: SqlStorage;
  storage: OptionsStageStorage & { sql: SqlStorage };
} {
  const sql = new SqliteTestStorage() as unknown as SqlStorage;
  const blob = memoryStageStorage();
  return { sql, storage: { ...blob, sql } };
}

async function expectControlError(
  promise: Promise<unknown>,
  code: string,
): Promise<OptionsStageControlError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(OptionsStageControlError);
    expect((error as OptionsStageControlError).code).toBe(code);
    return error as OptionsStageControlError;
  }
  throw new Error(`expected a control refusal with code ${code}, but the call succeeded`);
}

/**
 * The real goal leg, as dispatched by runGoalOptionsLegViaWorkflow
 * (goalDrivenScreen.ts): a goalPlan request + the goal leg's
 * shapeReport/deliver (createGoalOptionsLegDelivery), over D1-backed
 * engine stores so the job is durable and addressable. The goal leg omits the canonical store (the goal run's
 * row is the single canonical home, #783) — the persist stage records
 * the decided omission (created:false) and the goal leg's shapeReport
 * reads the in-memory canonical record from the artifact.
 */
async function dispatchGoal(
  storage: OptionsStageStorage,
  runId: string,
  d1: MockD1Database,
) {
  const request = {
    assetClass: "options",
    runIdentity: { runId },
    trigger: "manual",
    classInput: {
      goalPlan: {
        optionsFilter: { underlyingSymbols: ["AAPL"] },
        structures: ["long_call"],
        goalRunId: `goal-screen:${runId}`,
      },
    },
  };
  const engineStores = optionsEngineStoresFromD1(
    d1 as unknown as D1Database,
    { AGENT_DB: d1 },
  );
  const stageStorageScope = {};
  const stageStorage = optionsStageStorageFromArtifactsDeferred(
    engineStores.stores.artifacts,
    stageStorageScope,
  );
  const outcome = await runOptionsScreenViaEngine(
    { runId, userLogin: "tester", request },
    {
      stages: createOptionsScreenPorts({
        screener: new DynamicOptionsScreener(undefined),
        storage: stageStorage,
        ...createGoalOptionsLegDelivery({ goalRunId: `goal-screen:${runId}` }),
      }),
      claims: memoryStageClaims(),
      queue: null,
      // #6101: the engine settlement records the run to D1;
      // without AGENT_DB the recorder fails closed.
      engineStores,
      stageStorageScope,
    },
  );
  return { ...outcome, storage: stageStorage };
}

describe("goal-shape stage control (#4274, decided-not-to)", () => {
  it("a goal-shape run dispatches through the engine and completes (the real goal leg)", async () => {
    DynamicOptionsScreener.setTestChainsFixture({ AAPL: makeChain("AAPL") });
    try {
      const { sql, storage } = makeDoStorage();
      const d1 = new MockD1Database();
      const runId = "control-goal:1";
      const outcome = await dispatchGoal(storage, runId, d1);
      expect(outcome.outcome).toBe("completed");
      // The goal leg's shapeReport ran: its report section is the
      // shapeReport artifact, carrying the goal run id + the leg.
      // The artifact is the stage output { terminal, report }.
      const stored = await outcome.storage.get<{
        report?: { goalRunId?: string; leg?: string };
      }>(`options:${runId}:shapeReport`);
      expect(stored?.report?.goalRunId).toBe(`goal-screen:${runId}`);
      expect(stored?.report?.leg).toBe("options");
    } finally {
      DynamicOptionsScreener.clearTestChainsFixture();
    }
  });

  it("a goal-shape run is controlled through its D1 artifacts", async () => {
    DynamicOptionsScreener.setTestChainsFixture({ AAPL: makeChain("AAPL") });
    try {
      const { sql, storage } = makeDoStorage();
      const d1 = new MockD1Database();
      const runId = "control-goal:2";
      expect((await dispatchGoal(storage, runId, d1)).outcome).toBe("completed");
      const rerun = await controlOptionsStage({
        sql,
        env: { AGENT_DB: d1 },
        storage,
        runId,
        stage: "screen",
        operation: "rerun",
        userLogin: "tester",
      });
      expect(rerun.state).toBe("completed");
      expect(rerun.requestShape).toBe("goal");
      expect(rerun.stageUnits.map((unit) => unit.status)).toEqual(["completed"]);
      await expectControlError(
        controlOptionsStage({
          sql,
          env: { AGENT_DB: d1 },
          storage,
          runId,
          stage: "screen",
          operation: "run",
          userLogin: "tester",
        }),
        "stage_already_completed",
      );
      await expectControlError(
        controlOptionsStage({
          sql,
          env: { AGENT_DB: d1 },
          storage,
          runId,
          stage: "screen",
          operation: "resume",
          userLogin: "tester",
        }),
        "stage_not_resumable",
      );
    } finally {
      DynamicOptionsScreener.clearTestChainsFixture();
    }
  });

  it("stop/cancel on a goal-shape run are NOT blocked by the goal guard (they reach the engine)", async () => {
    DynamicOptionsScreener.setTestChainsFixture({ AAPL: makeChain("AAPL") });
    try {
      const { sql, storage } = makeDoStorage();
      const d1 = new MockD1Database();
      const runId = "control-goal:3";
      expect((await dispatchGoal(storage, runId, d1)).outcome).toBe("completed");
      // Stop/cancel reach the D1 engine, which refuses them on a
      // completed stage.
      const stopped = await expectControlError(
        controlOptionsStage({
          sql,
          env: { AGENT_DB: d1 },
          storage,
          runId,
          stage: "screen",
          operation: "stop",
          userLogin: "tester",
        }),
        "stage_not_stoppable",
      );
      expect(stopped.message).toContain(runId);
      await expectControlError(
        controlOptionsStage({
          sql,
          env: { AGENT_DB: d1 },
          storage,
          runId,
          stage: "screen",
          operation: "cancel",
          userLogin: "tester",
        }),
        "stage_not_cancellable",
      );
    } finally {
      DynamicOptionsScreener.clearTestChainsFixture();
    }
  });
});
