/**
 * Moved flat -> mirrored generated suite (#9100, check (r)); titles/assertions preserved, manual census -1.
 * Issue #2223 (slice 1) — A2A foundation: A2A-owned resolution map +
 * dispatcher behavior.
 *
 * The pre-#2223 dispatcher resolved names through the planner's
 * OPERATION_CATALOG (src/orchestrate.ts): "orchestrator" had no entry
 * (404), tasks/memory/nlq pointed at bindings that do not exist
 * (500), and every name resolved to idFromName(<url-name>) — which
 * for the orchestrator fragments mas_* state across one virgin
 * instance per surface name, and for ScheduledAgent lands on a
 * virgin instance seeded with DEFAULT_SCHEDULES (SURVEY §1.4, §6.2).
 *
 * The fix pinned here: src/a2a/resolution.ts owns name → { binding,
 * instanceName? }; OPERATION_CATALOG is untouched (planner behavior
 * cannot move); the dispatcher resolves through the map; the path
 * regex accepts hyphens so a name like "report-asset" reaches
 * resolution instead of dying at the route.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  A2A_RESOLUTIONS,
  resolveA2AAgent,
  resolveA2AInstanceName,
} from "../../../../src/a2a/resolution";
import { handleA2A } from "../../../../src/a2a/index";
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function stripJsonc(src: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += c;
  }
  return out;
}

const wrangler = JSON.parse(
  stripJsonc(readFileSync(resolve(root, "wrangler.jsonc"), "utf8")),
) as {
  durable_objects: { bindings: Array<{ name: string; class_name: string }> };
};
const WRANGLER_BINDINGS = new Set(wrangler.durable_objects.bindings.map((b) => b.name));

const ORCHESTRATOR_FAMILY = ["orchestrator", "search", "tasks", "memory", "nlq"];

describe("A2A resolution map (#2223 slice 1)", () => {
  it("contains exactly the programme's final name set", () => {
    // Slice 1's set, extended by the payments/AiSearchAgent slices
    // and completed by the final slice (screener, research,
    // report-asset, browser, slack). Updated in the final slice per
    // the §7 pin rule — this is the full #2223 set. Extended once
    // since, per the same rule: sandbox (#2421, Agent Mesh S15 —
    // the #2253 recorded follow-up).
    expect(Object.keys(A2A_RESOLUTIONS).sort()).toEqual(
      ["aisearch", "browser", "memory", "nlq", "orchestrator", "payments", "report-asset", "research", "sandbox", "scheduled", "screener", "search", "slack", "tasks", "trading"].sort(),
    );
  });

  it("every entry's binding exists in wrangler.jsonc (thin-shell entries have none, #5828)", () => {
    for (const [name, resolution] of Object.entries(A2A_RESOLUTIONS)) {
      if (!resolution.binding) {
        expect(resolution.workerHandler, name).toBeDefined();
        continue;
      }
      expect(WRANGLER_BINDINGS.has(resolution.binding), `${name} → ${resolution.binding}`).toBe(true);
    }
  });

  it("orchestrator-family names are Worker surfaces (#8481): workerHandler, no binding, no instance", () => {
    // SURVEY §6.4: five names on five instances would fragment
    // mas_memory / mas_transactions / mas_reports. Since #8481 the
    // five surfaces dispatch in the Worker executor, which keeps
    // the shared orchestrator address as its session identity —
    // state stays unified and no DO instance is resolved.
    expect(SHARED_ORCHESTRATOR_INSTANCE).toBe("shared_orchestrator");
    for (const name of ORCHESTRATOR_FAMILY) {
      const resolution = resolveA2AAgent(name);
      expect(resolution, name).toBeDefined();
      expect(resolution!.binding, name).toBeUndefined();
      expect(resolution!.workerHandler, name).toBe("orchestrator");
      expect(resolution!.instanceName, name).toBeUndefined();
    }
  });

  it("scheduled is a Worker surface (#8473): workerHandler, no binding, no instance", () => {
    const resolution = resolveA2AAgent("scheduled");
    expect(resolution!.binding).toBeUndefined();
    expect(resolution!.workerHandler).toBe("scheduled");
    expect(resolution!.instanceName).toBeUndefined();
  });

  it("trading is a Worker surface (#8470): workerHandler, no binding, no instance", () => {
    const resolution = resolveA2AAgent("trading");
    expect(resolution!.binding).toBeUndefined();
    expect(resolution!.workerHandler).toBe("trading");
    expect(resolution!.instanceName).toBeUndefined();
  });

  it("payments is a Worker surface (#8143): workerHandler, no binding, no instance", () => {
    const resolution = resolveA2AAgent("payments");
    expect(resolution!.binding).toBeUndefined();
    expect(resolution!.workerHandler).toBe("payments");
    expect(resolution!.instanceName).toBeUndefined();
  });

  it("unknown names do not resolve — including qa (no on-demand executor, SURVEY §6.5)", () => {
    expect(resolveA2AAgent("nope")).toBeUndefined();
    expect(resolveA2AAgent("qa")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Entrypoint behavior through the real edge dispatcher (src/a2a/index),
// with fake DO namespaces that record how they were resolved. Same
// idiom as the trading edge test in tests/trading_agent.test.ts.
// ---------------------------------------------------------------------------

function makeA2aEnv() {
  const idFromNameCalls: Array<{ binding: string; name: string }> = [];
  const stubCalls: Array<{ binding: string; body: unknown; origin: string }> = [];
  const namespace =
    (binding: string, withHandler = true) =>
    () => ({
      idFromName: (name: string) => {
        idFromNameCalls.push({ binding, name });
        return { name };
      },
      get: (_id: { name: string }) =>
        withHandler
          ? {
              handleA2A: async (body: unknown, origin: string) => {
                stubCalls.push({ binding, body, origin });
                return { text: "ok", data: { ok: true } };
              },
            }
          : {},
    });
  const ns: Record<string, () => unknown> = {
    SCHEDULED_AGENT: namespace("SCHEDULED_AGENT"),
    TRADING_AGENT: namespace("TRADING_AGENT"),
    REPORT_ASSET_AGENT: namespace("REPORT_ASSET_AGENT"),
    // PaymentsAgent implements no handleA2A in this slice — parity
    // with production: the dispatcher's stub check must 500.
    PAYMENTS_AGENT: namespace("PAYMENTS_AGENT", false),
  };
  const env: Record<string, unknown> = { A2A_API_TOKEN: "test-token" };
  for (const [binding, make] of Object.entries(ns)) env[binding] = make();
  return { env, idFromNameCalls, stubCalls };
}

const postA2a = (path: string, token?: string) =>
  new Request(`https://agent.example${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "req-1",
      method: "message/send",
      params: { message: { parts: [{ kind: "data", data: { operation: "search.query", query: "x" } }] } },
    }),
  });

describe("A2A dispatcher resolves through the map (#2223 slice 1)", () => {
  it("orchestrator dispatches in the Worker (#8481): no DO instance resolved", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    env.SERVICE_USER_LOGIN = "svc-user";
    const res = await handleA2A(postA2a("/a2a/orchestrator", "test-token"), env);
    expect(res.status).toBe(200);
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });

  it("search and memory dispatch in the Worker too (#8481): no DO instance resolved", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    env.SERVICE_USER_LOGIN = "svc-user";
    expect((await handleA2A(postA2a("/a2a/search", "test-token"), env)).status).toBe(200);
    expect((await handleA2A(postA2a("/a2a/memory", "test-token"), env)).status).toBe(200);
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });

  it("orchestrator family fails closed without a service login (#8481)", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    // Malformed service login resolves to no identity (fail closed).
    env.SERVICE_USER_LOGIN = "not a login!";
    for (const name of ORCHESTRATOR_FAMILY) {
      const res = await handleA2A(postA2a(`/a2a/${name}`, "test-token"), env);
      expect(res.status, name).toBe(500);
      expect(await res.text(), name).toContain("Agent is not configured");
    }
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });

  it("scheduled dispatches in the Worker (#8473): no DO instance resolved", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    const res = await handleA2A(postA2a("/a2a/scheduled", "test-token"), env);
    expect(res.status).toBe(200);
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });

  it("trading dispatches in the Worker (#8470): no DO instance resolved", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    const res = await handleA2A(postA2a("/a2a/trading", "test-token"), env);
    expect(res.status).toBe(200);
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });

  it("payments dispatches in the Worker (#8143): no DO instance resolved, unknown op refused by name", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    const res = await handleA2A(postA2a("/a2a/payments", "test-token"), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("unknown_operation");
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });

  it("unknown name with a valid token 404s at resolution; with a wrong token it 401s first", async () => {
    const { env, stubCalls } = makeA2aEnv();
    const res = await handleA2A(postA2a("/a2a/nope", "test-token"), env);
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Unknown agent: nope");
    expect((await handleA2A(postA2a("/a2a/nope", "wr0ng"), env)).status).toBe(401);
    expect(stubCalls).toHaveLength(0);
  });

  it("hyphenated names reach resolution instead of dying at the route", async () => {
    const { env, idFromNameCalls, stubCalls } = makeA2aEnv();
    const res = await handleA2A(postA2a("/a2a/report-asset", "test-token"), env);
    // Slice 1 proved the hyphenated name reaches resolution instead
    // of dying at the route. Since #7214 the edge dispatches
    // report-asset in-process to the SupraDoc seam: the unknown
    // search.query operation is refused by the live dispatch and no
    // REPORT_ASSET_AGENT instance is ever resolved.
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("unknown_operation");
    expect(idFromNameCalls).toEqual([]);
    expect(stubCalls).toHaveLength(0);
  });
});
