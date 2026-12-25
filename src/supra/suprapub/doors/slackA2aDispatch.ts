/**
 * Issue #2223 (final slice) — SlackAgent A2A dispatch.
 *
 * Serves the slack card's operations for real, following the
 * TradingAgent template and the payments dispatch shape: extract
 * the operation from the body, dispatch (never throws), wrap the
 * result in an outcome with a mandatory human-readable text part.
 *
 * Scope (SURVEY §1.8): only the class's two domain helpers are
 * served — sendPreTradeApprovalTicket (the strict HITL approval
 * gate) and dispatchTransactionSnap. The class's onRequest Slack
 * ingress (slash commands / interactions / events) is HTTP-form
 * shaped, carries its own signature gate and principal resolution,
 * and is NOT honestly exposable as A2A operations — it stays
 * behind the worker routes, and naming it here returns
 * unknown_operation by design. This A2A door is also the class's
 * first production instantiation as a Durable Object (the binding
 * exists since #2215; ingress runs through server forwarders onto
 * orchestrator instances, untouched by this slice).
 *
 * Delivery-target discipline (as with the browser door): neither
 * helper's webhookUrl option is ever taken from A2A args — the
 * class's own dispatchTransactionSnap falls back to env
 * SLACK_WEBHOOK_URL, and the approval service resolves its target
 * from env configuration likewise. A result whose success flag is
 * false surfaces as a dispatch failure with the result attached.
 *
 * The executor has no module-local default: the methods are
 * SlackAgent-bound, so the class injects its bound methods and the
 * dispatch fails honestly when no executor is configured.
 */
import { AGENT_ERROR_CATALOG, AgentErrorCode } from "../../../aspects/errorCodes";
import type {
  AgentName,
  AuditEvent,
  BrowserAgentSnapResult,
  Env,
  PreTradeApprovalDraft,
  TransactionSnapData,
} from "../../../types";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { DatabaseORM } from "../../../orm";
import { AGENT_DIDS } from "../../../agents/did";
import { gateSlackRequest, verifySlackSignature } from "@supra/sec/throttle/webhookSecurity";
import type { TradingIntegrationsRouteDeps } from "../../../server/routes/handlers/tradingIntegrations";
import { auditEventPort } from "@supra/aud";
import { BrowserService } from "../../../services/browserAgent";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import { slackSigningSecret, slackWebhookUrl } from "../../../config/envBindings";

/**
 * The operations this dispatch serves. This constant is the
 * anti-drift source of truth: the slack card's operations must
 * equal it (pinned in tests/a2a_remaining_handlers_p2223.test.ts).
 */
export const SLACK_A2A_OPERATIONS = [
  "slack.send_pre_trade_approval",
  "slack.dispatch_transaction_snap",
] as const;

export type SlackA2AOperation = (typeof SLACK_A2A_OPERATIONS)[number];

type SlackA2AErrorToken =
  | "missing_operation"
  | "unknown_operation"
  | "invalid_input"
  | "internal_error";

/**
 * Map the local error tokens onto AGENT_ERROR_CATALOG keys (the
 * slice-1 pattern): request-shape failures are
 * ERR_UNKNOWN_AGENT_ERROR; executor failures are
 * ERR_TOOL_EXECUTION_FAILED. No catalog keys are invented here.
 */
const SLACK_A2A_CATALOG_CODES: Record<SlackA2AErrorToken, AgentErrorCode> = {
  missing_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  unknown_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  invalid_input: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  internal_error: AgentErrorCode.TOOL_EXECUTION_FAILED,
};

/** Resolve a local error token to its AGENT_ERROR_CATALOG token. */
function slackErrorCatalogCode(token: SlackA2AErrorToken): AgentErrorCode {
  const code = SLACK_A2A_CATALOG_CODES[token] ?? AgentErrorCode.UNKNOWN_AGENT_ERROR;
  // Defensive: the catalog is the authority; never emit a token it
  // does not define.
  return AGENT_ERROR_CATALOG[code] ? code : AgentErrorCode.UNKNOWN_AGENT_ERROR;
}

export interface SlackA2ADataResult {
  ok: boolean;
  operation?: string;
  /** Stable local error token when ok is false. */
  code?: SlackA2AErrorToken;
  /** Stable AGENT_ERROR_CATALOG token when ok is false. */
  errorToken?: AgentErrorCode;
  correlationId: string;
  result?: unknown;
  error?: string;
}

/** The SlackAgent method surface the dispatch delegates to. */
export interface SlackA2AExecutor {
  sendPreTradeApprovalTicket(
    draft: PreTradeApprovalDraft,
    options: { channel?: string; threadTs?: string },
  ): Promise<{ success: boolean; payload: unknown; orderId: string }>;
  dispatchTransactionSnap(
    tx: TransactionSnapData,
    options: { channel?: string; caption?: string; webhookUrl?: string },
  ): Promise<BrowserAgentSnapResult>;
}

export interface SlackA2ADeps {
  /**
   * The bound SlackAgent methods, injected by the class. No
   * module-local default exists; without one the dispatch fails
   * honestly instead of fabricating a result.
   */
  executor?: SlackA2AExecutor;
}

/**
 * Extract { operation, args } from an A2A request body: either the
 * JSON-RPC message/send envelope (a data part carrying
 * { operation, ...args }) or a bare { operation, ...args } object.
 * Same envelope logic as the other #2223 dispatches (kept local —
 * no coupling to another agent's module graph).
 */
function extractA2AOperation(
  body: unknown,
): { operation: string; args: Record<string, unknown> } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, any>;
  const parts = b.params?.message?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      if (part?.kind === "data" && part.data && typeof part.data === "object") {
        const { operation, ...args } = part.data as Record<string, unknown>;
        if (typeof operation === "string") return { operation, args };
      }
    }
  }
  if (typeof b.operation === "string") {
    const { operation, ...args } = b;
    return { operation: operation as string, args };
  }
  return null;
}

class SlackA2AInputError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const DRAFT_ACTIONS: readonly string[] = ["BUY", "SELL", "BUY_TO_COVER", "SELL_SHORT"];

/**
 * Validate + shape a pre-trade approval draft. The draft travels
 * under "draft" when present, else the args themselves are the
 * draft. Required fields and the action enum follow
 * PreTradeApprovalDraft; the rest pass through unchanged. No
 * webhookUrl is read anywhere in this module — see header.
 */
function draftArg(args: Record<string, unknown>, operation: string): PreTradeApprovalDraft {
  const raw = isRecord(args.draft) ? args.draft : args;
  const draft = raw as Record<string, unknown>;
  if (typeof draft.orderId !== "string" || draft.orderId.trim().length === 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a draft with a non-empty string "orderId".`);
  }
  if (typeof draft.symbol !== "string" || draft.symbol.trim().length === 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a draft with a non-empty string "symbol".`);
  }
  if (typeof draft.action !== "string" || !DRAFT_ACTIONS.includes(draft.action)) {
    throw new SlackA2AInputError(
      `Operation "${operation}" requires a draft "action" of ${DRAFT_ACTIONS.join(", ")}.`,
    );
  }
  if (typeof draft.quantity !== "number" || !Number.isFinite(draft.quantity) || draft.quantity <= 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a draft with a positive numeric "quantity".`);
  }
  return draft as unknown as PreTradeApprovalDraft;
}

/**
 * Validate + shape a transaction snap (the browser door's
 * validator, kept local per the house no-coupling rule — both
 * doors snap the same TransactionSnapData shape).
 */
function snapTransactionArg(
  args: Record<string, unknown>,
  operation: string,
): TransactionSnapData {
  const raw = isRecord(args.transaction) ? args.transaction : args;
  const tx = raw as Record<string, unknown>;
  if (typeof tx.symbol !== "string" || tx.symbol.trim().length === 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a transaction with a non-empty string "symbol".`);
  }
  if (typeof tx.transactionId !== "string" || tx.transactionId.trim().length === 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a transaction with a non-empty string "transactionId".`);
  }
  if (typeof tx.action !== "string" || tx.action.trim().length === 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a transaction with a non-empty string "action".`);
  }
  if (typeof tx.quantity !== "number" || !Number.isFinite(tx.quantity)) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a transaction with a numeric "quantity".`);
  }
  if (typeof tx.status !== "string" || tx.status.trim().length === 0) {
    throw new SlackA2AInputError(`Operation "${operation}" requires a transaction with a non-empty string "status".`);
  }
  return tx as unknown as TransactionSnapData;
}

function optionalStringArg(
  args: Record<string, unknown>,
  key: string,
  operation: string,
): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new SlackA2AInputError(`Operation "${operation}" requires "${key}" to be a string when present.`);
  }
  return value;
}

async function executeOperation(
  operation: SlackA2AOperation,
  args: Record<string, unknown>,
  executor: SlackA2AExecutor,
): Promise<{ result: unknown; failureError?: string }> {
  switch (operation) {
    case "slack.send_pre_trade_approval": {
      const draft = draftArg(args, operation);
      const options: { channel?: string; threadTs?: string } = {};
      const channel = optionalStringArg(args, "channel", operation);
      if (channel !== undefined) options.channel = channel;
      const threadTs = optionalStringArg(args, "threadTs", operation);
      if (threadTs !== undefined) options.threadTs = threadTs;
      const result = await executor.sendPreTradeApprovalTicket(draft, options);
      if (result && result.success === false) {
        return { result, failureError: "The pre-trade approval ticket was not delivered." };
      }
      return { result };
    }
    case "slack.dispatch_transaction_snap": {
      const tx = snapTransactionArg(args, operation);
      const options: { channel?: string; caption?: string } = {};
      const channel = optionalStringArg(args, "channel", operation);
      if (channel !== undefined) options.channel = channel;
      const caption = optionalStringArg(args, "caption", operation);
      if (caption !== undefined) options.caption = caption;
      const result = await executor.dispatchTransactionSnap(tx, options);
      if (result && result.success === false) {
        return { result, failureError: result.error ?? "The transaction snap was not delivered." };
      }
      return { result };
    }
  }
}

/** Dispatch one A2A body through the slack operations. Never throws. */
export async function dispatchSlackA2A(
  env: Env,
  body: unknown,
  deps: SlackA2ADeps,
): Promise<SlackA2ADataResult> {
  void env; // The executor carries the env-bound methods; env is part
  // of the template signature (trading / payments parity).
  const correlationId = crypto.randomUUID();
  const extracted = extractA2AOperation(body);
  if (!extracted) {
    return {
      ok: false,
      code: "missing_operation",
      errorToken: slackErrorCatalogCode("missing_operation"),
      correlationId,
      error: "No A2A operation found in the request body.",
    };
  }
  const { operation, args } = extracted;
  if (!(SLACK_A2A_OPERATIONS as readonly string[]).includes(operation)) {
    return {
      ok: false,
      operation,
      code: "unknown_operation",
      errorToken: slackErrorCatalogCode("unknown_operation"),
      correlationId,
      error: `Unknown operation: "${operation}".`,
    };
  }
  const op = operation as SlackA2AOperation;
  try {
    if (!deps.executor) {
      // The methods live on SlackAgent; without the class's
      // injected executor there is no honest way to serve this.
      throw new BusinessError("Slack executor is not configured for this dispatch context.");
    }
    const { result, failureError } = await executeOperation(op, args, deps.executor);
    if (failureError !== undefined) {
      return {
        ok: false,
        operation,
        code: "internal_error",
        errorToken: slackErrorCatalogCode("internal_error"),
        correlationId,
        result,
        error: failureError,
      };
    }
    return { ok: true, operation, correlationId, result };
  } catch (err) {
    if (err instanceof SlackA2AInputError) {
      return {
        ok: false,
        operation,
        code: "invalid_input",
        errorToken: slackErrorCatalogCode("invalid_input"),
        correlationId,
        error: err.message,
      };
    }
    return {
      ok: false,
      operation,
      code: "internal_error",
      errorToken: slackErrorCatalogCode("internal_error"),
      correlationId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface SlackA2AOutcome {
  text: string;
  data: SlackA2ADataResult;
}

function successText(data: SlackA2ADataResult): string {
  const result = data.result as Record<string, unknown> | null;
  switch (data.operation) {
    case "slack.send_pre_trade_approval":
      return `slack.send_pre_trade_approval completed: the pre-trade approval ticket for order ${String(result?.orderId ?? "")} was dispatched to the configured Slack destination. No trade executes without the human approval this ticket requests.`;
    case "slack.dispatch_transaction_snap":
      return `slack.dispatch_transaction_snap completed: the transaction snap was delivered to the configured Slack destination.`;
    default:
      return `${data.operation ?? "slack operation"} completed.`;
  }
}

/** Wrap a dispatch result in the collected { text, data } outcome. */
export function slackA2AOutcome(data: SlackA2ADataResult): SlackA2AOutcome {
  if (!data.ok) {
    return {
      text: `${data.operation ?? "slack operation"} failed: ${data.error ?? "unknown error"}`,
      data,
    };
  }
  return { text: successText(data), data };
}

/**
 * Issue #8143 — Worker executor: the SlackAgent DO class is retired
 * (wrangler v21 deleted_classes). It defined no chat turn; its two
 * outbound helpers delegate to ETradeSlackTradingService and the
 * browser Worker executor, and its HTTP ingress delegates to the
 * shared channel handler — all env/D1-driven, executed in the
 * Worker. The session identity is the fixed A2A instance name
 * "slack" (the class's DO id is gone; no synthetic per-request
 * identity is invented).
 */
const SLACK_WORKER_SESSION_KEY = "slack";

function slackWorkerOrm(env: Env): DatabaseORM {
  return new DatabaseORM(resolveAgentDbBinding(env));
}

function slackWorkerAudit(
  env: Env,
  type: string,
  agent: AgentName | "judge" | "nlq" | "orchestrator",
  payload: Record<string, unknown>,
): void {
  void (async () => {
    try {
      const port = await auditEventPort(env as unknown as { AGENT_DB?: unknown });
      if (!port) return;
      await port.create({
        id: crypto.randomUUID(),
        sessionId: SLACK_WORKER_SESSION_KEY,
        type,
        agent: agent as AuditEvent["agent"],
        payload,
        createdAt: new Date().toISOString(),
      });
    } catch {
      // Don't fail execution if audit insertion fails (orchestrator parity).
    }
  })();
}

/**
 * Structural scheduling port (#8523: NLQ deprecated — SupraPub
 * imports no NLQ type; Copilot+MCP replaces NLQ, scheduling is
 * SupraTik's service surface).
 */
interface SlackSchedulingPort {
  schedule(when: Date | string | number, callback: string, payload?: unknown, options?: { idempotent?: boolean }): Promise<never>;
  scheduleEvery(intervalSeconds: number, callback: string, payload?: unknown): Promise<never>;
  cancelSchedule(id: string): Promise<boolean>;
  listSchedules(): Promise<never[]>;
}
type SlackScheduleStub = SlackSchedulingPort;

/**
 * Slack scheduling arms through SupraTik on the Worker runtime
 * (#8473) — D1 alarms, no ScheduledAgent DO hop. Lazy: a
 * missing AGENT_DB binding fails closed at first schedule use,
 * never at ingress construction.
 */
function slackSchedulingPort(env: Env): SlackSchedulingPort {
  // Dynamic import: static workerHost import cycles through
  // SupraTik doors/nlq -> SupraPub adapters -> this dispatch.
  const schedulePromise = import("../../supratik/adapters/workerHost").then(
    ({ createWorkerScheduledRuntime }) =>
      createWorkerScheduledRuntime(env) as unknown as SlackScheduleStub,
  );
  const schedule: SlackScheduleStub = {
    schedule: async (...args: Parameters<SlackScheduleStub["schedule"]>) =>
      (await schedulePromise).schedule(...args),
    scheduleEvery: async (
      ...args: Parameters<SlackScheduleStub["scheduleEvery"]>
    ) => (await schedulePromise).scheduleEvery(...args),
    cancelSchedule: async (id: string) =>
      (await schedulePromise).cancelSchedule(id),
    listSchedules: async () => (await schedulePromise).listSchedules(),
  };
  const port: SlackSchedulingPort = {
    schedule: (when, callback, payload, options) =>
      schedule.schedule(when, callback, payload, options) as ReturnType<SlackSchedulingPort["schedule"]>,
    scheduleEvery: (intervalSeconds, callback, payload) =>
      schedule.scheduleEvery(intervalSeconds, callback, payload) as ReturnType<SlackSchedulingPort["scheduleEvery"]>,
    cancelSchedule: (id) => schedule.cancelSchedule(id),
    listSchedules: () =>
      schedule.listSchedules() as ReturnType<SlackSchedulingPort["listSchedules"]>,
  };
  return port;
}

/**
 * Worker-served Slack trading ingress: the shared channel handler
 * (handleTradingIntegrationsRoutes) over D1 orm/audit, with the
 * caller's session identity preserved (`slack_<teamId>` for the
 * public webhook, the verified login for the test simulator).
 * This is the one Slack ingress path — production /slack/* and
 * /api/trading/slack/test call it directly; no OrchestratorAgent
 * DO dispatch remains on either route.
 */
export async function handleSlackTradingIngress(
  env: Env,
  targetPath: "/trading/slack/command" | "/trading/slack/event" | "/trading/slack/interaction",
  body: string,
  contentType: string,
  sessionKey: string,
  extraHeaders?: Record<string, string>,
): Promise<Response> {
  const delegated = new Request(`https://agent.internal${targetPath}`, {
    method: "POST",
    headers: { "Content-Type": contentType, ...extraHeaders },
    body,
  });
  const routeContext: TradingIntegrationsRouteDeps = {
    env,
    getOrm: () => slackWorkerOrm(env),
    audit: (type, agent, payload) => slackWorkerAudit(env, type, agent, payload),
    nlqSchedulingPort: () => slackSchedulingPort(env),
  };
  const { handleTradingIntegrationsRoutes } = await import(
    "../../../server/routes/handlers/tradingIntegrations"
  );
  const handled = await handleTradingIntegrationsRoutes(
    undefined, undefined, routeContext, delegated,
    new URL(delegated.url), targetPath, sessionKey,
  );
  return handled ?? Response.json({ error: `Not Found: ${targetPath}` }, { status: 404 });
}

export function createSlackWorkerExecutor(env: Env): SlackA2AExecutor {
  return {
    async sendPreTradeApprovalTicket(draft, options) {
      // Lazy: the trading barrel is heavy and meshDoors imports this
      // module; a static import closes an import cycle (#8143).
      const { ETradeSlackTradingService } = await import("../../../trading");
      const service = new ETradeSlackTradingService(env, slackWorkerOrm(env), SLACK_WORKER_SESSION_KEY);
      return service.sendPreTradeApprovalTicket(draft, options);
    },
    async dispatchTransactionSnap(tx, options) {
      const service = new BrowserService(env);
      return service.sendTransactionSnapToSlack(tx, {
        webhookUrl: options.webhookUrl || slackWebhookUrl(env),
        channel: options.channel,
        caption: options.caption,
      });
    },
  };
}

/** Issue #8143 — A2A door served in the Worker (no DO stub). */
export async function handleSlackA2A(env: Env, body: unknown): Promise<SlackA2AOutcome> {
  const data = await dispatchSlackA2A(env, body, { executor: createSlackWorkerExecutor(env) });
  return slackA2AOutcome(data);
}

/** Issue #8143 — HTTP surface unchanged from SlackAgent.onRequest, Worker-served. */
export async function handleSlackHttpRequest(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-slack-signature, x-slack-request-timestamp",
      },
    });
  }
  if (path.endsWith("/health") || path === "/") {
    return Response.json({
      agent: "SlackAgent",
      status: "active",
      did: AGENT_DIDS.TRADING || "did:agent:openaimp:trading",
      capabilities: ["events_api", "slash_commands", "interactive_buttons", "browser_agent_snaps"],
      timestamp: new Date().toISOString(),
    });
  }
  const isSlackIngress =
    path.endsWith("/commands") || path.endsWith("/slash") ||
    path.endsWith("/interactions") ||
    path.endsWith("/events") || path.endsWith("/slack");
  let gateRawBody: string | null = null;
  if (request.method === "POST" && isSlackIngress) {
    const gate = await gateSlackRequest(request.clone(), slackSigningSecret(env));
    if (!gate.ok) return gate.response;
    gateRawBody = gate.rawBody;
  } else if (request.method === "POST" && slackSigningSecret(env)) {
    const ts = request.headers.get("x-slack-request-timestamp");
    const sig = request.headers.get("x-slack-signature");
    if (ts && sig) {
      const rawBody = await request.clone().text();
      const isValid = await verifySlackSignature(slackSigningSecret(env) as string, ts, rawBody, sig);
      if (!isValid) {
        return new Response("Invalid Slack signature", { status: 401 });
      }
    }
  }
  if (request.method === "POST" && isSlackIngress) {
    const rawBody = gateRawBody;
    if (rawBody === null) {
      return Response.json({ error: "Slack ingress gate did not verify a body" }, { status: 500 });
    }
    let targetPath: string;
    let contentType: string;
    let body: string;
    if (path.endsWith("/commands") || path.endsWith("/slash")) {
      targetPath = "/trading/slack/command";
      contentType = "application/x-www-form-urlencoded";
      body = rawBody;
    } else if (path.endsWith("/interactions")) {
      const payloadRaw = new URLSearchParams(rawBody).get("payload");
      if (!payloadRaw) return new Response("Missing payload parameter", { status: 400 });
      targetPath = "/trading/slack/interaction";
      contentType = "application/json";
      body = payloadRaw;
    } else {
      targetPath = "/trading/slack/event";
      contentType = "application/json";
      body = rawBody;
    }
    return handleSlackTradingIngress(
      env,
      targetPath as "/trading/slack/command" | "/trading/slack/event" | "/trading/slack/interaction",
      body, contentType, SLACK_WORKER_SESSION_KEY,
    );
  }
  if (path.endsWith("/transaction-snap") && request.method === "POST") {
    try {
      const body = (await request.json().catch(() => ({}))) as any;
      const tx: TransactionSnapData = body.transaction || body;
      if (!tx || !tx.symbol) {
        return Response.json({ error: "Transaction data with symbol is required." }, { status: 400 });
      }
      const result = await createSlackWorkerExecutor(env).dispatchTransactionSnap(tx, {
        webhookUrl: body.webhookUrl,
        channel: body.channel,
        caption: body.caption,
      });
      return Response.json(result);
    } catch (err: any) {
      return Response.json({ success: false, error: err.message }, { status: 500 });
    }
  }
  return Response.json({ error: `Not Found: ${path}` }, { status: 404 });
}
