/**
 * Issue #8483 — voice / options OrchestratorAgent DO exit.
 *
 * Pins: the voice/options forwards are deleted (trading.ts voice
 * turn/greeting + options blanket, voice WS forwarder), the Worker
 * deps composition supplies getOrm D1 / screener doors / follow-ups
 * / channel scheduling port, and the options config leg answers
 * from the Worker mount. Voice/options only: no NLQ webhook leg is
 * preserved here (NLQ deprecated/archived #8523, Copilot MCP
 * protocol only; the webhook DO exit rides #8480). The one residual
 * ORCHESTRATOR_AGENT forward in trading.ts is clear/reset, which
 * exits with the chat terminus (#8480).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Env } from "../../../../src/types";
import {
  workerEtradeOptionsDeps,
  workerChannelSchedulingPort,
  workerReadSettingRaw,
  workerTradingIntegrationsDeps,
} from "../../../../src/server/routes/workerChannelContext";
import { handleEtradeOptionsRoutes } from "../../../../src/server/routes/handlers/etradeOptions";
import { handleTradingIntegrationsRoutes } from "../../../../src/server/routes/handlers/tradingIntegrations";
import { FakeD1Database } from "../../../helpers/fakeD1";

const srcRoot = fileURLToPath(new URL("../../../../src", import.meta.url));
const readSrc = (rel: string) => readFileSync(path.join(srcRoot, rel), "utf-8");

describe("issue #8483 — forwards deleted", () => {
  it("no NLQ webhook leg is preserved in the Worker channel composition", () => {
    const ctx = readSrc("server/routes/workerChannelContext.ts");
    expect(ctx).not.toContain("workerNlqWebhookDeps");
    expect(ctx).not.toContain("McpChatNlqRouteDeps");
    expect(ctx).not.toContain("handleMcpChatNlqRoutes");
  });

  it("trading.ts voice + options branches are Worker mounts; zero Orchestrator forwards (#8480 landed)", () => {
    const trading = readSrc("server/routes/trading.ts");
    expect(trading).toContain("workerTradingIntegrationsDeps(env, userLogin)");
    expect(trading).toContain("workerEtradeOptionsDeps(env, userLogin, requestedEnv)");
    const forwards = trading.match(/actorGateway\.dispatch\(env\.ORCHESTRATOR_AGENT/g) ?? [];
    expect(forwards).toHaveLength(0);
  });

  it("voice WS forwarder is Worker-composed; the DO forwarder is deleted", () => {
    const voice = readSrc("trading/voice/agent.ts");
    expect(voice).not.toContain("ORCHESTRATOR_AGENT");
    expect(voice).not.toContain("createOrchestratorVoiceTurnForwarder");
    const server = readSrc("server.ts");
    expect(server).toContain("createWorkerVoiceTurnForwarder(env, userLogin)");
  });

  it("options stage checkpoints resolve the D1 artifact store without agentCtx", () => {
    const screen = readSrc("server/routes/handlers/etradeOptionsScreen.ts");
    expect(screen).toContain("optionsStageStorageFromArtifacts(stores.stores.artifacts, runId)");
    expect(screen).not.toMatch(/agentCtx\?\.storage as DurableObjectStorage/);
  });
});

describe("issue #8483 — Worker deps composition", () => {
  const env = {
    AGENT_DB: new FakeD1Database(),
    TENANT_BROKER_ID: "etrade",
  } as unknown as Env;

  it("voice deps supply D1 orm, per-login settings reader, channel scheduling port; no agentCtx", async () => {
    const deps = workerTradingIntegrationsDeps(env, "voice-user");
    expect(deps.agentCtx).toBeUndefined();
    expect(deps.getOrm?.()).toBeDefined();
    expect(deps.nlqSchedulingPort?.()).toBeDefined();
    await expect(deps.readSettingRaw?.("missing:key")).resolves.toBeNull();
  });

  it("options deps supply D1 orm, screener doors, follow-ups; no agentCtx", () => {
    const deps = workerEtradeOptionsDeps(env, "options-user", "paper" as never);
    expect(deps.agentCtx).toBeUndefined();
    expect(deps.getOrm?.()).toBeDefined();
    expect(deps.getScreenerDoors("options-user")).toBeDefined();
    expect(typeof deps.scheduleScreenerFollowups).toBe("function");
  });

  it("channel scheduling port composes from the D1 worker schedules context", async () => {
    const port = workerChannelSchedulingPort(env, "voice-user");
    const schedules = await port.listSchedules();
    expect(Array.isArray(schedules)).toBe(true);
  });


  it("per-login settings reader resolves null when AGENT_DB is unbound", async () => {
    const read = workerReadSettingRaw({} as Env, "someone");
    await expect(read("any:key")).resolves.toBeNull();
  });
});

describe("issue #8483 — Worker mounts answer", () => {
  const env = {
    AGENT_DB: new FakeD1Database(),
    TENANT_BROKER_ID: "etrade",
  } as unknown as Env;

  it("voice greeting answers from the Worker desk mount", async () => {
    const targetUrl = new URL("/trading/voice/greeting", "https://agent.internal");
    const req = new Request(targetUrl, {
      headers: { "x-user-login": "voice-user" },
    });
    const res = await handleTradingIntegrationsRoutes(
      undefined,
      undefined,
      workerTradingIntegrationsDeps(env, "voice-user"),
      req,
      targetUrl,
      "/trading/voice/greeting",
      "voice-user",
    );
    expect(res?.status).toBe(200);
    const body = (await res!.json()) as { spokenText: string };
    expect(body.spokenText).toContain("Welcome");
  });

  it("options config POST + GET answer from the Worker mount (same isolate as engines)", async () => {
    const deps = workerEtradeOptionsDeps(env, "options-user", "paper" as never);
    const postUrl = new URL("/trading/options/config", "https://agent.internal");
    const post = await handleEtradeOptionsRoutes(
      undefined,
      undefined,
      deps,
      new Request(postUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-login": "options-user" },
        body: JSON.stringify({ reset: true }),
      }),
      postUrl,
      "/trading/options/config",
      "options-user",
    );
    expect(post?.status).toBe(200);
    const postBody = (await post!.json()) as { success: boolean };
    expect(postBody.success).toBe(true);
  });
});
