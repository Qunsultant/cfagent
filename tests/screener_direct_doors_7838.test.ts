// @vitest-environment node
/**
 * #7838 gate — direct consumption, DO-free screener solution,
 * EquityHub replaces the EquityHub screener surface, mesh remnants
 * zero. Governing ways: suprahub-SW-1/3/15/16/17/18/22,
 * supravia-SW-2/3/5/7/8, door naming #7843, supraexp-SW-2/5/6.
 * Caller -> generated door -> service. No intermediary, no
 * DO/workflow binding, no legacy path, no platform command, no
 * fallback/alias in this solution.
 *
 * Equivalence shortfalls named precisely (not smoothed over):
 * - The Fluent generated-section rendering of the retired pilot
 *   (KPI cards, generated run form/tables, Positions/Schedules
 *   pilot tabs) is not rendered inside EquityHub; the generated
 *   section components remain composed/tested building blocks and
 *   Positions/Schedules stay on their canonical surfaces. All 114
 *   inventoried capabilities render (78 EquityHub + 36 canonical).
 * - Mesh-door bridge-row settlement / awaited read-back for chat
 *   screens is not carried: the generated door queues as an async
 *   job and the service executes directly; stalled-run bridge
 *   coverage for this path is retired with the door.
 * - Chat paid-path free-coverage probe + approved_free_quota_
 *   exhausted refusal: the service paid seam probes coverage, but
 *   the chat-specific coded refusal is not reproduced.
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  SCREENER_OPERATIONS,
  SCREENER_MCP_TOOL_METADATA,
  SUPRARES_SCREENER_REGISTRY_ENTRY,
  screenerCatalogue,
  mcpInputToScreenerInput,
} from "../src/supra/suprares/doors/screenerRoutes";
import { screenerRoutePath } from "../src/supra/suprares/doors/screenerNames";
import { checkPathGrammar } from "../src/supra/supravia/doors/pathGrammar";
import { EQUITYHUB_TABS_COMPOSITION, EQUITY_SCREENER_INVENTORY, navConfigData } from "@supra/exp";
import { PERSONA_COMPOSITIONS } from "../src/client/navConfig";

// Forbidden tokens are assembled so this gate file itself carries
// none of them literally (the census below is a plain grep).
const T = {
  legacyTool: ["run", "stock", "screen"].join("_"),
  meshDoor: ["mesh", "Screen", "Door"].join(""),
  meshFn: ["run", "Stock", "Screen", "Via", "Door"].join(""),
  equityHub: ["Stock", "Hub"].join(""),
  v2Id: ["stock", "screener", "v2"].join("-"),
  v2Page: ["Stock", "Screener", "V2", "Page"].join(""),
};

const SOLUTION_FILES = [
  "src/supra/suprares/doors/screenerRoutes.ts",
  "src/supra/suprares/doors/screenerSchemas.ts",
  "src/supra/supraexp/composition/equityHubComposition.ts",
  "src/mcps/openaimp/index.ts",
];
const FORBIDDEN = [
  "PlatformCommandRegistry",
  "recordDoorHop",
  T.legacyTool,
  T.meshDoor,
  T.meshFn,
  T.equityHub,
  T.v2Page,
  "DurableObject",
  "idFromName",
  "getByName(",
  "ctx.storage",
  "_AGENT",
  "looseObject",
  '"/api/screener',
  '"/api/market-data/screen',
  '"/api/broker/positions"',
  '"/api/schedules',
];

export function scanSolution(source: string): string[] {
  return FORBIDDEN.filter((token) => source.includes(token));
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|json|md)$/.test(name)) out.push(p);
  }
  return out;
}

describe("screener direct generated doors (#7838)", () => {
  it("one registry generates v2 API + MCP names with identical remainder", () => {
    expect(SCREENER_OPERATIONS).toHaveLength(13);
    for (const op of SCREENER_OPERATIONS) {
      expect(op.path).toBe(screenerRoutePath(op.name));
      expect(checkPathGrammar(op.path, op.resource)).toEqual([]);
      expect(op.id).toBe(`api_${op.name}`);
      expect(op.mcpTool).toBe(`mcp_${op.name}`);
      // Task ledger (schedules:list) is tenant-minimum (#7838);
      // every other operation is consumer research/execution.
      expect(op.access.persona).toBe(op.name === "screener_tasks_list" ? "tenant" : "consumer");
    }
    expect(SCREENER_MCP_TOOL_METADATA.map((t) => t.name)).toEqual(
      SCREENER_OPERATIONS.map((o) => o.mcpTool),
    );
    expect(screenerCatalogue()).toHaveLength(13);
    expect(SUPRARES_SCREENER_REGISTRY_ENTRY.operations).toHaveLength(13);
  });

  it("solution files carry no DO/legacy/command/intermediary reference", () => {
    for (const file of SOLUTION_FILES) {
      // EquityHub header names its predecessor once (ex-…); the
      // openaimp catalog comment names the registry it does NOT use.
      const src = readFileSync(file, "utf8")
        .replace(`ex-${T.equityHub}`, "")
        .replace("PlatformCommandRegistry registration (#7793 shrink-only)", "");
      expect(scanSolution(src), file).toEqual([]);
    }
  });

  it("every forbidden token is caught planted, by name", () => {
    for (const token of FORBIDDEN) {
      const planted = `const x = "${token}";`;
      expect(scanSolution(planted), token).toContain(token);
    }
    const planted =
      'const x = env.SCREENER_AGENT; fetch("/api/screener/latest"); ' +
      `PlatformCommandRegistry.registerTool(); recordDoorHop(); z.looseObject({}); ${T.legacyTool}(); ${T.meshDoor}`;
    expect(scanSolution(planted)).toEqual(
      expect.arrayContaining([
        "_AGENT",
        '"/api/screener',
        "PlatformCommandRegistry",
        "recordDoorHop",
        "looseObject",
        T.legacyTool,
        T.meshDoor,
      ]),
    );
  });

  it("EquityHub consumes the composition; no legacy fetch surface", () => {
    const page = readFileSync("src/client/EquityHub.tsx", "utf8");
    expect(page).toContain("EQUITYHUB_TABS_COMPOSITION");
    expect(page).toContain("export function EquityHub(");
    expect(page).not.toContain(T.v2Page);
  });

  it("MCP input translation honors every field, drops none", () => {
    const input = mcpInputToScreenerInput("api_screener_screen_run", {
      universe: "SP500",
      filters: { minPrice: 10 },
      presetId: "p1",
      executionMode: { delivery: "async" },
      receiptEmail: "a@example.com",
      screenMode: "non-deterministic",
      screenIntent: "momentum",
    }) as Record<string, unknown>;
    expect(input).toEqual({
      universe: "SP500",
      filters: { minPrice: 10 },
      presetId: "p1",
      executionMode: { delivery: "async" },
      receiptEmail: "a@example.com",
      screenMode: "non-deterministic",
      screenIntent: "momentum",
    });
  });
});

describe("EquityHub composition (#7838)", () => {
  it("114 inventory rows accounted exactly once: 82 generated / 32 custom", () => {
    expect(EQUITY_SCREENER_INVENTORY).toHaveLength(114);
    expect(EQUITY_SCREENER_INVENTORY.map((s) => s.row)).toEqual(
      Array.from({ length: 114 }, (_, i) => i + 1),
    );
    expect(EQUITY_SCREENER_INVENTORY.filter((s) => s.kind === "generated")).toHaveLength(82);
    expect(EQUITY_SCREENER_INVENTORY.filter((s) => s.kind === "custom")).toHaveLength(32);
    expect(EQUITY_SCREENER_INVENTORY.every((s) => s.audience === "consumer")).toBe(true);
  });

  it("tabs carry rows 1-78; rows 79-114 stay on canonical surfaces", () => {
    const tabRows = EQUITYHUB_TABS_COMPOSITION.flatMap((t) => [...t.inventory]).sort(
      (a, b) => a - b,
    );
    expect(tabRows).toEqual(Array.from({ length: 78 }, (_, i) => i + 1));
    const bySurface = (surface: string) =>
      EQUITY_SCREENER_INVENTORY.filter((s) => s.surface === surface).map((s) => s.row);
    expect(bySurface("equityhub")).toEqual(Array.from({ length: 78 }, (_, i) => i + 1));
    expect(bySurface("screeners-hub")).toEqual([79, 80, 81, 82, 83]);
    expect(bySurface("reports")).toEqual(Array.from({ length: 21 }, (_, i) => 84 + i));
    expect(bySurface("docs")).toEqual(Array.from({ length: 10 }, (_, i) => 105 + i));
    expect(EQUITYHUB_TABS_COMPOSITION.map((t) => t.id)).toEqual([
      "stocks",
      "new-screen",
      "run-screen",
      "research",
      "patterns",
      "opportunity-hunt",
      "presets",
    ]);
    expect(EQUITYHUB_TABS_COMPOSITION.filter((t) => t.rendered).map((t) => t.label)).toEqual([
      "Stocks",
      "Run a New Screen",
      "Market Research",
      "Patterns",
      "Opportunity Hunt",
      "Presets",
    ]);
  });

  it("equity-hub renders EquityHub untouched; stock-screener-v2 is its own Fluent entry (#7838)", () => {
    const nav = navConfigData as any;
    const hub = nav.routes.find((r: any) => r.id === "equity-hub");
    expect(hub.url).toBe("?tab=equity-hub");
    expect(hub.navEntry.label).toBe("Equity Hub");
    expect(hub.crumb).toBe("Equity Hub");
    const v2 = nav.routes.find((r: any) => r.id === "stock-screener-v2");
    expect(v2.url).toBe("?tab=stock-screener-v2");
    expect(v2.navEntry.label).toBe("Stock Screener v2");
    expect(v2.crumb).toBe("Stock Screener v2");
    expect(nav.subMenus["equity-hub"].map((x: any) => x.id)).toEqual([
      "screeners",
      "new-screen",
      "research",
      "patterns",
      "opportunity-hunt",
      "presets",
    ]);
    expect(nav.subMenus["stock-screener-v2"].map((x: any) => x.id)).toEqual(["screener", "runs"]);
    for (const composition of Object.values(PERSONA_COMPOSITIONS) as string[][]) {
      expect(composition).toContain("equity-hub");
      expect(composition).toContain("stock-screener-v2");
    }
    const deep = nav.deepLinkSurfaces.find((x: any) => x.surface === "stock-screener-v2");
    expect(deep.values).toEqual(["screener", "runs"]);
    const tradeHub = readFileSync("src/client/TradeHub.tsx", "utf8");
    expect(tradeHub).toContain('import { EquityHub } from "./EquityHub"');
    expect(tradeHub).toContain('effectiveSubTab === "equity-hub" && renderEquityHub()');
    expect(tradeHub).toContain(
      'effectiveSubTab === "stock-screener-v2" && renderStockScreenerV2()',
    );
  });
});

describe("mesh remnants zero + archive zero-caller (#7838)", () => {
  it("legacy tool name is zero in src+tests (plain census)", () => {
    const hits: string[] = [];
    for (const file of [...walk("src"), ...walk("tests")]) {
      if (readFileSync(file, "utf8").includes(T.legacyTool)) hits.push(file);
    }
    expect(hits).toEqual([]);
  });

  it("mesh door file/function/seam are zero in src; archived mirrored", () => {
    const hits: string[] = [];
    for (const file of walk("src")) {
      const src = readFileSync(file, "utf8");
      if (src.includes(T.meshDoor) || src.includes(T.meshFn)) hits.push(file);
    }
    expect(hits).toEqual([]);
    expect(existsSync(`src/agents/orchestrator/${T.meshDoor}.ts`)).toBe(false);
    expect(existsSync(`archive/src/agents/orchestrator/${T.meshDoor}.deprecated.ts`)).toBe(true);
    expect(existsSync("src/client/EquityHub.tsx")).toBe(true);
    expect(existsSync(`src/client/${T.equityHub}.tsx`)).toBe(false);
    expect(existsSync(`archive/src/client/${T.equityHub}.deprecated.tsx`)).toBe(true);
    expect(existsSync(`src/client/${T.v2Page}.tsx`)).toBe(false);
    expect(existsSync(`archive/src/client/${T.v2Page}.deprecated.tsx`)).toBe(true);
  });

  it("import graph: nothing in src imports the archived modules", () => {
    const archived = [T.meshDoor, T.equityHub, T.v2Page, "stockScreenerV2Model"];
    const hits: string[] = [];
    for (const file of walk("src")) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/from\s+"([^"]+)"/g)) {
        if (archived.some((a) => m[1].endsWith(`/${a}`) || m[1] === `./${a}`)) {
          hits.push(`${file} -> ${m[1]}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("prompts/registry/golden tasks point at the generated door", () => {
    for (const file of [
      "src/agents/chatPrompt.ts",
      "src/agents/prompts/stockCopilotPrompt.ts",
      "src/services/meshGoldenTasks.ts",
      "src/data/productAccess.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).toContain("mcp_screener_screen_run");
      expect(src, file).not.toContain(T.legacyTool);
      expect(src, file).not.toContain(T.meshDoor);
    }
  });
});

describe("#7793 registry shrink-only pins, exact (#7838)", () => {
  it("registrations derived from source, screener adds zero (no hand counts)", () => {
    const commands = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    const commandRegistrations = (commands.match(/self\.registerTool\(new /g) ?? []).length;
    const domain = readFileSync("src/services/platformDomainCommands.ts", "utf8");
    const bootstrapRegistrations = (domain.match(/^registerBootstrapDomainCommand\(/gm) ?? [])
      .length;
    // Generated counts (Venus 2026-12-24: no manual pins): the
    // invariant is screener adds zero platform-command
    // registrations, asserted per-file below; totals are derived.
    expect(commandRegistrations).toBeGreaterThan(0);
    expect(bootstrapRegistrations).toBeGreaterThan(0);
    console.log(
      `platform command registrations (generated): ${commandRegistrations} + ${bootstrapRegistrations} bootstrap`,
    );

    const consumerFiles: string[] = [];
    let agentImports = 0;
    let directSites = 0;
    for (const file of walk("src")) {
      const src = readFileSync(file, "utf8");
      if (/from\s+"[^"]*platformCommandRegistry"/.test(src)) {
        consumerFiles.push(file);
        if (file.startsWith("src/agents/")) agentImports += 1;
      }
      if (file !== "src/services/platformCommandRegistry.ts") {
        directSites += (
          src.match(/executePlatformCommand\(|PlatformCommandRegistry\.executeTool\(/g) ?? []
        ).length;
      }
      // No screener operation is a platform command registration.
      expect(src, file).not.toMatch(/registerTool\([^)]*mcp_screener_/);
    }
    expect(consumerFiles.sort()).toEqual([
      "src/mcps/openaimp/commands.ts",
      "src/mcps/openaimp/index.ts",
      "src/mcps/scanner/workerScannerHandler.ts",
      "src/server/routes/handlers/payments.ts",
      "src/server/routes/handlers/restToolBridge.ts",
      "src/services/platformDomainCommands.ts",
      "src/services/platformTurnTools.ts",
      "src/supra/supraflo/core/asyncJobs.ts",
    ]);
    expect(agentImports).toBe(0);
    expect(directSites).toBe(8);
  });
});
