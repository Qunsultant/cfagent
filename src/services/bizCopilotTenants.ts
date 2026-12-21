/**
 * Issue #4515 (BizCopilot slice 1, umbrella #4514) — tenant
 * administration through the BizCopilot chat tab, modeled on the
 * Stock Copilot pattern but deterministic: the turn's BizCopilot
 * branch parses the user's text for the four tenant activities
 * (create / list / detail+members / settings read+update) and
 * executes them by calling the SAME server paths the Tenants page
 * uses — handlePlatformTenantRoutes in-process, with the same
 * store-operator gate, session-scoped identity, and audit as the
 * page path. No second implementation, no new server capability.
 *
 * The branch runs in OrchestratorAgent.portBeforeTurn (the
 * auto-options-research branch's shape): the deterministic result
 * is injected into the system prompt as retrieved content and the
 * model only narrates it (activeTools: []), exactly as the
 * auto-research job context is narrated.
 *
 * BOUNDED WAIT (#4513): the chat create path never fetches. The
 * executor calls the route handler in-process against the D1
 * ports — a fixed small number of store calls, the same calls the
 * page path makes (list/create/detail/settings), no polling, no
 * retries, no unbounded loop. A failure anywhere surfaces as an
 * explicit BIZCOPILOT_TENANT_ERROR outcome, never a silent spin.
 * The page path's own 30s fetch bound (#4528) stays the page's
 * bound; this path needs none because it never leaves the process.
 *
 * CONSERVATIVE PARSING: only explicit commands parse. A
 * recognizable-but-incomplete command — the command shape with
 * its tenant id missing (#4701) — parses to a deterministic
 * needs-identifier outcome: the turn answers asking for the
 * missing id, with the Tenants page link. No route call is made
 * and no mutation is ever guessed. Anything ambiguous or
 * unrecognized returns null and the turn proceeds as a normal
 * LLM turn. Membership WRITES parse to an explicit refusal (the
 * membership view is read-only here, exactly as on the page; IAAA
 * writes are CISO-lane) — the refusal is deterministic context,
 * never a route call. Incomplete membership-write shapes stay
 * null: the complete shape is already a deterministic refusal,
 * so there is no capability-denial fall-through hole for them —
 * the capability genuinely does not exist in BizCopilot, and
 * asking for an id only to refuse adds a round trip with no
 * value.
 *
 * RSI posture (slice 1): BizCopilot turns already flow through the
 * generic evaluation path (judge.evaluate + VectorMemory in
 * portOnChatResponse) and the turn audit records every executed
 * action (bizcopilot.tenant_action_executed/failed). Behavior
 * changes only through governed adoption (code change + CI), never
 * silently — the governed RSI loop's observation step is the audit
 * trail, and adoption is a PR.
 */

import { handlePlatformTenantRoutes } from "../server/routes/handlers/platformTenants";
import { platformPath, platformPathParams } from "../data/platformUrlCatalog";
import type { CommercialStore } from "../data/commercialPorts";
import type { TenantDirectory } from "../data/tenantDirectoryPorts";
import type { StoreOperators } from "../data/storeOperatorsPorts";

/** The Tenants page every BizCopilot tenant result links, so the user can open and verify what was done. */
export const BIZCOPILOT_TENANTS_PAGE_URL =
  "https://agent.openaimp.com/?tab=platform-admin&view=tenants";

/** The registration id the BizCopilot tab carries (pins against the client registry + copilotChannels). */
export const BIZCOPILOT_REGISTRATION_ID = "biz" as const;

/** Flat partial settings patch: only the fields the user named. The executor merges the rest from the stored settings. */
export interface BizCopilotTenantSettingsPatch {
  adsEnabled?: boolean;
  autoRefreshEnabled?: boolean;
  autoRefreshIntervalS?: number;
  dataProviderId?: string;
  brokerId?: string;
}

/** The command shape a needs-identifier outcome recognized: the action the user asked for, minus its tenant id. */
export type BizCopilotTenantAskCommand =
  | "create"
  | "detail"
  | "members"
  | "settings-read"
  | "settings-update";

export type BizCopilotTenantIntent =
  | { action: "list" }
  | { action: "create"; tenantId: string }
  | { action: "detail"; tenantId: string }
  | { action: "settings-read"; tenantId: string }
  | { action: "settings-update"; tenantId: string; patch: BizCopilotTenantSettingsPatch }
  | { action: "membership-write-refused"; tenantId: string; userId: string }
  | {
      action: "needs-identifier";
      command: BizCopilotTenantAskCommand;
      tenantId: null;
      /** For settings-update asks: the patch the user named, so the ask names the exact change. */
      patch?: BizCopilotTenantSettingsPatch;
    };


function isInterval(value: string): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}


interface BizCopilotTenantExecutorDeps {
  /** Worker env (carries the AGENT_DB binding) — the same env the HTTP dispatch passes. */
  env: { AGENT_DB?: unknown };
  /** The turn's verified login (from the session, never client-supplied) — the operator identity the route gates on. */
  userLogin: string;
  /** Test seams: the route handler composes the adapters from env when these are absent, exactly as the HTTP dispatch does. */
  commercial?: CommercialStore | null;
  directory?: TenantDirectory | null;
  operators?: Pick<StoreOperators, "listOperators"> | null;
}

type TenantRouteResult = { ok: boolean; status: number; body: Record<string, unknown> };

async function callTenantRoute(
  method: string,
  path: string,
  body: Record<string, unknown> | undefined,
  deps: BizCopilotTenantExecutorDeps,
): Promise<TenantRouteResult> {
  const url = new URL(`https://bizcopilot.internal${path}`);
  const request = new Request(url.toString(), {
    method,
    headers: {
      "content-type": "application/json",
      "x-user-login": deps.userLogin,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handlePlatformTenantRoutes(undefined, undefined, {
    env: deps.env,
    commercial: deps.commercial,
    directory: deps.directory,
    operators: deps.operators,
  }, request, url, url.pathname, "bizcopilot-chat");
  if (!response) {
    return { ok: false, status: 500, body: { error: "Tenant administration did not match a route." } };
  }
  const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: response.ok, status: response.status, body: parsed ?? {} };
}

function resultContext(intent: BizCopilotTenantIntent, result: TenantRouteResult): string {
  const payload = {
    action: intent.action,
    tenantId: "tenantId" in intent ? intent.tenantId : null,
    pageUrl: BIZCOPILOT_TENANTS_PAGE_URL,
    ...(result.ok ? { result: result.body } : { status: result.status, error: result.body }),
  };
  return result.ok
    ? `BIZCOPILOT_TENANT_RESULT: ${JSON.stringify(payload)}`
    : `BIZCOPILOT_TENANT_ERROR: ${JSON.stringify(payload)}`;
}

/**
 * The ask message for a needs-identifier intent: the question the
 * turn answers with, naming the recognized command and showing a
 * complete example the parser accepts. No route call is made.
 */
function tenantAskMessage(
  intent: Extract<BizCopilotTenantIntent, { action: "needs-identifier" }>,
): string {
  switch (intent.command) {
    case "create":
      return "Create a tenant with which id? Name the tenant id — for example: Create tenant acme.";
    case "detail":
      return "Show which tenant? Name the tenant id — for example: Show tenant acme.";
    case "members":
      return "Show the members of which tenant? Name the tenant id — for example: Show members of tenant acme.";
    case "settings-read":
      return "Show the settings for which tenant? Name the tenant id — for example: Show settings for tenant acme.";
    case "settings-update":
      return settingsUpdateAskMessage(intent.patch ?? {});
  }
}

/**
 * The settings-update ask: the change the user named, in words,
 * plus a complete example command in the imperative shape the
 * parser accepts. The patch is the parsed patch — nothing is
 * invented, and the example always parses.
 */
function settingsUpdateAskMessage(patch: BizCopilotTenantSettingsPatch): string {
  if (patch.dataProviderId !== undefined && patch.brokerId !== undefined) {
    return `Set the data provider to ${patch.dataProviderId} and the broker to ${patch.brokerId} for which tenant? Name the tenant id — for example: Set data provider to ${patch.dataProviderId} and broker to ${patch.brokerId} for tenant acme.`;
  }
  if (patch.adsEnabled !== undefined) {
    return `Turn ads ${patch.adsEnabled ? "on" : "off"} for which tenant? Name the tenant id — for example: Turn ads ${patch.adsEnabled ? "on" : "off"} for tenant acme.`;
  }
  if (patch.autoRefreshEnabled !== undefined) {
    return `Turn auto-refresh ${patch.autoRefreshEnabled ? "on" : "off"} for which tenant? Name the tenant id — for example: Turn auto-refresh ${patch.autoRefreshEnabled ? "on" : "off"} for tenant acme.`;
  }
  if (patch.autoRefreshIntervalS !== undefined) {
    return `Set the auto-refresh interval to ${patch.autoRefreshIntervalS} seconds for which tenant? Name the tenant id — for example: Set auto-refresh interval to ${patch.autoRefreshIntervalS} seconds for tenant acme.`;
  }
  if (patch.dataProviderId !== undefined) {
    return `Set the data provider to ${patch.dataProviderId} for which tenant? Name the tenant id — for example: Set data provider to ${patch.dataProviderId} for tenant acme.`;
  }
  if (patch.brokerId !== undefined) {
    return `Set the broker to ${patch.brokerId} for which tenant? Name the tenant id — for example: Set broker to ${patch.brokerId} for tenant acme.`;
  }
  return "Which tenant should this settings change apply to? Name the tenant id — for example: Turn ads off for tenant acme.";
}


/**
 * Execute a parsed tenant intent through the Tenants page's own
 * routes, in-process. Returns the deterministic context block the
 * turn injects into the system prompt — success or failure, always
 * with the Tenants page link. Throws only on an unexpected
 * transport failure inside the handler; route-level failures
 * (401/403/404/400) are outcomes, returned as ERROR context.
 */
export async function executeBizCopilotTenantIntent(
  intent: BizCopilotTenantIntent,
  deps: BizCopilotTenantExecutorDeps,
): Promise<string> {
  if (!deps.userLogin) {
    return `BIZCOPILOT_TENANT_ERROR: ${JSON.stringify({
      action: intent.action,
      tenantId: "tenantId" in intent ? intent.tenantId : null,
      pageUrl: BIZCOPILOT_TENANTS_PAGE_URL,
      status: 401,
      error: { error: "Unauthorized: a signed-in session is required." },
    })}`;
  }

  if (intent.action === "membership-write-refused") {
    return `BIZCOPILOT_TENANT_RESULT: ${JSON.stringify({
      action: intent.action,
      tenantId: intent.tenantId,
      userId: intent.userId,
      pageUrl: BIZCOPILOT_TENANTS_PAGE_URL,
      refused: true,
      reason:
        "Membership changes are read-only in BizCopilot, exactly as on the Tenants page: IAAA writes belong to the CISO lane. The membership view itself is available — ask to show the tenant to see its members.",
    })}`;
  }

  if (intent.action === "needs-identifier") {
    return `BIZCOPILOT_TENANT_RESULT: ${JSON.stringify({
      action: intent.action,
      command: intent.command,
      tenantId: null,
      needsIdentifier: true,
      ask: tenantAskMessage(intent),
      pageUrl: BIZCOPILOT_TENANTS_PAGE_URL,
    })}`;
  }

  if (intent.action === "list") {
    return resultContext(intent, await callTenantRoute("GET", platformPath("tenants"), undefined, deps));
  }

  if (intent.action === "create") {
    return resultContext(
      intent,
      await callTenantRoute("POST", platformPath("tenants"), { tenantId: intent.tenantId }, deps),
    );
  }

  if (intent.action === "detail" || intent.action === "settings-read") {
    return resultContext(
      intent,
      await callTenantRoute(
        "GET",
        platformPathParams("tenantDetail", { tenantId: intent.tenantId }),
        undefined,
        deps,
      ),
    );
  }

  // settings-update: ads alone patches directly (no read needed);
  // auto-refresh / provider fields merge over the stored settings
  // read first — a partial command never invents the fields it
  // did not name (no hardcoded defaults: the stored row decides).
  const patch = intent.patch;
  if (
    patch.adsEnabled !== undefined &&
    patch.autoRefreshEnabled === undefined &&
    patch.autoRefreshIntervalS === undefined &&
    patch.dataProviderId === undefined &&
    patch.brokerId === undefined
  ) {
    return resultContext(
      intent,
      await callTenantRoute(
        "PATCH",
        platformPathParams("tenantSettings", { tenantId: intent.tenantId }),
        { adsEnabled: patch.adsEnabled },
        deps,
      ),
    );
  }

  const current = await callTenantRoute(
    "GET",
    platformPathParams("tenantDetail", { tenantId: intent.tenantId }),
    undefined,
    deps,
  );
  if (!current.ok) return resultContext(intent, current);
  const settings = (current.body["tenant"] ?? {}) as Record<string, unknown>;
  const body: Record<string, unknown> = {};
  if (patch.adsEnabled !== undefined) body["adsEnabled"] = patch.adsEnabled;
  if (patch.autoRefreshEnabled !== undefined || patch.autoRefreshIntervalS !== undefined) {
    body["autoRefresh"] = {
      enabled: patch.autoRefreshEnabled ?? settings["autoRefreshEnabled"],
      intervalS: patch.autoRefreshIntervalS ?? settings["autoRefreshIntervalS"],
    };
  }
  if (patch.dataProviderId !== undefined || patch.brokerId !== undefined) {
    body["providers"] = {
      dataProviderId: patch.dataProviderId ?? settings["dataProviderId"],
      brokerId: patch.brokerId ?? settings["brokerId"],
    };
  }
  return resultContext(
    intent,
    await callTenantRoute(
      "PATCH",
      platformPathParams("tenantSettings", { tenantId: intent.tenantId }),
      body,
      deps,
    ),
  );
}
