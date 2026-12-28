// @vitest-environment node
/**
 * #8167 PR1 — framework door middleware (SupraVia #7677).
 *
 * Behaviour, not list pins: declaration refuses missing/public-
 * without-reason auth; registration refuses gate disagreement with
 * SupraSec; the wrapper gates, parses, audits exactly once, and
 * queues or runs sync from the declaration; the migrated Options
 * doors keep name/scope/HITL/execution parity; and the derived
 * invariant shrinks — registerTool call sites in src/supra live
 * only in the framework wrapper plus the not-yet-migrated door
 * modules (ceiling ratchet, never a hand-restated exact list).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  defineOperation,
  operationMcpToolMetadata,
  operationCatalogueDeclaration,
  registerMcpOperations,
  type AnyOperationDeclaration,
} from "@supra/via/gateway";
import {
  OPTIONS_COPILOT_DOORS,
  OPTIONS_COPILOT_MCP_TOOL_METADATA,
  OPTIONS_COPILOT_OPERATIONS,
} from "../../../../src/supra/suprares/doors/optionsCopilotMcpTools";

const baseDoor = {
  capability: "suprares",
  slug: "res",
  operation: "probe_door",
  mcpName: "probe_door",
  method: "post" as const,
  path: "/api/v2/res/probe_door",
  description: "Probe door for framework tests.",
  schema: { input: { tool: z.object({ value: z.string().min(1) }) } },
  source:
    "tests/supra/supravia/component/framework-door-middleware.generated.contract.small.i2.test.ts:probe",
  permission: { scope: "mcp:write" as const, mode: "session" as const, hitl: "none" as const },
  execution: "sync" as const,
  audit: { event: "probe_door" },
  service: {
    name: "suprares.probe_door",
    execute: async (
      input: { value: string },
      context: { audit: (t: string, a: string, p: Record<string, unknown>) => void },
    ) => {
      context.audit("probe_door", "mcp", { value: input.value });
      return { echoed: input.value };
    },
  },
};

function fakeServer() {
  const tools = new Map<string, (args: unknown) => Promise<unknown>>();
  const server = {
    registerTool: (
      name: string,
      _config: unknown,
      handler: (args: unknown) => Promise<unknown>,
    ) => {
      tools.set(name, handler);
    },
  };
  return { server: server as never, tools };
}

const caller = { userLogin: "operator@example.com", principalKind: "session" };
const env = {} as never;

describe("defineOperation declaration (#8167)", () => {
  it("refuses missing auth — no default, never an open door", () => {
    const { permission: _permission, ...withoutAuth } = baseDoor;
    expect(() => defineOperation(withoutAuth as never)).toThrow(/auth is required/);
  });

  it("refuses a public door without a reviewable reason", () => {
    expect(() =>
      defineOperation({ ...baseDoor, permission: { public: true, reason: " ", hitl: "none" } } as never),
    ).toThrow(/public operation requires/);
  });

  it("projects onto the SupraReg catalogue shape field-for-field", () => {
    const door = defineOperation(baseDoor) as AnyOperationDeclaration;
    const projection = operationCatalogueDeclaration(door);
    expect(projection).toMatchObject({
      capability: "suprares",
      slug: "res",
      operation: "probe_door",
      mcpName: "probe_door",
      scope: "write",
      method: "post",
      path: "/api/v2/res/probe_door",
    });
    expect(projection.inputSchema).toBe(baseDoor.schema.input.tool);
  });
});

describe("registerMcpOperations wrapper (#8167)", () => {
  it("refuses registration when declared scope disagrees with SupraSec", () => {
    const { server } = fakeServer();
    const door = defineOperation(baseDoor) as AnyOperationDeclaration;
    expect(() =>
      registerMcpOperations(server, env, caller, [door], {
        resolveScope: () => "mcp:admin",
      }),
    ).toThrow(/disagrees with SupraSec/);
  });

  it("refuses registration of an unscoped tool and of a scoped tool redeclared public", () => {
    const { server } = fakeServer();
    const door = defineOperation(baseDoor) as AnyOperationDeclaration;
    expect(() => registerMcpOperations(server, env, caller, [door], { resolveScope: () => null })).toThrow(
      /unscoped/,
    );
    const publicDoor = defineOperation({
      ...baseDoor,
      permission: { public: true, reason: "probe", hitl: "none" as const },
    }) as AnyOperationDeclaration;
    expect(() =>
      registerMcpOperations(server, env, caller, [publicDoor], {
        resolveScope: () => "mcp:write",
      }),
    ).toThrow(/declared public/);
  });

  it("gates, parses, runs the handler once, and forwards audit exactly once", async () => {
    const { server, tools } = fakeServer();
    const authorize = vi.fn(async () => ({ allowed: true, scope: "mcp:write" as const }));
    const audit = vi.fn();
    const door = defineOperation(baseDoor) as AnyOperationDeclaration;
    registerMcpOperations(server, env, caller, [door], {
      authorize: authorize as never,
      resolveScope: () => "mcp:write",
      audit,
    });
    const result = (await tools.get("probe_door")!({ value: "x" })) as {
      content: { text: string }[];
    };
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(JSON.parse(result.content[0].text)).toEqual({ echoed: "x" });
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ type: "probe_door", agent: "mcp" });
  });

  it("denial propagates, handler never runs, denial audit forwards once", async () => {
    const { server, tools } = fakeServer();
    const handler = vi.fn(async () => ({}));
    const authorize = vi.fn(
      async (
        _port: unknown,
        _principal: unknown,
        _tool: unknown,
        opts: { audit: (t: string, a: string, p: Record<string, unknown>) => void },
      ) => {
        opts.audit("mcp.permission_denied", "mcp", { tool: "probe_door" });
        throw new Error("denied");
      },
    );
    const audit = vi.fn();
    const door = defineOperation({
      ...baseDoor,
      service: { name: "suprares.probe_door", execute: handler },
    }) as AnyOperationDeclaration;
    registerMcpOperations(server, env, caller, [door], {
      authorize: authorize as never,
      resolveScope: () => "mcp:write",
      audit,
    });
    await expect(tools.get("probe_door")!({ value: "x" })).rejects.toThrow("denied");
    expect(handler).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({ type: "mcp.permission_denied" });
  });

  it("queued execution submits through the injected port when D1 is bound, sync otherwise", async () => {
    const submitQueued = vi.fn(async () => ({ status: "queued" }));
    const authorize = vi.fn(async () => ({ allowed: true, scope: "mcp:write" as const }));
    const door = defineOperation({
      ...baseDoor,
      execution: "supraflo" as const,
    }) as AnyOperationDeclaration;

    const bound = fakeServer();
    registerMcpOperations(bound.server, { AGENT_DB: {} } as never, caller, [door], {
      authorize: authorize as never,
      resolveScope: () => "mcp:write",
      submitQueued,
    });
    const queued = (await bound.tools.get("probe_door")!({ value: "x" })) as {
      content: { text: string }[];
    };
    expect(submitQueued).toHaveBeenCalledTimes(1);
    expect(JSON.parse(queued.content[0].text)).toEqual({ status: "queued" });

    const unbound = fakeServer();
    registerMcpOperations(unbound.server, env, caller, [door], {
      authorize: authorize as never,
      resolveScope: () => "mcp:write",
      submitQueued,
    });
    const sync = (await unbound.tools.get("probe_door")!({ value: "y" })) as {
      content: { text: string }[];
    };
    expect(submitQueued).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sync.content[0].text)).toEqual({ echoed: "y" });
  });
});

describe("Options Copilot migration parity (#8167 PR1)", () => {
  it("names, gate scope, HITL, and execution are preserved verbatim", () => {
    expect(OPTIONS_COPILOT_DOORS.map((d) => d.mcpName)).toEqual([
      "run_options_strategy_screen",
      "options_copilot_stage_control",
    ]);
    for (const door of OPTIONS_COPILOT_DOORS) {
      expect(door.auth).toEqual({ scope: "mcp:write", mode: "session" });
      expect(door.hitl).toBe("none");
      expect(door.execution).toBe("supraflo");
    }
    expect(OPTIONS_COPILOT_MCP_TOOL_METADATA).toEqual(operationMcpToolMetadata(OPTIONS_COPILOT_DOORS));
    expect(
      OPTIONS_COPILOT_MCP_TOOL_METADATA.map((m) => [m.name, m.scope, m.executionMode]),
    ).toEqual([
      ["run_options_strategy_screen", "mcp:write", "supraflo"],
      ["options_copilot_stage_control", "mcp:write", "supraflo"],
    ]);
    // Compatibility view the catalogue/chat dispatch consumes.
    expect(OPTIONS_COPILOT_OPERATIONS.map((op) => [op.name, op.scope, op.executionMode])).toEqual([
      ["run_options_strategy_screen", "mcp:write", "supraflo"],
      ["options_copilot_stage_control", "mcp:write", "supraflo"],
    ]);
  });
});

describe("derived invariant: registerTool outside the wrapper shrinks (#8167)", () => {
  function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path, out);
      else if (/\.tsx?$/.test(entry.name)) out.push(path);
    }
    return out;
  }

  it("Options door no longer registers directly; remaining direct sites only shrink", () => {
    const direct = walk("src/supra").filter((file) =>
      /\.registerTool\s*\(/.test(readFileSync(file, "utf8")),
    );
    // The migrated door is out; the framework wrapper is in.
    expect(direct).not.toContain("src/supra/suprares/doors/optionsCopilotMcpTools.ts");
    expect(direct).toContain("src/supra/supravia/gateway/registerMcpOperations.ts");
    // Ceiling ratchet: 11 direct-register files before PR1
    // (Stock doors landed since prep), 11 after — the wrapper
    // replaces Options; outside-wrapper 11 -> 10. Later slices lower
    // this ceiling; it never rises. End state (#8167 PR5): 1.
    expect(direct.length).toBeLessThanOrEqual(11);
    const outsideWrapper = direct.filter(
      (file) => file !== "src/supra/supravia/gateway/registerMcpOperations.ts",
    );
    expect(outsideWrapper.length).toBeLessThanOrEqual(10);
  });
});
