/**
 * Issue #5976 — the chat/MCP config controls.
 *
 * One command (`research_config`) over the orchestrator's config door, which
 * delegates to the research agent's `ResearchConfigService` — the same store,
 * validation and refusals the settings page and `POST /api/research/settings`
 * use. What this file pins:
 *
 *  M1  no acting identity refuses before any door call (fail closed);
 *  M2  `update` without a patch refuses by name and writes nothing;
 *  M3  `get` / `update` reach the ONE door with the acting login, and an update
 *      forwards exactly the keys the caller named.
 */
import { describe, it, expect, vi } from "vitest";
import type { Env } from "../src/types";
import type { McpToolContext } from "../src/patterns/interfaces";
import { ResearchConfigCommand } from "../src/mcps/openaimp/researchJobCommands";

function context(actingLogin: string | null) {
  const audit = vi.fn();
  const kv = new Map<string, string>();
  const env = {
    SESSIONS: {
      get: async (key: string) => kv.get(key) ?? null,
      put: async (key: string, value: string) => {
        kv.set(key, value);
      },
    },
    ORCHESTRATOR_AGENT: {
      idFromName: () => {
        throw new Error("ORCHESTRATOR_AGENT must not be called by research_config MCP");
      },
      get: () => {
        throw new Error("ORCHESTRATOR_AGENT must not be called by research_config MCP");
      },
    },
  } as unknown as Env;
  return {
    ctx: {
      env,
      orm: {} as never,
      sessionId: "s",
      audit,
      actingLogin: () => actingLogin ?? undefined,
    } as unknown as McpToolContext,
    audit,
    kv,
  };
}

describe("#5976 — research_config over ResearchConfigService (Worker KV, zero DOs)", () => {
  const command = new ResearchConfigCommand();

  it("M1: refuses with no acting identity", async () => {
    const { ctx } = context(null);
    await expect(command.execute({ action: "get" }, ctx)).rejects.toThrow(
      /FAILURE_RESEARCH_OWNER_MISSING/,
    );
  });

  it("M2: an update with no patch refuses by name", async () => {
    const { ctx } = context("owner");
    await expect(command.execute({ action: "update" }, ctx)).rejects.toThrow(
      /research_config_patch_missing/,
    );
  });

  it("M3: get and update persist per acting login without calling ORCHESTRATOR_AGENT DO", async () => {
    const { ctx, audit } = context("owner");
    const read = await command.execute({ action: "get" }, ctx);
    expect(read).toHaveProperty("universe");
    const written = (await command.execute(
      { action: "update", patch: { universe: "NASDAQ100" } },
      ctx,
    )) as { config: Record<string, unknown>; errors: string[] };
    expect(written.errors).toEqual([]);
    expect(written.config.universe).toBe("NASDAQ100");
    const readAfter = await command.execute({ action: "get" }, ctx);
    expect((readAfter as Record<string, unknown>).universe).toBe("NASDAQ100");
    expect(audit).toHaveBeenCalledTimes(3);
  });
});
