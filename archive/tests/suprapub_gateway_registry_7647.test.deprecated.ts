// @deprecated superseded-by: scripts/generate/operations/generate-operations.mjs (superseded delta from #8072 preserved path-mirrored zero-live, #7793)
/**
 * #7647 (#7579 slice 4, owner challenge 2026-12-16) — SupraPub
 * gateway mechanism pin: every operation is ONE registry entry with
 * strict field-level Zod schemas generating REST + OpenAPI and
 * MCP registration/inputSchema. Fails on hand-registered pub_*
 * tools in src/mcps/v2/server.ts, hand-written pub routes, or a
 * hand-listed gateway catalogue drifting from the registry.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SUPRAPUB_GATEWAY_OPERATIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
  supraPubGatewayCatalogue,
} from "@supra/pub";

describe("suprapub gateway registry (#7647)", () => {
  it("no hand-registered pub_* tool or metadata in the MCP server", () => {
    const server = readFileSync("src/mcps/v2/server.ts", "utf8");
    expect(server).not.toMatch(/"pub_[a-z_]+"/);
    expect(server).toContain("registerSupraPubMcpTools(server, env, caller)");
    expect(server).toContain("...SUPRAPUB_MCP_TOOL_METADATA");
  });

  it("no hand-written pub route in the REST routes file", () => {
    const routes = readFileSync("src/api/v2/routes/suprapubRoutes.ts", "utf8");
    expect(routes).not.toMatch(/\/api\/v2\/pub\//);
    expect(routes).toContain("SUPRAPUB_GATEWAY_OPERATIONS");
  });

  it("catalogue is derived from the registry (api + mcp per op)", () => {
    const catalogue = supraPubGatewayCatalogue();
    for (const op of SUPRAPUB_GATEWAY_OPERATIONS) {
      expect(catalogue.gateway).toContainEqual({
        name: op.name,
        surface: "api",
        path: op.path,
        description: op.description,
      });
      expect(catalogue.gateway).toContainEqual({
        name: op.name,
        surface: "mcp",
        path: "/mcp/v2",
        description: op.description,
      });
      expect(op.name).toMatch(/^pub_[a-z_]+$/);
      expect(op.path).toMatch(/^\/api\/v2\/pub\//);
    }
    expect(SUPRAPUB_MCP_TOOL_METADATA.map((m) => m.name)).toEqual(
      SUPRAPUB_GATEWAY_OPERATIONS.map((op) => op.name),
    );
  });

  it("every operation input schema is strict", () => {
    for (const op of SUPRAPUB_GATEWAY_OPERATIONS) {
      expect(() => op.inputSchema.parse({ unexpected: true })).toThrow();
    }
  });

  it("tekhub internal gateway is internal-only; composition route carries auth", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    const tekhub = compose.split(/\n  tekhub:\n/)[1]?.split(/\n  [a-z-]+:\n/)[0] ?? "";
    expect(tekhub).not.toMatch(/\n    ports:/);
    const wrangler = readFileSync("wrangler.tekhub.jsonc", "utf8");
    expect(wrangler).toContain('"workers_dev": false');
    expect(wrangler).not.toContain('"routes"');
    const composition = readFileSync(
      "src/api/v2/routes/platformRoutes.ts",
      "utf8",
    );
    expect(composition).toContain('c.get("caller")');
    expect(composition).toContain("401");
    // Catalogue served by tekhub includes social after slice 4.
    expect(supraPubGatewayCatalogue().channels).toContain("social");
  });

  it("send operation is in the registry as a write POST gateway (#7858)", async () => {
    const op = SUPRAPUB_GATEWAY_OPERATIONS.find((o) => o.name === "pub_send");
    expect(op?.path).toBe("/api/v2/pub/send");
    expect(op?.method).toBe("post");
    expect(op?.scope).toBe("write");
    // No caller threaded => the gateway itself refuses (defense in
    // depth behind REST 401 / per-request MCP caller).
    const output = op?.outputSchema.parse(
      await op.handler(
        {},
        { channel: "slack", text: "hi", deliveryKey: "k1" },
      ),
    ) as { ok: boolean; status: string; error?: string };
    expect(output.ok).toBe(false);
    expect(output.status).toBe("failed");
    expect(output.error).toMatch(/unauthenticated/);
    expect(
      SUPRAPUB_MCP_TOOL_METADATA.find((m) => m.name === "pub_send")?.scope,
    ).toBe("mcp:write");
  });

  it("social operation is in the registry with descriptor handler", async () => {
    const op = SUPRAPUB_GATEWAY_OPERATIONS.find(
      (o) => o.name === "pub_social_channel",
    );
    expect(op?.path).toBe("/api/v2/pub/social");
    const output = op?.outputSchema.parse(
      await op.handler({}, {}),
    ) as { channel: string; platforms: unknown[] };
    expect(output.channel).toBe("social");
    expect(output.platforms).toHaveLength(5);
  });
});
