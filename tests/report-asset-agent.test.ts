import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * #7214: ReportAssetAgent is retired and inert.
 *
 * Nothing in production imports the deprecated agent or dispatch
 * files, and their bodies call nothing: every helper and dispatch
 * function throws the coded deprecation error. The bound class name
 * lives only in the inert tombstone so REPORT_ASSET_AGENT still
 * resolves; its methods throw the same coded error without touching
 * storage. Doors are served by the SupraDoc seam (covered in
 * tests/supradoc_report_assets_7214.test.ts).
 *
 * #1958: the tombstone extends PortThink, whose runtime import graph
 * (@cloudflare/think) needs workerd schemes the node vitest harness
 * cannot load. The Think base is therefore stubbed here, while the
 * source-evidence tests pin the real import graph.
 */

vi.mock("agents", () => ({
  Agent: class {},
}));

vi.mock("@cloudflare/think", () => ({
  Think: class {},
}));

describe("#7214 deprecated report-asset helpers are inert", () => {
  it("reportAssetAgentName throws the coded deprecation error", async () => {
    const { reportAssetAgentName } = await import("../src/agents/report-asset-agent.deprecated");
    expect(() => reportAssetAgentName("alice")).toThrow(/REPORT_ASSET_AGENT_DEPRECATED/);
  });

  it("generatePdfAsset throws instead of generating", async () => {
    const { generatePdfAsset } = await import("../src/agents/report-asset-agent.deprecated");
    await expect(
      generatePdfAsset({}, "alice", { type: "research", data: {} }),
    ).rejects.toThrow(/REPORT_ASSET_AGENT_DEPRECATED/);
  });

  it("generatePdfAssetWithBytes throws instead of generating", async () => {
    const { generatePdfAssetWithBytes } = await import("../src/agents/report-asset-agent.deprecated");
    await expect(
      generatePdfAssetWithBytes({}, "alice", { type: "options", data: {} }),
    ).rejects.toThrow(/REPORT_ASSET_AGENT_DEPRECATED/);
  });

  it("getPdfAsset throws instead of reading storage", async () => {
    const { getPdfAsset } = await import("../src/agents/report-asset-agent.deprecated");
    await expect(getPdfAsset({}, "alice", "some-key")).rejects.toThrow(
      /REPORT_ASSET_AGENT_DEPRECATED/,
    );
  });

  it("the deprecated dispatch throws instead of dispatching", async () => {
    const { dispatchReportAssetA2A, reportAssetA2AOutcome } = await import(
      "../src/agents/reportAssetA2aDispatch.deprecated"
    );
    await expect(dispatchReportAssetA2A({}, "test", {})).rejects.toThrow(
      /REPORT_ASSET_AGENT_DEPRECATED/,
    );
    expect(() =>
      reportAssetA2AOutcome({}, "test", { ok: true, correlationId: "c1" }),
    ).toThrow(/REPORT_ASSET_AGENT_DEPRECATED/);
  });

  it("both deprecated files import nothing and call nothing outbound", () => {
    for (const rel of [
      "../src/agents/report-asset-agent.deprecated.ts",
      "../src/agents/reportAssetA2aDispatch.deprecated.ts",
    ]) {
      const text = readFileSync(join(__dirname, rel), "utf8");
      expect(text).not.toMatch(/^import\s/m);
      expect(text).not.toContain("ctx.storage");
      expect(text).not.toContain("reportBlobStore");
      expect(text).not.toContain("fetch(");
      expect(text).toContain("REPORT_ASSET_AGENT_DEPRECATED");
    }
  });
});

describe("#1958/#7214 report asset tombstone extends PortThink and stays inert", () => {
  const src = () =>
    readFileSync(join(__dirname, "../src/agents/reportAssetAgentTombstone.ts"), "utf8");

  it("extends PortThink from the adapter, never raw Think or Agent", () => {
    const text = src();
    expect(text).toMatch(/export\s+class\s+ReportAssetAgent\s+extends\s+PortThink\b/);
    expect(text).toMatch(/import\s*\{\s*PortThink\s*\}\s*from\s*"\.\.\/actors\/thinkAdapter"/);
    expect(text).not.toContain('from "@cloudflare/think"');
    expect(text).not.toMatch(/import\s*\{\s*Agent\s*\}\s*from\s*"agents"/);
    // The RPC surface is untouched by the migration.
    expect(text).toContain("async generateAsset(");
    expect(text).toContain("async getAsset(");
  });

  it("inherits PortThink statically (prototype chain, no DO runtime needed)", async () => {
    const { ReportAssetAgent } = await import("../src/agents/reportAssetAgentTombstone");
    const { PortThink } = await import("../src/actors/thinkAdapter");
    expect(Object.getPrototypeOf(ReportAssetAgent)).toBe(PortThink);
    expect(Object.create(ReportAssetAgent.prototype)).toBeInstanceOf(PortThink);
    expect(typeof ReportAssetAgent.prototype.generateAsset).toBe("function");
    expect(typeof ReportAssetAgent.prototype.getAsset).toBe("function");
  });

  /** Constructor-free instance: the DO constructor needs workerd ctx. */
  async function bareInstance() {
    const { ReportAssetAgent } = await import("../src/agents/reportAssetAgentTombstone");
    const inst = Object.create(ReportAssetAgent.prototype) as any;
    const store = new Map<string, unknown>();
    inst.storageCalls = [] as string[];
    inst.ctx = {
      storage: {
        put: async (k: string, v: unknown) => {
          inst.storageCalls.push(`put:${k}`);
          store.set(k, v);
        },
        get: async (k: string) => {
          inst.storageCalls.push(`get:${k}`);
          return store.get(k) ?? null;
        },
        list: async () => {
          inst.storageCalls.push("list");
          return new Map(store);
        },
      },
    };
    inst.env = {};
    return inst;
  }

  it("every RPC method throws the coded deprecation error and touches no storage", async () => {
    const inst = await bareInstance();
    await expect(inst.generateAsset({ type: "research", data: {} })).rejects.toThrow(
      /REPORT_ASSET_AGENT_DEPRECATED/,
    );
    await expect(inst.generateAssetOutcome({ type: "research", data: {} })).rejects.toThrow(
      /REPORT_ASSET_AGENT_DEPRECATED/,
    );
    await expect(inst.getAsset("report:pdf:research:aaa")).rejects.toThrow(
      /REPORT_ASSET_AGENT_DEPRECATED/,
    );
    await expect(inst.listAssets()).rejects.toThrow(/REPORT_ASSET_AGENT_DEPRECATED/);
    await expect(inst.handleA2A({}, "test")).rejects.toThrow(
      /REPORT_ASSET_AGENT_DEPRECATED/,
    );
    expect(inst.storageCalls).toEqual([]);
  });

  describe("Think turn path inherited from PortThink (adapter protocol)", () => {
    async function bareWithHooks(hooks: any) {
      const inst = await bareInstance();
      inst.portHooks = hooks;
      return inst;
    }

    const thinkCtx = () => ({
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      tools: {},
      model: { modelId: "test-model" },
      continuation: false,
      body: {},
    });

    it("one-shot override returns without delegating to port hooks, exactly once", async () => {
      const seen: unknown[] = [];
      const inst = await bareWithHooks({
        beforeTurn: async (ctx: unknown) => {
          seen.push(ctx);
          return { instructions: "from hooks" };
        },
      });
      inst.setPortTurnOverride({ instructions: "one-shot" });
      expect(await inst.beforeTurn(thinkCtx())).toEqual({ instructions: "one-shot" });
      expect(seen).toHaveLength(0);
      // The override is consumed: the next turn delegates again.
      // The consumed one-shot makes the next turn delegate to the hooks again; the
      // hooks' config passes through intact and PortThink adds only the web tools (#3494/#3495).
      const delegated: any = await inst.beforeTurn(thinkCtx());
      expect(delegated).toMatchObject({ instructions: "from hooks" });
      expect(Object.keys(delegated.tools).sort()).toEqual(["web_fetch", "web_search"]);
      expect(seen).toHaveLength(1);
    });

    it("direct turns delegate beforeTurn once, with the port-mapped context", async () => {
      const seen: any[] = [];
      const inst = await bareWithHooks({
        beforeTurn: async (ctx: any) => {
          seen.push(ctx);
          return { instructions: "do it", maxSteps: 2 };
        },
      });
      const config: any = await inst.beforeTurn(thinkCtx());
      // Hook-supplied fields pass through exactly; PortThink adds only the web tools (#3494/#3495).
      expect(config).toMatchObject({ instructions: "do it", maxSteps: 2 });
      expect(Object.keys(config.tools).sort()).toEqual(["web_fetch", "web_search"]);
      expect(seen).toHaveLength(1);
      expect(seen[0].system).toBe("sys");
      expect(seen[0].messages).toEqual([{ role: "user", content: "hi" }]);
    });

    it("onChatResponse records during adapter turns and flushes only after", async () => {
      const responses: any[] = [];
      const inst = await bareWithHooks({
        onChatResponse: async (r: any) => {
          responses.push(r);
        },
      });
      const thinkResult = {
        message: { id: "a1", role: "assistant", parts: [{ type: "text", text: "hello" }] },
      };
      inst.beginAdapterTurn();
      await inst.onChatResponse(thinkResult);
      expect(inst.lastThinkResponse).toBe(thinkResult);
      expect(responses).toHaveLength(0);
      inst.endAdapterTurn();
      await inst.onChatResponse(thinkResult);
      expect(responses).toHaveLength(1);
      expect(responses[0].status).toBe("completed");
      expect(responses[0].message.parts).toEqual([{ type: "text", text: "hello" }]);
    });

    it("onChatError is synchronous: a string hook controls the error text", async () => {
      const inst = await bareWithHooks({
        onChatError: (err: unknown) => `friendly: ${(err as Error).message}`,
      });
      expect(inst.onChatError(new Error("provider down"))).toBe("friendly: provider down");
      inst.beginAdapterTurn();
      inst.onChatError(new Error("provider down"));
      expect(inst.adapterTurnErrorReported).toBe(true);
      inst.endAdapterTurn();
    });

    it("with no port hooks, beforeTurn is void and onChatError passes the error through", async () => {
      const inst = await bareInstance();
      expect(await inst.beforeTurn(thinkCtx())).toBeUndefined();
      const err = new Error("raw");
      expect(inst.onChatError(err)).toBe(err);
    });
  });
});

describe("#2349/#7214 report asset list surface is retired", () => {
  it("listAssets remains on the tombstone RPC surface and throws inertly", async () => {
    const { ReportAssetAgent } = await import("../src/agents/reportAssetAgentTombstone");
    expect(typeof ReportAssetAgent.prototype.listAssets).toBe("function");
    const inst = Object.create(ReportAssetAgent.prototype) as any;
    inst.ctx = { storage: { list: async () => { throw new Error("must not be called"); } } };
    inst.env = {};
    await expect(inst.listAssets(1)).rejects.toThrow(/REPORT_ASSET_AGENT_DEPRECATED/);
  });
});
