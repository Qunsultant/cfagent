/**
 * Issue #6722 — the mesh-door dispatch join (piece 2, server side).
 *
 * A stuck feed dispatch shows up as pipeline "idle" while its
 * async-job row sits at "running". The join (attachFeedJobDispatch,
 * meshDoors) reports pipeline.state "running" with a separate
 * `stuck` flag — never a new "stuck" state, so Cancel keeps gating
 * on state — and fills runStartedAt from the dispatch row when the
 * door has none.
 *
 * Fixture rows only — never production data. The bridge is a stub
 * over the same read the sweep uses (ports.read.listRunning).
 */
import { describe, it, expect } from "vitest";
import {
  attachFeedJobDispatch,
  type FeedJobDispatchReadBridge,
} from "../../../../src/supra/supraflo/core/pipelineGatewayOperations";
import { feedJobDispatchBridgeFromContext } from "@supra/flo/operations";
import type { FeedJobSurfaceView } from "@supra/tap";
import type { McpToolContext } from "../../../../src/patterns/interfaces";

const JOB_ID = "yahoo-technicals";
const SESSION_ID = "test-session";
const STARTED_AT = "2026-11-28T12:00:00.000Z";
const NOW_45M = Date.parse("2026-11-28T12:45:00.000Z");
const NOW_5M = Date.parse("2026-11-28T12:05:00.000Z");

function view(overrides: Partial<FeedJobSurfaceView> = {}): FeedJobSurfaceView {
  return {
    jobId: JOB_ID,
    sourceId: "yahoo",
    dataset: "technicals",
    label: "Yahoo technicals — Nasdaq-100",
    feed: null,
    pipeline: {
      state: "idle",
      currentRunId: null,
      runStartedAt: null,
      lastRunStatus: null,
      lastRunAt: null,
      lastError: null,
      stages: [],
    },
    nextScheduledRun: null,
    schedule: null,
    ...overrides,
  };
}

function dispatchRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    job_id: "async-job-1",
    session_id: SESSION_ID,
    capability: "http.request",
    display_name: "feed dispatch",
    status: "running",
    started_at: STARTED_AT,
    stuck_alerted_at: null,
    last_activity_at: STARTED_AT,
    created_at: STARTED_AT,
    host_version: null,
    payload_json: JSON.stringify({
      method: "POST",
      pathAndQuery: `/data-providers/yahoo/feed-jobs/${JOB_ID}/run`,
    }),
    ...overrides,
  };
}

function bridge(rows: Array<Record<string, unknown>>): FeedJobDispatchReadBridge {
  return {
    ports: {
      read: {
        listRunning: async () => rows,
      },
    } as never,
    sessionId: SESSION_ID,
  };
}

describe("6722 attachFeedJobDispatch", () => {
  it("idle pipeline + 45-minute-old running dispatch → state running, stuck, runStartedAt from the row", async () => {
    const joined = await attachFeedJobDispatch({}, view(), bridge([dispatchRow()]), NOW_45M);
    expect(joined.pipeline?.state).toBe("running");
    expect(joined.pipeline?.stuck).toBe(true);
    expect(joined.pipeline?.runStartedAt).toBe(STARTED_AT);
  });

  it("stuck claim beats age: a young row with stuck_alerted_at is stuck", async () => {
    const joined = await attachFeedJobDispatch(
      {},
      view(),
      bridge([dispatchRow({ stuck_alerted_at: "2026-11-28T12:31:00.000Z" })]),
      NOW_5M,
    );
    expect(joined.pipeline?.state).toBe("running");
    expect(joined.pipeline?.stuck).toBe(true);
  });

  it("young row without a claim is running but not stuck", async () => {
    const joined = await attachFeedJobDispatch({}, view(), bridge([dispatchRow()]), NOW_5M);
    expect(joined.pipeline?.state).toBe("running");
    expect(joined.pipeline?.stuck).toBe(false);
    expect(joined.pipeline?.runStartedAt).toBe(STARTED_AT);
  });

  it("keeps the door's runStartedAt when present", async () => {
    const doorStartedAt = "2026-11-28T11:58:00.000Z";
    const joined = await attachFeedJobDispatch(
      {},
      view({
        pipeline: {
          state: "idle",
          currentRunId: "run-1",
          runStartedAt: doorStartedAt,
          lastRunStatus: null,
          lastRunAt: null,
          lastError: null,
          stages: [],
        },
      }),
      bridge([dispatchRow()]),
      NOW_45M,
    );
    expect(joined.pipeline?.runStartedAt).toBe(doorStartedAt);
  });

  it("already-running pipeline keeps its state and gains the flag", async () => {
    const joined = await attachFeedJobDispatch(
      {},
      view({
        pipeline: {
          state: "running",
          currentRunId: "run-1",
          runStartedAt: STARTED_AT,
          lastRunStatus: null,
          lastRunAt: null,
          lastError: null,
          stages: [],
        },
      }),
      bridge([dispatchRow()]),
      NOW_45M,
    );
    expect(joined.pipeline?.state).toBe("running");
    expect(joined.pipeline?.stuck).toBe(true);
  });

  it("terminal pipeline state is the pipeline's own verdict — no override, no flag", async () => {
    const joined = await attachFeedJobDispatch(
      {},
      view({
        pipeline: {
          state: "completed",
          currentRunId: "run-1",
          runStartedAt: STARTED_AT,
          lastRunStatus: "completed",
          lastRunAt: STARTED_AT,
          lastError: null,
          stages: [],
        },
      }),
      bridge([dispatchRow()]),
      NOW_45M,
    );
    expect(joined.pipeline?.state).toBe("completed");
    expect(joined.pipeline?.stuck).toBe(undefined);
  });

  it("matches the MCP run_feed_job shape too", async () => {
    const row = dispatchRow({
      capability: "mcp.tool",
      payload_json: JSON.stringify({
        toolName: "mcp_flo_run_feed_job",
        arguments: { source: JOB_ID },
      }),
    });
    const joined = await attachFeedJobDispatch({}, view(), bridge([row]), NOW_45M);
    expect(joined.pipeline?.state).toBe("running");
    expect(joined.pipeline?.stuck).toBe(true);
  });

  it("no matching row → view unchanged", async () => {
    const other = dispatchRow({
      payload_json: JSON.stringify({
        method: "POST",
        pathAndQuery: "/data-providers/yahoo/feed-jobs/yahoo-quotes/run",
      }),
    });
    const input = view();
    expect(await attachFeedJobDispatch({}, input, bridge([other]), NOW_45M)).toEqual(input);
  });

  it("non-dispatch row → view unchanged", async () => {
    const row = dispatchRow({
      capability: "http.request",
      payload_json: JSON.stringify({
        method: "GET",
        pathAndQuery: "/data-providers/yahoo",
      }),
    });
    const input = view();
    expect(await attachFeedJobDispatch({}, input, bridge([row]), NOW_45M)).toEqual(input);
  });

  it("no bridge → view unchanged", async () => {
    const input = view();
    expect(await attachFeedJobDispatch({}, input, undefined, NOW_45M)).toEqual(input);
  });

  it("pipeline null → view unchanged (catalog fallback has no pipeline to correct)", async () => {
    const input = view({ pipeline: null });
    expect(await attachFeedJobDispatch({}, input, bridge([dispatchRow()]), NOW_45M)).toEqual(input);
  });

  it("join failure → view unchanged (the panel never fails because the join did)", async () => {
    const failing: FeedJobDispatchReadBridge = {
      ports: {
        read: {
          listRunning: async () => {
            throw new Error("store down");
          },
        },
      } as never,
      sessionId: SESSION_ID,
    };
    const input = view();
    expect(await attachFeedJobDispatch({}, input, failing, NOW_45M)).toEqual(input);
  });
});

describe("6722 feedJobDispatchBridgeFromContext", () => {
  it("builds a bridge from the context's AGENT_DB binding and session id", async () => {
    const context = {
      env: { AGENT_DB: { prepare: () => ({}) } },
      storage: { sql: {} },
      sessionId: SESSION_ID,
    } as unknown as McpToolContext;
    const result = feedJobDispatchBridgeFromContext(context);
    expect(result?.sessionId).toBe(SESSION_ID);
    expect(typeof result?.ports.read.listRunning).toBe("function");
  });

  it("no AGENT_DB binding or session id → undefined (reads unjoined)", async () => {
    expect(
      feedJobDispatchBridgeFromContext({
        env: {},
        storage: {},
        sessionId: SESSION_ID,
      } as unknown as McpToolContext),
    ).toBe(undefined);
    expect(
      feedJobDispatchBridgeFromContext({
        env: {},
        storage: { sql: {} },
      } as unknown as McpToolContext),
    ).toBe(undefined);
  });
});
