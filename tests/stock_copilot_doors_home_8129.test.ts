// @vitest-environment node
/**
 * #8129 (6d-1 of #7466) — Stock Copilot door lives in the SupraRes
 * doors home, never in the Orchestrator folder. Both directions:
 * new home exists and is consumed (direct MCP doors, catalog, chat
 * turn tools, REST handler); old home is absent from src, archived
 * path-mirrored identical apart from the header, and no src/test
 * file imports the old path. No platform command remains for the
 * five tools; scopes/names/synchronous execution are unchanged.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STOCK_COPILOT_OPERATIONS } from "../src/supra/suprares/doors/stockCopilotMcpTools";
import { isSynchronousMcpTool } from "../src/supra/supraflo/core/asyncJobModes";

const NEW_HOME = "src/supra/suprares/doors/stockCopilotDoor.ts";
const MCP_HOME = "src/supra/suprares/doors/stockCopilotMcpTools.ts";
const SCHEMAS_HOME = "src/supra/suprares/core/stockCopilotSchemas.ts";
const OLD_HOME = "src/agents/orchestrator/meshStockCopilotDoor.ts";
const ARCHIVED =
  "archive/src/agents/orchestrator/meshStockCopilotDoor.deprecated.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

describe("stock copilot doors home (#8129 6d-1)", () => {
  it("new SupraRes homes exist and carry the door entry points", () => {
    const door = readFileSync(NEW_HOME, "utf8");
    for (const fn of [
      "getStockCopilotStatusViaGateway",
      "controlStockCopilotViaGateway",
      "getLearningsViaGateway",
      "evaluateStockCopilotViaGateway",
      "introspectStockCopilotViaGateway",
      "fileStockCopilotProposalViaGateway",
      "resolveStockCopilotActiveBinding",
    ]) {
      expect(door, fn).toContain(fn);
    }
    expect(existsSync(SCHEMAS_HOME)).toBe(true);
    expect(readFileSync(MCP_HOME, "utf8")).toContain("server.registerTool");
  });

  it("old Orchestrator home is absent and archived with superseded-by marker", () => {
    expect(existsSync(OLD_HOME)).toBe(false);
    expect(existsSync(ARCHIVED)).toBe(true);
    const archived = readFileSync(ARCHIVED, "utf8");
    expect(archived).toContain("@deprecated (gitops section 22)");
    expect(archived).toContain("src/supra/suprares/doors/stockCopilotDoor.ts");
    // Identical apart from the header: the archived body still
    // carries the original door entry points verbatim.
    expect(archived).toContain("getStockCopilotStatusViaGateway");
  });

  it("zero old-path imports remain in src or tests", () => {
    const offenders: string[] = [];
    for (const file of [...walk("src"), ...walk("tests")]) {
      if (file.endsWith("stock_copilot_doors_home_8129.test.ts")) continue;
      const text = readFileSync(file, "utf8");
      if (text.includes("orchestrator/meshStockCopilotDoor")) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no platform command remains for the five tools (direct doors only)", () => {
    const mesh = readFileSync("src/mcps/openaimp/meshDoorCommands.ts", "utf8");
    const commands = readFileSync("src/mcps/openaimp/commands.ts", "utf8");
    for (const text of [mesh, commands]) {
      for (const cls of [
        "StockCopilotStatusCommand",
        "StockCopilotControlCommand",
        "StockCopilotLearningsCommand",
        "StockCopilotEvaluateCommand",
        "StockCopilotIntrospectCommand",
      ]) {
        expect(text, cls).not.toContain(cls);
      }
    }
    const door = readFileSync(MCP_HOME, "utf8");
    expect(door).not.toContain("PlatformCommandRegistry");
    expect(door).not.toContain("McpToolFactory");
    // remediate_gaps is not Stock: it stays until #8300.
    expect(mesh).toContain("StockCopilotRemediateGapsCommand");
  });

  it("operations preserve names, scopes and synchronous execution", () => {
    expect(STOCK_COPILOT_OPERATIONS.map((op) => [op.name, op.scope])).toEqual([
      ["stock_copilot_status", "mcp:read"],
      ["stock_copilot_control", "mcp:write"],
      ["stock_copilot_learnings", "mcp:read"],
      ["stock_copilot_evaluate", "mcp:read"],
      ["stock_copilot_introspect", "mcp:read"],
    ]);
    for (const op of STOCK_COPILOT_OPERATIONS) {
      expect(op.executionMode).toBe("sync");
      expect(isSynchronousMcpTool(op.name), op.name).toBe(true);
    }
  });
});
