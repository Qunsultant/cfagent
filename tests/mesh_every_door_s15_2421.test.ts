/**
 * Issue #2421 (Agent Mesh S15, programme #2225 G12) — every
 * capability, every door, with gate parity.
 *
 * What this suite pins:
 *  1. The capability × door census in src/agents/registry.ts
 *     (MESH_CAPABILITY_DOORS): complete (every fleet class × the
 *     five doors), and every entry honest — an exposed entry names
 *     its gate; a not-exposed entry names its reason.
 *  2. The census A2A column against the door's own sources of
 *     truth: the cards (AGENT_CARDS), the resolutions
 *     (A2A_RESOLUTIONS), the dispatch operation constants, and —
 *     the pin whose absence let #2178 silently unwire the
 *     orchestrator — the presence of `async handleA2A` on every
 *     class the census claims is A2A-exposed (and its absence on
 *     the classes it claims are not).
 *  3. The SandboxAgent A2A surface (#2253's recorded follow-up):
 *     dispatch behavior against a fake executor (the service's
 *     degraded posture carried verbatim), card/resolution/registry
 *     parity, and edge gate parity through the real dispatcher
 *     (unconfigured → 503, missing/wrong token → 401, valid token
 *     reaches the stub).
 *  4. The restored OrchestratorAgent.handleA2A: exercised on a
 *     REAL class instance over mock storage — refusal shapes for
 *     missing/unknown operations, a MAS operation end-to-end, and
 *     the JSON-RPC envelope form.
 *  5. report_asset.list on the A2A door (parity with the chat
 *     door's list since #2349), card == dispatch constant.
 *  6. The census chat column against the mesh-door command
 *     registry (the union over the six door classes equals the
 *     mesh-door family's commands, each under exactly one class),
 *     plus the gate-parity negatives: no settle/execute operation
 *     on the TradingAgent chat door, no raw paid request on the
 *     PaymentsAgent chat door.
 *  7. The agent-as-a-tool column against the only runAgentTool
 *     facet call site in src/ (ResearchExecutor, researchPublish.ts).
 */

import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  MESH_AGENTS,
  MESH_DOORS,
  MESH_CAPABILITY_DOORS,
  MESH_SURFACES,
  getSurface,
  capabilityDoor,
  capabilityDoorsForClass,
  classesExposedOn,
  getToolFamily,
} from "../src/agents/registry";
import { AGENT_CARDS, getAgentCard } from "../src/supra/supravia/core/agentCards";
import {
  SCREENER_OPERATION_NAMES,
  screenerMcpToolName,
} from "../src/supra/suprares/doors/screenerNames";
import { resolveA2AAgent, resolveA2AInstanceName } from "../src/a2a/resolution";
import { handleA2A } from "../src/a2a/index";
import { ORCHESTRATOR_A2A_OPERATIONS } from "../src/agents/orchestrator/a2aDispatch";
import {
  SANDBOX_A2A_OPERATIONS,
  dispatchSandboxA2A,
  sandboxA2AOutcome,
  type SandboxA2AExecutor,
} from "../src/agents/sandboxA2aDispatch";
import {
  REPORT_ASSET_A2A_OPERATIONS,
  dispatchReportAssetA2A,
  type ReportAssetA2AExecutor,
} from "../src/supra/supradoc/doors/a2aDispatch";
import { OrchestratorWorkerHost as OrchestratorAgent } from "../src/supra/supravia/adapters/orchestratorWorkerHost";
import { MockD1Database } from "./mock-d1";
import { MockSqlStorage } from "./mock-sql";
import type { Env } from "../src/types";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

const DOOR_IDS = MESH_DOORS.map((d) => d.id);

// ---------------------------------------------------------------------------
// 1. Census completeness and honesty of shape.
// ---------------------------------------------------------------------------

describe("capability × door census (#2421)", () => {
  it("records exactly one entry for every fleet class × every door", () => {
    // #7153: fleet classes plus SupraDoc capability doors (ReportAssetAgent retired).
    expect(MESH_CAPABILITY_DOORS.length).toBe((MESH_AGENTS.length + 1) * MESH_DOORS.length);
    for (const agent of MESH_AGENTS) {
      const entries = capabilityDoorsForClass(agent.className);
      expect(entries.map((e) => e.door).sort()).toEqual([...DOOR_IDS].sort());
    }
    const keys = MESH_CAPABILITY_DOORS.map((e) => `${e.className}:${e.door}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("every exposed entry names its gate; every not-exposed entry names its reason", () => {
    for (const entry of MESH_CAPABILITY_DOORS) {
      if (entry.status === "exposed") {
        expect(entry.gate, `${entry.className} on ${entry.door}`).toBeTruthy();
        expect(entry.gate!.length).toBeGreaterThan(10);
      } else {
        expect(entry.reason, `${entry.className} on ${entry.door}`).toBeTruthy();
        expect(entry.reason!.length).toBeGreaterThan(20);
      }
    }
  });

  it("accessors answer the S20/S16 questions: doors for a class, classes on a door", () => {
    expect(capabilityDoor("SandboxAgent", "a2a")?.status).toBe("exposed");
    // #8143 — TickerAgent retired: no door rows remain.
    expect(capabilityDoor("TickerAgent", "a2a")).toBeUndefined();
    expect(classesExposedOn("agent-as-a-tool")).toEqual([]);
    expect(classesExposedOn("a2a")).not.toContain("SessionQuota");
  });
});

// ---------------------------------------------------------------------------
// 2. The A2A column against the door's sources of truth.
// ---------------------------------------------------------------------------

describe("census A2A column vs cards, resolutions, dispatch constants, class sources", () => {
  it("exposed ⟺ the class owns a dispatch surface in the registry", () => {
    for (const agent of MESH_AGENTS) {
      const entry = capabilityDoor(agent.className, "a2a")!;
      // #5828: the screener surface is capability-owned (SupraRes
      // thin shell, no class); its census row stays under the
      // retired ScreenerAgent class name.
      const ownerClass = agent.className === "ScreenerAgent" ? "SupraRes" : agent.className;
      const ownsSurface = MESH_SURFACES.some((s) => s.ownerClass === ownerClass && s.dispatch);
      expect(entry.status === "exposed", agent.className).toBe(ownsSurface);
    }
  });

  it("every dispatch surface resolves at the edge and (except dispatch-only nlq) has a card", () => {
    for (const surface of MESH_SURFACES.filter((s) => s.dispatch)) {
      expect(resolveA2AAgent(surface.name), surface.name).toBeDefined();
      if (surface.card) {
        expect(getAgentCard(surface.name), surface.name).toBeDefined();
      }
    }
  });

  it("census A2A operations equal the published card operations (orchestrator family: the dispatch constant)", () => {
    for (const agent of MESH_AGENTS) {
      const entry = capabilityDoor(agent.className, "a2a")!;
      if (entry.status !== "exposed") {
        expect(entry.operations).toEqual([]);
        continue;
      }
      if (agent.className === "OrchestratorAgent") {
        // Five surfaces, one dispatch: the orchestrator card carries
        // the full set and the other cards are subsets; nlq has no
        // card. The dispatch constant is the union.
        expect(entry.operations).toEqual([...ORCHESTRATOR_A2A_OPERATIONS]);
        expect(getAgentCard("orchestrator")!.operations).toEqual([...ORCHESTRATOR_A2A_OPERATIONS]);
        continue;
      }
      const ownerClass = agent.className === "ScreenerAgent" ? "SupraRes" : agent.className;
      const surfaces = MESH_SURFACES.filter(
        (s) => s.ownerClass === ownerClass && s.dispatch && s.card,
      );
      expect(surfaces.length, agent.className).toBe(1);
      expect(entry.operations, agent.className).toEqual(getAgentCard(surfaces[0].name)!.operations);
    }
  });

  it("every A2A-exposed class implements handleA2A; every not-exposed class does not (the #2178 pin)", () => {
    for (const agent of MESH_AGENTS) {
      const entry = capabilityDoor(agent.className, "a2a")!;
      const src =
        read(agent.sourceFile) +
        (agent.className === "ScheduledAgent" ? read("src/supra/supratik/doors/a2a.ts") : "");
      if (entry.status === "exposed") {
        // #8470: TradingAgent retired to Worker free function handleTradingA2A.
        const needle =
          agent.className === "TradingAgent"
            ? "export async function handleTradingA2A"
            : "async handleA2A";
        expect(src, `${agent.className} must wire handleA2A`).toContain(needle);
      } else {
        expect(src, `${agent.className} must not grow an unwired door`).not.toContain(
          "async handleA2A",
        );
      }
    }
  });

  it("the orchestrator wiring delegates to the surviving dispatch module (restoration, not a parallel implementation)", () => {
    const src = read("src/supra/supravia/adapters/orchestratorWorkerHost.ts");
    expect(src).toContain("dispatchOrchestratorA2A");
    expect(src).toContain("orchestratorA2AOutcome");
    expect(src).toContain("nlqExecute");
  });
});

// ---------------------------------------------------------------------------
// 3. SandboxAgent A2A dispatch (fake executor at the seam).
// ---------------------------------------------------------------------------

const DEGRADED_STATUS = {
  agent: "SandboxAgent" as const,
  backendConfigured: false,
  degraded: true,
  detail: "Degraded: no container backend is bound.",
};

function fakeSandboxExecutor(): SandboxA2AExecutor & {
  runCalls: Array<{ command: string; timeoutMs?: number }>;
} {
  const runCalls: Array<{ command: string; timeoutMs?: number }> = [];
  return {
    runCalls,
    sandboxStatus: () => DEGRADED_STATUS,
    runCommand: async (request) => {
      runCalls.push(request);
      return {
        executed: false,
        exitCode: null,
        stdout: "",
        stderr: "",
        error: "NOT_EXECUTED: no container backend is bound.",
      };
    },
    fetchWeb: async (url) =>
      ({
        success: true,
        url,
        finalUrl: url,
        status: 200,
        contentType: "text/plain",
        text: "page text",
        truncated: false,
        fetchedAt: "2026-10-29T00:00:00.000Z",
      }) as any,
    searchWeb: async (query, count) =>
      ({ provider: "duckduckgo", query, count: 0, results: [] }) as any,
  };
}

describe("sandbox A2A dispatch (#2421)", () => {
  it("sandbox.status returns the class's status verbatim, degraded posture in the text", async () => {
    const data = await dispatchSandboxA2A(
      {} as Env,
      { operation: "sandbox.status" },
      {
        executor: fakeSandboxExecutor(),
      },
    );
    expect(data.ok).toBe(true);
    expect(data.result).toEqual(DEGRADED_STATUS);
    const outcome = sandboxA2AOutcome(data);
    expect(outcome.text).toContain("NOT configured");
    expect(outcome.text).toContain("executed:false");
  });

  it("sandbox.run_command passes command + timeoutMs through and returns the honest non-execution verbatim", async () => {
    const executor = fakeSandboxExecutor();
    const data = await dispatchSandboxA2A(
      {} as Env,
      { operation: "sandbox.run_command", command: "echo hi", timeoutMs: 5000 },
      { executor },
    );
    expect(data.ok).toBe(true);
    expect(executor.runCalls).toEqual([{ command: "echo hi", timeoutMs: 5000 }]);
    const result = data.result as {
      executed: boolean;
      exitCode: number | null;
    };
    expect(result.executed).toBe(false);
    expect(result.exitCode).toBeNull();
    expect(sandboxA2AOutcome(data).text).toContain("NOT executed");
  });

  it("refuses a missing or blank command as invalid_input, before any execution", async () => {
    const executor = fakeSandboxExecutor();
    for (const body of [
      { operation: "sandbox.run_command" },
      { operation: "sandbox.run_command", command: "   " },
      { operation: "sandbox.run_command", command: 42 },
      { operation: "sandbox.run_command", command: "ls", timeoutMs: -1 },
    ]) {
      const data = await dispatchSandboxA2A({} as Env, body, { executor });
      expect(data.ok).toBe(false);
      expect(data.code).toBe("invalid_input");
    }
    expect(executor.runCalls).toEqual([]);
  });

  it("refuses missing and unknown operations with the stable tokens", async () => {
    const executor = fakeSandboxExecutor();
    const missing = await dispatchSandboxA2A({} as Env, {}, { executor });
    expect(missing.code).toBe("missing_operation");
    const unknown = await dispatchSandboxA2A(
      {} as Env,
      { operation: "sandbox.rm_rf" },
      { executor },
    );
    expect(unknown.ok).toBe(false);
    expect(unknown.code).toBe("unknown_operation");
  });

  it("extracts the operation from the JSON-RPC envelope data part", async () => {
    const data = await dispatchSandboxA2A(
      {} as Env,
      {
        jsonrpc: "2.0",
        id: 7,
        params: {
          message: {
            parts: [{ kind: "data", data: { operation: "sandbox.status" } }],
          },
        },
      },
      { executor: fakeSandboxExecutor() },
    );
    expect(data.ok).toBe(true);
    expect(data.operation).toBe("sandbox.status");
  });

  it("fails honestly (never fabricates) when no executor is configured", async () => {
    const data = await dispatchSandboxA2A({} as Env, { operation: "sandbox.status" }, {});
    expect(data.ok).toBe(false);
    expect(data.code).toBe("internal_error");
    expect(data.error).toContain("not configured");
  });

  it("card, resolution, and registry surface agree with the dispatch constant", () => {
    expect(getAgentCard("sandbox")!.operations).toEqual([...SANDBOX_A2A_OPERATIONS]);
    const resolution = resolveA2AAgent("sandbox")!;
    // #8143: Worker surface, no binding/instance.
    expect(resolution.binding).toBeUndefined();
    expect(resolution.workerHandler).toBe("sandbox");
    expect(getSurface("sandbox")).toEqual({
      name: "sandbox",
      ownerClass: "SandboxAgent",
      card: true,
      dispatch: true,
    });
  });
});

// ---------------------------------------------------------------------------
// 4. Edge gate parity for the new surface, through the real dispatcher.
// ---------------------------------------------------------------------------

describe("A2A edge gate parity — /a2a/sandbox (#2421)", () => {
  function makeSandboxEnv(withToken = true) {
    const stubCalls: unknown[] = [];
    const env: Record<string, unknown> = {
      SANDBOX_AGENT: {
        idFromName: (name: string) => ({ name }),
        get: (_id: { name: string }) => ({
          handleA2A: async (body: unknown, origin: string) => {
            stubCalls.push({ body, origin });
            return { text: "ok", data: { ok: true } };
          },
        }),
      },
    };
    if (withToken) env.A2A_API_TOKEN = "test-token";
    return { env, stubCalls };
  }

  const post = (path: string, token?: string) =>
    new Request(`https://agent.example${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ operation: "sandbox.status" }),
    });

  it("fails closed 503 when the A2A token is unconfigured — before resolution", async () => {
    const { env, stubCalls } = makeSandboxEnv(false);
    const res = await handleA2A(post("/a2a/sandbox", "anything"), env as Env);
    expect(res.status).toBe(503);
    expect(stubCalls).toEqual([]);
  });

  it("refuses missing and wrong tokens with 401, before the stub is touched", async () => {
    const { env, stubCalls } = makeSandboxEnv();
    expect((await handleA2A(post("/a2a/sandbox"), env as Env)).status).toBe(401);
    expect((await handleA2A(post("/a2a/sandbox", "wr0ng"), env as Env)).status).toBe(401);
    expect(stubCalls).toEqual([]);
  });

  it("a valid token reaches the Worker sandbox dispatch and returns its outcome (#8143)", async () => {
    const { env, stubCalls } = makeSandboxEnv();
    const res = await handleA2A(post("/a2a/sandbox", "test-token"), env as Env);
    expect(res.status).toBe(200);
    expect(stubCalls.length).toBe(0);
    const payload = (await res.json()) as {
      result?: { artifacts?: unknown[] };
    };
    expect(payload.result?.artifacts).toBeDefined();
  });

  it("discovery serves the sandbox card publicly (cards are not the gated surface)", async () => {
    const { env } = makeSandboxEnv(false);
    const res = await handleA2A(
      new Request("https://agent.example/a2a/sandbox/agent-card.json"),
      env as Env,
    );
    expect(res.status).toBe(200);
    const card = (await res.json()) as { name: string; operations: string[] };
    expect(card.name).toBe("sandbox");
    expect(card.operations).toEqual([...SANDBOX_A2A_OPERATIONS]);
  });
});

// ---------------------------------------------------------------------------
// 5. OrchestratorAgent.handleA2A — the restored wiring, on a real
// class instance over mock storage (the #2178 regression, pinned).
// ---------------------------------------------------------------------------

describe("OrchestratorAgent.handleA2A restored wiring (#2421)", () => {
  function seedAgent() {
    const sql = new MockSqlStorage();
    const ctx = {
      id: { toString: () => "mesh_s15_orchestrator" },
      storage: { sql },
      waitUntil: vi.fn(),
    };
    const env = {
      AI: {},
      APP_ENV: "TEST",
      ORCHESTRATOR_AGENT: {},
      // #6503 — the dispatch builds the schedule capability over the
      // D1 unified store (fail-closed without AGENT_DB).
      AGENT_DB: new MockD1Database(),
    } as unknown as Env;
    return new OrchestratorAgent(ctx as never, env);
  }

  it("the class exposes handleA2A as a function (the edge dispatcher's stub check)", () => {
    const agent = seedAgent();
    expect(typeof (agent as { handleA2A?: unknown }).handleA2A).toBe("function");
  });

  it("a body with no operation is refused as missing_operation by the real dispatch", async () => {
    const agent = seedAgent();
    const outcome = await agent.handleA2A({}, "https://agent.example");
    expect(outcome.data.ok).toBe(false);
    expect(outcome.data.code).toBe("missing_operation");
    expect(outcome.text).toContain("failed");
  });

  it("an unknown operation is refused as unknown_operation", async () => {
    const agent = seedAgent();
    const outcome = await agent.handleA2A({ operation: "bogus.op" }, "https://agent.example");
    expect(outcome.data.ok).toBe(false);
    expect(outcome.data.code).toBe("unknown_operation");
  });

  it("tasks.create runs end-to-end through the real MAS construction", async () => {
    const agent = seedAgent();
    const outcome = await agent.handleA2A(
      { operation: "tasks.create", title: "Review Q3 report" },
      "https://agent.example",
    );
    expect(outcome.data.ok).toBe(true);
    expect(outcome.text).toContain("UNPERSISTED");
  });

  it("memory.remember then memory.recall round-trips through the class's own storage", async () => {
    const agent = seedAgent();
    const remembered = await agent.handleA2A(
      { operation: "memory.remember", key: "tone", value: "concise" },
      "https://agent.example",
    );
    expect(remembered.data.ok).toBe(true);
    const recalled = await agent.handleA2A(
      { operation: "memory.recall", filter: "tone" },
      "https://agent.example",
    );
    expect(recalled.data.ok).toBe(true);
    expect(recalled.text).toContain("1 fact(s)");
  });

  it("the JSON-RPC envelope form reaches the same dispatch", async () => {
    const agent = seedAgent();
    const outcome = await agent.handleA2A(
      {
        jsonrpc: "2.0",
        id: 3,
        params: {
          message: {
            parts: [
              {
                kind: "data",
                data: { operation: "tasks.create", title: "Env task" },
              },
            ],
          },
        },
      },
      "https://agent.example",
    );
    expect(outcome.data.ok).toBe(true);
    expect(outcome.data.operation).toBe("tasks.create");
  });

  it("nlq.execute without a query is an input refusal, not a fabricated plan", async () => {
    const agent = seedAgent();
    const outcome = await agent.handleA2A({ operation: "nlq.execute" }, "https://agent.example");
    expect(outcome.data.ok).toBe(false);
    expect(outcome.data.code).toBe("invalid_input");
  });
});

// ---------------------------------------------------------------------------
// 6. report_asset.list on the A2A door (chat-door parity, #2421).
// ---------------------------------------------------------------------------

describe("report_asset.list A2A operation (#2421)", () => {
  const METAS = [
    {
      key: "reports/a.pdf",
      fileName: "a.pdf",
      storedAt: "2026-10-01T00:00:00.000Z",
    },
    {
      key: "reports/b.pdf",
      fileName: "b.pdf",
      storedAt: "2026-10-02T00:00:00.000Z",
    },
  ];

  function fakeExecutor(): ReportAssetA2AExecutor & {
    listLimits: Array<number | undefined>;
  } {
    const listLimits: Array<number | undefined> = [];
    return {
      listLimits,
      generateAsset: async () => null,
      getAsset: async () => null,
      listAssets: async (limit?: number) => {
        listLimits.push(limit);
        return limit !== undefined ? METAS.slice(0, limit) : METAS;
      },
    };
  }

  it("is in the dispatch constant and the card, in parity", () => {
    expect(REPORT_ASSET_A2A_OPERATIONS).toContain("report_asset.list");
    expect(getAgentCard("report-asset")!.operations).toEqual([...REPORT_ASSET_A2A_OPERATIONS]);
  });

  it("lists the service instance's asset metadata (no bytes ride a listing)", async () => {
    const executor = fakeExecutor();
    const data = await dispatchReportAssetA2A(
      {} as Env,
      { operation: "report_asset.list" },
      { executor },
    );
    expect(data.ok).toBe(true);
    expect(data.result).toEqual(METAS);
    expect(executor.listLimits).toEqual([undefined]);
  });

  it("threads an explicit limit and refuses a non-positive one", async () => {
    const executor = fakeExecutor();
    const limited = await dispatchReportAssetA2A(
      {} as Env,
      { operation: "report_asset.list", limit: 1 },
      { executor },
    );
    expect(limited.ok).toBe(true);
    expect(limited.result).toEqual([METAS[0]]);
    const refused = await dispatchReportAssetA2A(
      {} as Env,
      { operation: "report_asset.list", limit: 0 },
      { executor },
    );
    expect(refused.ok).toBe(false);
    expect(refused.code).toBe("invalid_input");
  });
});

// ---------------------------------------------------------------------------
// 7. The census chat column vs the mesh-door command registry,
// plus the gate-parity negatives.
// ---------------------------------------------------------------------------

describe("census chat column vs the mesh-door command registry (#2421)", () => {
  const EXPECTED_CHAT_OPS: Record<string, string[]> = {
    // #3535: the feed-job door commands joined ScheduledAgent's
    // chat operations (the pipeline host's door, #3543).
    ScheduledAgent: [
      "mcp_flo_list_scheduled_goals",
      "mcp_flo_trigger_scheduled_goal",
      "mcp_flo_run_feed_job",
      "mcp_flo_get_feed_job_status",
      "mcp_flo_list_feed_jobs",
      "mcp_flo_manage_feed_job",
      // #3530 slice B (§7 pin update): the feed-job schedule commands join the door.
      "mcp_flo_get_feed_job_schedule",
      "mcp_flo_set_feed_job_schedule",
      // #3536 (§7 pin update): the enrich-job commands join the door.
      "mcp_flo_run_enrich_job",
      "mcp_flo_get_enrich_job_status",
      "mcp_flo_list_enrich_jobs",
      "mcp_flo_manage_enrich_job",
      // #3537 (§7 pin update): the analyze-job commands join the door.
      "mcp_flo_run_analyze_job",
      "mcp_flo_get_analyze_job_status",
      "mcp_flo_list_analyze_jobs",
      "mcp_flo_manage_analyze_job",
      // #3538 (§7 pin update): the generate-job commands join the door.
      "mcp_flo_run_generate_job",
      "mcp_flo_get_generate_job_status",
      "mcp_flo_list_generate_jobs",
      "mcp_flo_manage_generate_job",
      // #3539 (§7 pin update): the deliver-job commands join the door.
      "mcp_flo_run_deliver_job",
      "mcp_flo_get_deliver_job_status",
      "mcp_flo_list_deliver_jobs",
      "mcp_flo_manage_deliver_job",
      // #3540 (§7 pin update): the pipeline-chain commands join the door.
      "mcp_flo_run_pipeline_chain",
      "mcp_flo_get_pipeline_chain_status",
      "mcp_flo_list_pipeline_chains",
      "mcp_flo_manage_pipeline_chain",
      "run_research_job",
      "define_pipeline_chain",
    ],
    PaymentsAgent: [
      "mcp_pay_check_payment_budget",
      "mcp_pay_get_payment_budget",
      "mcp_pay_get_payments_overview",
    ],
    TradingAgent: [
      "mcp_exe_propose_stock_trade",
      "mcp_exe_propose_options_trade",
      "mcp_exe_get_trading_accounts",
      "mcp_exe_get_trading_positions",
      "mcp_exe_get_trading_quote",
      "mcp_exe_start_trade_approval",
      "mcp_exe_decide_trade_approval",
      "mcp_exe_get_trade_approval_status",
    ],
    SupraDoc: [
      "mcp_doc_generate_report_asset",
      "mcp_doc_list_report_assets",
      "mcp_doc_get_report_asset",
    ],
    BrowserAgent: [
      "mcp_rsi_browser_snap_transaction",
      "mcp_rsi_browser_capture_page",
      "mcp_rsi_browser_scrape_tables",
    ],
    SlackAgent: ["mcp_exe_slack_send_pre_trade_approval", "mcp_pub_slack_transaction_snap"],
  };

  it("each door class's census chat operations are exactly its mesh-door commands", () => {
    for (const [className, ops] of Object.entries(EXPECTED_CHAT_OPS)) {
      expect(capabilityDoor(className, "chat-turn")!.operations, className).toEqual(ops);
    }
  });

  it("the union over the door classes equals the registry's mesh-door family, each command under exactly one class", () => {
    const family = getToolFamily("mesh-door-mcp-commands")!;
    // #7884: SlackAgent's two operations are SupraPub registry
    // operations (pub_slack_*), not mesh-door commands — they
    // are recorded on the census cell but excluded from the
    // mesh-door family union.
    const union = Object.keys(EXPECTED_CHAT_OPS)
      .flatMap((className) => capabilityDoor(className, "chat-turn")!.operations)
      .filter((op) => !op.startsWith("pub_slack_"));
    // #2488: ScreenerAgent joined the door classes (mcp_screener_screen_run,
    // in the family) — it is asserted separately below because its
    // chat cell also records the NLQ surface's nlq.execute
    // capability, which is not a mesh-door command. #2581 added
    // run_options_strategy_screen to the same cell and family.
    // #3513/#3588/#3514: Stock Copilot tools joined the mesh-door
    // family; #8129 (6d-1) they are direct SupraRes doors now — out
    // of this family, exactly like the Options doors (#8127).
    // #7838: mcp_screener_screen_run is a generated SupraRes door now,
    // no longer a mesh-door command — out of this family.
    // #8127: run_options_strategy_screen + options_copilot_stage_control
    // are direct SupraRes doors now, no longer mesh-door commands —
    // out of this family, exactly like the screener door (#7838).
    // #8340/#8358: Trading + SupraDoc report tools are Declared
    // Doors in their capability homes — out of this family.
    const directDoorOps = new Set([
      // #7793/#8976: generated SupraFlo/SupraPay definitions are not
      // mesh-door commands — out of this family.
      ...EXPECTED_CHAT_OPS.ScheduledAgent.filter((op) => op.startsWith("mcp_flo_")),
      ...EXPECTED_CHAT_OPS.PaymentsAgent,
      ...EXPECTED_CHAT_OPS.TradingAgent,
      ...EXPECTED_CHAT_OPS.SupraDoc,
      // #8388 Mars ruling: snap/capture/scrape SupraRSI +
      // dispatch SupraPub + ticket SupraExe Declared Doors.
      "mcp_rsi_browser_snap_transaction",
      "mcp_rsi_browser_capture_page",
      "mcp_rsi_browser_scrape_tables",
      "mcp_exe_slack_send_pre_trade_approval",
      "mcp_pub_slack_transaction_snap",
    ]);
    expect(
      [
        ...union.filter((op) => !directDoorOps.has(op)),
        // #5976: the OODA config door — one command on the OrchestratorAgent
        // (researchConfigForMcp), no census door class of its own, so it joins
        // this family as a standalone exactly like #4066's stage-control door.
        "research_config",
        "stock_copilot_remediate_gaps",
      ].sort(),
    ).toEqual([...family.commands].sort());
    expect(new Set(union).size).toBe(union.length);
    // AiSearchAgent's chat reach is a catalog command, not a mesh-door
    // command — recorded on its own census entry, outside this family.
    expect(capabilityDoor("AiSearchAgent", "chat-turn")!.operations).toEqual([
      "ai_search_agent_search",
    ]);
    // ScreenerAgent's chat cell (#2488): its mesh-door commands plus
    // the NLQ async capability the NLQ surfaces bind — the door
    // commands are in the family above; nlq.execute belongs to the
    // core-mcp family and is recorded here so the cell states both
    // reaches exactly. #2581 added the options-strategy door
    // command to the same cell.
    expect(capabilityDoor("ScreenerAgent", "chat-turn")!.operations).toEqual([
      ...SCREENER_OPERATION_NAMES.map((name) => screenerMcpToolName(name)),
      "mcp_res_run_options_strategy_screen",
      "nlq.execute",
    ]);
  });

  it("gate parity negatives: no settle/execute on the trading chat door; no raw paid request on the payments chat door", () => {
    const tradingOps = capabilityDoor("TradingAgent", "chat-turn")!.operations;
    expect(tradingOps.some((op) => /execute|settle/.test(op))).toBe(false);
    const paymentsOps = capabilityDoor("PaymentsAgent", "chat-turn")!.operations;
    expect(paymentsOps.some((op) => /process|paid_request/.test(op))).toBe(false);
    // And on the A2A door, the payment capability keeps its own gates:
    // the census records the budget guard as part of the exposure.
    const paymentsA2a = capabilityDoor("PaymentsAgent", "a2a")!;
    expect(paymentsA2a.operations).toContain("payments.process");
    expect(paymentsA2a.notes).toContain("budget guard");
  });

  it("gate parity: the browser and slack doors record the no-caller-supplied-webhookUrl rule on both chat and A2A", () => {
    for (const className of ["BrowserAgent", "SlackAgent"]) {
      for (const door of ["chat-turn", "a2a"] as const) {
        const entry = capabilityDoor(className, door)!;
        const text = `${entry.gate ?? ""} ${entry.notes ?? ""}`;
        expect(text, `${className} ${door}`).toContain("webhookUrl");
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 8. The agent-as-a-tool column vs the runAgentTool call sites.
// ---------------------------------------------------------------------------

describe("census agent-as-a-tool column vs runAgentTool call sites (#2421)", () => {
  it("no class is exposed after #8468: zero runAgentTool call sites in src/", () => {
    const srcFiles = readdirSync(resolve(root, "src"), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith(".ts"));
    const callSites: string[] = [];
    for (const rel of srcFiles) {
      const src = read(`src/${rel}`);
      for (const match of src.matchAll(/runAgentTool\(\s*([A-Z]\w*)/g)) {
        callSites.push(`${rel}:${match[1]}`);
      }
    }
    expect(callSites).toEqual([]);
    const entry = capabilityDoor("ResearchAgent", "agent-as-a-tool")!;
    expect(entry.status).toBe("not-exposed");
    expect(entry.operations).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 9. Deliberate negatives, spot-checked for the reasons that matter.
// ---------------------------------------------------------------------------

describe("deliberate non-exposures carry their real reasons (#2421)", () => {
  it("TickerAgent is retired on every door (#8143)", () => {
    // Record control is D1-direct (unifiedScheduleManagement helpers via
    // schedulesHandler); the tape is the Worker WS accept. No registry
    // entry, no door rows — the SessionQuota precedent.
    for (const door of DOOR_IDS) {
      expect(capabilityDoor("TickerAgent", door), door).toBeUndefined();
    }
  });

  it("SessionQuota is not exposed on any door — the credential boundary", () => {
    // #7385: the agent is deleted outright — no registry entry, no door
    // rows, nothing to expose. Zero inbound callers, zero outbound calls.
    for (const door of DOOR_IDS) {
      expect(capabilityDoor("SessionQuota", door), door).toBeUndefined();
    }
  });

  it("SandboxAgent's chat/MCP entries record the landed class wiring (#2732: the #2253 follow-up)", () => {
    // Until #2732 this pin asserted the gap (not-exposed, the reason
    // naming run_sandbox_command + #2253); the wiring landed, so the
    // pin flips with it (gitops §7 pin rule): both doors now reach
    // the class through the one catalog command.
    for (const door of ["chat-turn", "mcp"] as const) {
      const entry = capabilityDoor("SandboxAgent", door)!;
      expect(entry.status).toBe("exposed");
      expect(entry.operations).toEqual(["run_sandbox_command"]);
      expect(entry.notes).toContain("#2732");
      expect(entry.notes).toContain("#2253");
    }
  });

  it("OptionsScannerMCP: only its own MCP surface is exposed; the programme-scope exclusion is recorded", () => {
    expect(capabilityDoor("OptionsScannerMCP", "mcp")!.status).toBe("exposed");
    for (const door of ["chat-turn", "http-routes", "a2a", "agent-as-a-tool"] as const) {
      const entry = capabilityDoor("OptionsScannerMCP", door)!;
      expect(entry.status, door).toBe("not-exposed");
      expect(entry.reason).toContain("OUT of mesh scope");
    }
  });
});
