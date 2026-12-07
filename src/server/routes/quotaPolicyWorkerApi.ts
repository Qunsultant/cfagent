/**
 * Issue #7322 — User request quota settings route in the Worker.
 *
 * GET/POST /api/trading/settings/quota-policy executes statelessly
 * in the Worker + D1, mirroring the Pipeline Policy settings route
 * (#6914). The quota values are per-user settings in the D1
 * settings store (agent_mcp_settings through D1McpStore, scoped to
 * the authenticated user); the resolver (settings > env > recorded
 * default) reads them at every gate call.
 *
 * Reuse: validation/defaults from src/supra/supraflo/config/quotaPolicy.ts
 * (validateUserRequestQuotaSetting, QUOTA_POLICY_SETTING_KEYS,
 * QUOTA_POLICY_DEFAULTS); persistence via the D1 settings store
 * Worker routes already use. Writes are validated by name —
 * refused, never clamped — and a batch with one bad entry writes
 * nothing.
 */
import type { Env } from "../../types";
import { createD1McpStore } from "../../data/d1McpStore";
import {
  QUOTA_POLICY_DEFAULTS,
  QUOTA_POLICY_SETTING_KEYS,
  validateUserRequestQuotaSetting,
} from "../../supra/supraflo/config/quotaPolicy";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";

export const QUOTA_POLICY_PATH = "/api/trading/settings/quota-policy";

/**
 * Explicit routes only (#6924): no catch-all or wildcard dispatch.
 * This module answers exactly these method+path pairs; anything
 * else returns null and fails closed by name in the core router.
 */
export const QUOTA_POLICY_ROUTES = [
  { method: "GET", path: QUOTA_POLICY_PATH },
  { method: "POST", path: QUOTA_POLICY_PATH },
] as const;

export function isQuotaPolicyWorkerApiPath(path: string): boolean {
  return path === QUOTA_POLICY_PATH;
}

function matchQuotaPolicyRoute(
  method: string,
  path: string,
): (typeof QUOTA_POLICY_ROUTES)[number] | null {
  return (
    QUOTA_POLICY_ROUTES.find(
      (route) => route.method === method && route.path === path,
    ) ?? null
  );
}

export async function handleQuotaPolicyWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  const route = matchQuotaPolicyRoute(request.method, path);
  if (!route) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;
  const { userLogin } = auth;

  if (!env.AGENT_DB) {
    return Response.json(
      { error: "Quota settings unavailable: AGENT_DB is not bound." },
      { status: 503 },
    );
  }
  const store = createD1McpStore(env.AGENT_DB);

  const readSettings = async (): Promise<Record<string, string>> => {
    const all = await store.listSettings(userLogin);
    const out: Record<string, string> = {};
    for (const key of QUOTA_POLICY_SETTING_KEYS) {
      if (all[key] !== undefined) out[key] = all[key];
    }
    return out;
  };

  if (route.method === "GET") {
    return Response.json({
      settings: await readSettings(),
      defaults: { ...QUOTA_POLICY_DEFAULTS },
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
      const error = validateUserRequestQuotaSetting(key, String(value));
      if (error) return Response.json({ error }, { status: 400 });
    }
    for (const [key, value] of entries) {
      await store.setSetting(userLogin, key, String(value).trim(), {
        updatedBy: userLogin,
      });
    }
    createWorkerAuditFn(env, userLogin, executionWaiter)(
      "quota_policy.changed",
      "worker",
      { settings: body.settings as Record<string, unknown> },
    );
    return Response.json({
      settings: await readSettings(),
      defaults: { ...QUOTA_POLICY_DEFAULTS },
    });
  }

  // Unreachable: matchQuotaPolicyRoute admits only GET/POST.
  return null;
}
