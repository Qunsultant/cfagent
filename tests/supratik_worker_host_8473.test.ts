/**
 * #8473 — ScheduledAgent DO exit, Worker SupraTik runtime.
 *
 * Derived census (no hand counts): no production source reads
 * the SCHEDULED_AGENT binding; the Worker runtime exposes the
 * one service composition; Think/SQL host legs fail closed by
 * name; goal dispatch is Worker-executable.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import {
  createWorkerScheduledRuntime,
  SCHEDULED_AGENT_SERVICE_METHODS,
} from "../src/supra/supratik/index";
import { canDispatchScheduleCallbackFromWorker } from "../src/supra/supratik/core/dispatchScheduleCallback";
import type { Env } from "../src/types";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("#8473 Worker SupraTik host", () => {
  it("derived census: zero SCHEDULED_AGENT binding reads in src", () => {
    const root = path.resolve(__dirname, "../src");
    const offenders = walk(root)
      .filter((file) => /\.(ts|tsx)$/.test(file))
      .filter((file) => !file.endsWith("src/types.ts"))
      .filter((file) =>
        /\.SCHEDULED_AGENT\b|env\[.SCHEDULED_AGENT.\]|scheduledAgentBinding/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => path.relative(root, file));
    expect(offenders).toEqual([]);
  });

  it("derived census: binding and class deleted (#8494)", () => {
    const wrangler = readFileSync(
      path.resolve(__dirname, "../wrangler.jsonc"),
      "utf8",
    );
    expect(wrangler).not.toContain('"name": "SCHEDULED_AGENT"');
    expect(wrangler).toContain('"tag": "v24", "deleted_classes": ["ScheduledAgent"]');
    const types = readFileSync(path.resolve(__dirname, "../src/types.ts"), "utf8");
    expect(types).not.toMatch(/SCHEDULED_AGENT: DurableObjectNamespace/);
    for (const archived of [
      "archive/src/agents/scheduled-agent.deprecated.ts",
      "archive/src/supra/supratik/adapters/doHost.deprecated.ts",
      "archive/src/supra/supratik/doors/scheduledAgentDoor.deprecated.ts",
    ]) {
      expect(readFileSync(path.resolve(__dirname, "..", archived), "utf8")).toContain(
        "superseded-by:",
      );
    }
  });

  it("Worker runtime exposes the one service composition", () => {
    const runtime = createWorkerScheduledRuntime({} as Env) as unknown as Record<
      string,
      unknown
    >;
    for (const method of SCHEDULED_AGENT_SERVICE_METHODS) {
      expect(typeof runtime[method], method).toBe("function");
    }
    expect(typeof runtime.triggerGoal).toBe("function");
    expect(typeof runtime.onCron).toBe("function");
    expect(typeof runtime.handleA2A).toBe("function");
  });

  it("Think host legs fail closed by name, never fabricate", async () => {
    const runtime = createWorkerScheduledRuntime({} as Env);
    await expect(runtime.host.runTurn({})).rejects.toMatchObject({
      code: "FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE",
    });
    await expect(runtime.host.lifecycleStart()).rejects.toMatchObject({
      code: "FAILURE_SCHEDULE_WORKER_HOST_UNAVAILABLE",
    });
  });

  it("goal records are Worker-dispatchable with id + operation", () => {
    expect(
      canDispatchScheduleCallbackFromWorker("__goal", {
        operation: "social.publish",
        scheduleId: "daily-social-post",
      }),
    ).toBe(true);
    expect(canDispatchScheduleCallbackFromWorker("__goal", {})).toBe(false);
  });
});
