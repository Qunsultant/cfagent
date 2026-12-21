// @vitest-environment node
/**
 * Issue #6769 (Epic #6765, Slice 2 — FS-3 Services):
 * Verifies shared services (`goalChainRunner`, `agentScheduleTool`,
 * `PlatformCommandRegistry`, `platformDomainCommands`, `workerMcpResources`)
 * are decoupled from Durable Objects so:
 * 1. `ScheduledAgent`, `restToolBridge.ts`, and `payments.ts` have zero imports
 *    from `src/mcps/` or `mcpAdapter.ts`.
 * 2. `McpToolFactory === PlatformCommandRegistry` (single GoF Command registry).
 * 3. `executeMCPTool` and `readMCPResource` operate statelessly in the Worker
 *    over D1 (`AGENT_DB`) when `orm` is omitted, and fail honestly with
 *    `MissingOrmError` on DO-SQLite-only URIs.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { MissingOrmError } from "../src/data/ormFacade";
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { executeMCPTool, GENERATED_PAY_TOOLS, readMCPResource } from "../src/mcps/openaimp/index";
import { PlatformCommandRegistry } from "../src/services/platformCommandRegistry";
import { createAgentScheduleManagementTool } from "../src/services/agentScheduleTool";
import { runChain } from "../src/services/goalChainRunner";
import { compileGoal } from "../src/orchestrate";
import type { Env } from "../src/types";

class InMemoryD1 {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    const runBound = (params: unknown[]) => ({
      async run() {
        const info = db.prepare(sql).run(...(params as any[]));
        return {
          success: true,
          meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
          results: [],
        };
      },
      async all() {
        return { results: db.prepare(sql).all(...(params as any[])) };
      },
      async first() {
        return db.prepare(sql).get(...(params as any[])) ?? null;
      },
      async raw() {
        const stmt = db.prepare(sql);
        stmt.setReturnArrays(true);
        return stmt.all(...(params as any[]));
      },
    });
    return {
      ...runBound([]),
      bind(...params: unknown[]) {
        return runBound(params);
      },
    };
  }
  async exec(sql: string) {
    this.sqlite.exec(sql);
    return { count: 1, duration: 0 };
  }
  async batch(statements: any[]) {
    const out: any[] = [];
    for (const s of statements) {
      out.push(await s.run());
    }
    return out;
  }
}

describe("Decoupled Worker MCP services (#6769)", () => {
  it("severs ScheduledAgent, restToolBridge, and payments routes from src/mcps/ and mcpAdapter", () => {
    const scheduledSrc = readFileSync("src/agents/scheduled-agent.ts", "utf8");
    const bridgeSrc = readFileSync("src/server/routes/handlers/restToolBridge.ts", "utf8");
    const paymentsSrc = readFileSync("src/server/routes/handlers/payments.ts", "utf8");

    expect(scheduledSrc).not.toContain("mcps/");
    expect(scheduledSrc).not.toContain("./mcpAdapter");
    expect(bridgeSrc).not.toContain("mcps/");
    expect(paymentsSrc).not.toContain("mcps/");
  });

  it("unifies McpToolFactory and PlatformCommandRegistry as a single GoF Command registry", () => {
    expect(McpToolFactory).toBe(PlatformCommandRegistry);
    expect(PlatformCommandRegistry.getTool("list_database_tables")).toBeDefined();
    // #7793: payment tools are direct SupraPay doors, not registry
    // commands — absent from the registry, present in the catalogue.
    expect(PlatformCommandRegistry.getTool("get_payment_gateways")).toBeUndefined();
    expect(GENERATED_PAY_TOOLS.some((tool) => tool.name === "get_payment_gateways")).toBe(true);
    expect(PlatformCommandRegistry.getTool("manage_categories")).toBeDefined();
  });

  it("executes D1-backed MCP tools and resources without a Durable Object ORM", async () => {
    const d1 = new InMemoryD1();
    const env = { AGENT_DB: d1 } as unknown as Env;
    const audit = () => {};

    const tablesResult = await executeMCPTool(
      "list_database_tables",
      {},
      { env, sessionId: "worker-stateless", audit },
    );
    expect(tablesResult.count).toBeGreaterThan(0);
    expect(
      tablesResult.tables.some((t: { name: string }) => t.name === "agent_mcp_settings"),
    ).toBe(true);

    const createdCat = await executeMCPTool(
      "manage_categories",
      { action: "create", name: "Cloud Analytics", slug: "cloud-analytics" },
      { env, sessionId: "worker-stateless", audit },
    );
    expect(createdCat.created).toBe(true);

    const listedCats = await readMCPResource("sqlite://categories/list", {
      env,
      sessionId: "worker-stateless",
    });
    expect(JSON.parse(listedCats.text)).toEqual(
      expect.arrayContaining([expect.objectContaining({ slug: "cloud-analytics" })]),
    );

    const schemaResource = await readMCPResource("sqlite://schema/tables", {
      env,
      sessionId: "worker-stateless",
    });
    expect(JSON.parse(schemaResource.text).length).toBeGreaterThan(0);

    const revenueResource = await readMCPResource("sqlite://revenue/summary", {
      env,
      sessionId: "worker-stateless",
    });
    expect(JSON.parse(revenueResource.text)).toHaveProperty("grossRevenue");

    const auditResource = await readMCPResource("sqlite://audit/recent", {
      env,
      sessionId: "worker-stateless",
    });
    expect(Array.isArray(JSON.parse(auditResource.text))).toBe(true);

    const providersResource = await readMCPResource("market-data://providers/status", {
      env,
      sessionId: "worker-stateless",
    });
    expect(JSON.parse(providersResource.text)).toBeTruthy();
  });

  it("fails honestly with MissingOrmError on DO-SQLite-only resources when orm is omitted", async () => {
    const d1 = new InMemoryD1();
    const env = { AGENT_DB: d1 } as unknown as Env;

    await expect(
      readMCPResource("sqlite://memory/facts", {
        env,
        sessionId: "worker-stateless",
      }),
    ).rejects.toBeInstanceOf(MissingOrmError);

    await expect(
      readMCPResource("sqlite://trading/orders", {
        env,
        sessionId: "worker-stateless",
      }),
    ).rejects.toBeInstanceOf(MissingOrmError);
  });

  it("exposes standalone schedule management tool and goal chain runner in src/services/", async () => {
    const tool = createAgentScheduleManagementTool({
      schedule: async () => ({ id: "sched-1" }),
      getSchedules: () => [{ id: "sched-1", callback: "tick" }],
      cancelSchedule: async () => true,
    });
    expect(tool.description).toContain("schedule");

    const compiledChain = compileGoal("Create a NASDAQ100 screen and send it to Slack", {
      budgetCents: 5000,
      budgetCapCents: 10000,
    });
    expect(compiledChain).toBeTruthy();
    const chainRes = await runChain(compiledChain!, {
      executeLeg: async () => ({ status: "ok" }),
    });
    expect(chainRes.ok).toBe(true);
    expect(chainRes.legs.length).toBeGreaterThan(0);
  });
});
