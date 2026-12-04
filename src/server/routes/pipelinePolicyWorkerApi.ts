/**
 * Issue #6914 — Pipeline Policy settings route in the Worker.
 *
 * GET/POST /api/trading/settings/pipeline-policy executes
 * statelessly in the Worker + D1. The #4782 S3 handler lived in
 * the Orchestrator DO, but zero-API-in-DO routing (#6858) 404s
 * unmatched /api/* in the Worker, so the panel could not load.
 *
 * Reuse: validation/defaults from src/supra/supraflo/config/pipelinePolicy.ts
 * (validatePipelinePolicySetting, PIPELINE_POLICY_SETTING_KEYS,
 * PIPELINE_POLICY_DEFAULTS); persistence via the D1 settings store
 * Worker routes already use (agent_mcp_settings through
 * D1McpStore, scoped to the authenticated user). Writes are
 * validated by name — refused, never clamped — and a batch with
 * one bad entry writes nothing.
 */
import type { Env } from "../../types";
import { createD1McpStore } from "../../data/d1McpStore";
import {
  PIPELINE_POLICY_DEFAULTS,
  PIPELINE_POLICY_SETTING_KEYS,
  validatePipelinePolicySetting,
} from "../../supra/supraflo/config/pipelinePolicy";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";

export const PIPELINE_POLICY_PATH = "/api/trading/settings/pipeline-policy";

/**
 * Explicit routes only (#6924): no catch-all or wildcard dispatch.
 * This module answers exactly these method+path pairs; anything
 * else returns null and fails closed by name in the core router.
 */
export const PIPELINE_POLICY_ROUTES = [
  { method: "GET", path: PIPELINE_POLICY_PATH },
  { method: "POST", path: PIPELINE_POLICY_PATH },
] as const;

export function isPipelinePolicyWorkerApiPath(path: string): boolean {
  return path === PIPELINE_POLICY_PATH;
}

function matchPipelinePolicyRoute(
  method: string,
  path: string,
): (typeof PIPELINE_POLICY_ROUTES)[number] | null {
  return (
    PIPELINE_POLICY_ROUTES.find(
      (route) => route.method === method && route.path === path,
    ) ?? null
  );
}

export async function handlePipelinePolicyWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  const route = matchPipelinePolicyRoute(request.method, path);
  if (!route) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;
  const { userLogin } = auth;

  if (!env.AGENT_DB) {
    return Response.json(
      { error: "Pipeline settings unavailable: AGENT_DB is not bound." },
      { status: 503 },
    );
  }
  const store = createD1McpStore(env.AGENT_DB);

  const readSettings = async (): Promise<Record<string, string>> => {
    const all = await store.listSettings(userLogin);
    const out: Record<string, string> = {};
    for (const key of PIPELINE_POLICY_SETTING_KEYS) {
      if (all[key] !== undefined) out[key] = all[key];
    }
    return out;
  };

  if (route.method === "GET") {
    return Response.json({
      settings: await readSettings(),
      defaults: { ...PIPELINE_POLICY_DEFAULTS },
    });
  }

  if (route.method === "POST") {
    const body = (await request.json().catch(() => null)) as {
      settings?: unknown;
    } | null;
    if (
      !body ||
      typeof body.settings !== "object" ||
      body.settings === null ||
      Array.isArray(body.settings)
    ) {
      return Response.json({ error: "settings (object) is required." }, { status: 400 });
    }
    const entries = Object.entries(body.settings as Record<string, unknown>);
    for (const [key, value] of entries) {
      const error = validatePipelinePolicySetting(key, String(value));
      if (error) return Response.json({ error }, { status: 400 });
    }
    for (const [key, value] of entries) {
      await store.setSetting(userLogin, key, String(value).trim(), {
        updatedBy: userLogin,
      });
    }
    createWorkerAuditFn(env, userLogin, executionWaiter)(
      "pipeline_policy.changed",
      "worker",
      { settings: body.settings as Record<string, unknown> },
    );
    return Response.json({
      settings: await readSettings(),
      defaults: { ...PIPELINE_POLICY_DEFAULTS },
    });
  }

  // Unreachable: matchPipelinePolicyRoute admits only GET/POST.
  return null;
}
