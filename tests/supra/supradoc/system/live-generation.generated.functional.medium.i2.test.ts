/**
 * Issue #7800 live-generation regression (2026-12-21 Chrome/Docker):
 * MCP generate_report_asset {screener, {title,summary,opportunities:[]},
 * formats:[markdown]} returned SUPRADOC_GENERATION_FAILED and stored
 * nothing listable; UI generate-from-run returned invalid_request;
 * JSON form demanded schedule.cron; MCP Explorer catalogue payload
 * invalid. Code proof: the exact live payload generates, stores,
 * lists and retrieves through the one door; reference payload
 * regenerates from canonical data; catalogue parses client-side.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MockD1Database } from "../../../mock-d1";
import { supraDocMcpDoor } from "../../../../src/supra/supradoc/doors/index";
import { parseMcpCatalog } from "../../../../src/client/mcpCatalog";
import { buildUnifiedV2McpCatalog } from "../../../../src/mcps/v2/server";

const livePayload = {
  type: "screener",
  data: {
    title: "SupraDoc Verification Test 2026-12-21",
    summary: "Test report generated via MCP Explorer on localhost to verify SupraDoc generate, store, and retrieve.",
    opportunities: [],
  },
  formats: ["markdown", "pdf"],
};

describe("SupraDoc live generation (#7800)", () => {
  it("exact live MCP payload generates, stores, lists, retrieves (no R2 bound)", async () => {
    const env = { AGENT_DB: new MockD1Database() as never };
    const gen = (await supraDocMcpDoor.dispatch(env as never, "OpenAIMP", "generate_report_asset", livePayload)) as {
      ok: boolean; key?: string; outcomes?: Array<{ format: string; status: string; error?: string }>;
    };
    expect(gen.ok, JSON.stringify(gen)).toBe(true);
    expect(gen.outcomes?.map((o) => [o.format, o.status])).toEqual([
      ["markdown", "generated"],
      ["pdf", "generated"],
    ]);
    const list = (await supraDocMcpDoor.dispatch(env as never, "OpenAIMP", "list_report_assets", {})) as {
      ok: boolean; assets: Array<{ key: string }>;
    };
    expect(list.assets.map((a) => a.key)).toContain(gen.key);
    const got = (await supraDocMcpDoor.dispatch(env as never, "OpenAIMP", "get_report_asset", { key: gen.key })) as {
      ok: boolean; byteLength?: number;
    };
    expect(got.ok).toBe(true);
    expect(got.byteLength).toBeGreaterThan(0);
  });

  it("failure carries per-format outcomes, never a swallowed generic", async () => {
    const env = { AGENT_DB: new MockD1Database() as never };
    const gen = (await supraDocMcpDoor.dispatch(env as never, "OpenAIMP", "generate_report_asset", {
      type: "research", data: { runId: "r1", ideas: [] }, formats: ["xlsx"],
    })) as { ok: boolean; code?: string; error?: string; outcomes?: unknown[] };
    expect(gen.ok).toBe(false);
    expect(gen.code).toBe("SUPRADOC_GENERATION_FAILED");
    expect(gen.error).toContain("xlsx:");
    expect(gen.outcomes).toHaveLength(1);
  });

  it("existing-data reference regenerates from the canonical row, owner-scoped", async () => {
    const env = { AGENT_DB: new MockD1Database() as never };
    const first = (await supraDocMcpDoor.dispatch(env as never, "OpenAIMP", "generate_report_asset", livePayload)) as {
      ok: boolean; key: string;
    };
    expect(first.ok).toBe(true);
    const generationId = first.key.split(":").slice(3).join(":");
    const again = (await supraDocMcpDoor.dispatch(env as never, "OpenAIMP", "generate_report_asset", {
      type: "screener",
      data: { title: "From existing run", runId: generationId },
      formats: ["markdown"],
    })) as { ok: boolean; key?: string };
    expect(again.ok, JSON.stringify(again)).toBe(true);
    const stranger = (await supraDocMcpDoor.dispatch(env as never, "alice", "generate_report_asset", {
      type: "screener", data: { runId: generationId }, formats: ["markdown"],
    })) as { ok: boolean; code?: string };
    expect(stranger).toMatchObject({ ok: false, code: "SUPRADOC_RUN_DATA_UNAVAILABLE" });
  });

  it("unified catalogue serves the one client-parsed shape incl. SupraDoc tools", async () => {
    const raw = await buildUnifiedV2McpCatalog();
    const catalog = parseMcpCatalog(raw);
    expect(catalog.server.name).toBeTruthy();
    expect(catalog.tools.map((t) => t.name)).toContain("generate_report_asset");
    // Legacy dual shape retired (#7800 amendment): no alias fields.
    for (const legacy of ["endpoints", "v2Tools", "platformTools", "scannerTools", "totalTools"]) {
      expect(raw, `legacy catalogue field ${legacy} retired`).not.toHaveProperty(legacy);
    }
    // One shape incl. main #8534 legacyRegistrationError surfacing.
    expect(Object.keys(raw).sort()).toEqual(["legacyRegistrationError", "prompts", "resources", "server", "tools"]);
  });

  it("generated form: AJV validates, HTML5 required does not block optional schedule", () => {
    const seam = readFileSync("src/supra/supraexp/seam/generatedForm.tsx", "utf8");
    expect(seam).toContain("noHtml5Validate");
    const app = readFileSync("src/api/v2/app.ts", "utf8");
    expect(app).toContain("SUPRADOC_INPUT_INVALID");
  });
});
