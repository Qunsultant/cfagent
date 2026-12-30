/**
 * Issue #1737 — route-side helpers for starting screener
 * workflows from the synchronous screen routes (Controller
 * pattern: the route builds the command, this module starts
 * it). Route-side only — never imported by the port, the
 * flows, or the adapters.
 *
 * Fallback rule: async start is best-effort. Any failure
 * (unbound workflow, unbound projection store, invalid
 * command, start error) returns null and the caller falls
 * back to the synchronous path — an opt-in async flag must
 * never 500 a screen the sync path can serve. Failures are
 * console.warned so operators see a degraded async path in
 * logs (a repeated-fallback alert is a follow-up).
 */
import type { Env } from "../types";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import {
  resolveScreenerNdGateForHost,
  screenerNdConfigErrorEvent,
} from "../config/screenerModes";
import { createWorkflowPorts } from "../supra/supraflo/adapters/createWorkflowPorts";
import {
  WorkflowError,
  type WorkflowHandle,
  type WorkflowJobCommand,
} from "../supra/supraflo/ports/workflowPorts";
import { createStructuredLogger } from "../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../supra/supraobs/ports/createObservabilityPorts";
/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "workflows/screenerWorkflowRoutes",
});

/** POST body `async: true` (the flag is stripped before schema validation by callers). */
export function asyncRequestedFromBody(body: unknown): boolean {
  return (
    !!body &&
    typeof body === "object" &&
    (body as { async?: unknown }).async === true
  );
}

/** GET query `async=1`. */
export function asyncRequestedFromQuery(url: URL): boolean {
  return url.searchParams.get("async") === "1";
}

/**
 * Manual job id, mirroring the task-ledger key scheme
 * (screener:manual:<universe>:<timestamp>). Fresh per
 * start: a failed job is retried by starting a NEW command
 * with a NEW jobId, never by reusing one.
 */
export function manualWorkflowJobId(universe: string): string {
  return `screener:manual:${universe}:${new Date().toISOString()}`;
}

/** Tenant for projection rows: server-resolved, never caller input. */
export function workflowTenantId(env: Partial<Env> | null | undefined): string {
  return resolveIaaaTenant(env);
}

/**
 * Issue #2530 — the API seams' shared mode selection: raw
 * `screenMode` / `screenIntent` request fields (POST body or
 * GET query, already stripped from the filter payload by the
 * route, like `async`) → the fields a workflow command
 * carries, or a refusal the route answers 400 with. ND is
 * admissible only with the SCREENER_ND_MODE gate open and a
 * non-blank intent; an intent without ND mode refuses (it
 * would be silently ignored); an unknown mode refuses.
 * Routes additionally require the async path for ND — a
 * synchronous ND request is a 400, never a silent
 * synchronous deterministic screen.
 */
export type ScreenModeSelection =
  | { ok: true; screenMode?: "non-deterministic"; screenIntent?: string }
  | { ok: false; error: string };

/** The raw dual-mode fields of a screen request: POST body or GET query. */
export function screenModeFieldsFromRequest(
  method: string,
  body: { screenMode?: unknown; screenIntent?: unknown },
  query: URLSearchParams,
): { screenMode?: unknown; screenIntent?: unknown } {
  return method === "POST"
    ? { screenMode: body.screenMode, screenIntent: body.screenIntent }
    : {
        screenMode: query.get("screenMode") ?? undefined,
        screenIntent: query.get("screenIntent") ?? undefined,
      };
}

export async function screenModeSelectionFromFields(
  env: unknown,
  fields: { screenMode?: unknown; screenIntent?: unknown },
  opts?: {
    asyncRequested?: boolean;
    /**
     * Issue #3922: the hosting instance's per-login settings
     * reader, when the route can supply one — the ND gate then
     * resolves through the one resolver's stored layer too.
     * Absent → the env-only resolution, exactly as before.
     */
    readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  },
): Promise<ScreenModeSelection> {
  const { screenMode, screenIntent } = fields;
  if (screenMode === undefined || screenMode === "deterministic") {
    if (screenIntent !== undefined) {
      return {
        ok: false,
        error:
          "screenIntent is only valid with screenMode \"non-deterministic\" — an intent on a deterministic screen would be silently ignored.",
      };
    }
    return { ok: true };
  }
  if (screenMode !== "non-deterministic") {
    return {
      ok: false,
      error: `screenMode must be "deterministic" or "non-deterministic" when present, got "${String(screenMode)}".`,
    };
  }
  const gate = await resolveScreenerNdGateForHost({ env, readSettingRaw: opts?.readSettingRaw });
  if (gate.invalid) {
    structuredLog.warn("screenerWorkflowRoutes.nd_mode_invalid_value", {
      message: `[screener-workflow] ${screenerNdConfigErrorEvent()}: SCREENER_ND_MODE value ${JSON.stringify(gate.raw)} is not "on"/"off" — failing closed to off.`,
      rawValue: gate.raw,
    });
  }
  if (!gate.enabled) {
    return {
      ok: false,
      error:
        "The non-deterministic screener mode is disabled in this deployment (SCREENER_ND_MODE is off). The request was refused — it is never silently downgraded to a deterministic screen.",
    };
  }
  const intent = typeof screenIntent === "string" ? screenIntent.trim() : "";
  if (!intent) {
    return {
      ok: false,
      error:
        "screenMode \"non-deterministic\" requires a non-blank screenIntent (the free-form intent the run's interpretation step proposes criteria from).",
    };
  }
  if (opts?.asyncRequested === false) {
    return {
      ok: false,
      error:
        "screenMode \"non-deterministic\" requires the async workflow path (set async so the run starts as a workflow). A synchronous non-deterministic screen is never substituted with a synchronous deterministic one.",
    };
  }
  return { ok: true, screenMode: "non-deterministic", screenIntent: intent };
}

/**
 * Issue #2530 — the routes' shared admission step: extract
 * the dual-mode fields from the request, strip them from a
 * POST body (like `async`, they must never leak into the
 * screen filters), and resolve the selection the route
 * refuses 400 on. Both screen routes use this instead of
 * open-coding the select-then-strip sequence.
 */
export async function admitScreenModeSelection(
  env: unknown,
  method: string,
  body: { screenMode?: unknown; screenIntent?: unknown },
  query: URLSearchParams,
  opts?: {
    asyncRequested?: boolean;
    /** Issue #3922: forwarded to screenModeSelectionFromFields. */
    readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  },
): Promise<ScreenModeSelection> {
  const selection = await screenModeSelectionFromFields(
    env,
    screenModeFieldsFromRequest(method, body, query),
    opts,
  );
  if (method === "POST") {
    delete body.screenMode;
    delete body.screenIntent;
  }
  return selection;
}

/**
 * Issue #2530 / #4278 — the ND backstop, extracted so the one
 * engine seam (runStockScreenViaEngine) enforces the identical
 * refusal before any side effect. An ND command while the gate
 * is closed THROWS (never a silent downgrade to a deterministic
 * run the caller did not ask for); a deterministic command is
 * untouched. Wired seams refuse earlier (400); this is the
 * guarantee for every other present or future caller.
 */
export async function assertScreenModeGate(
  env: Env,
  command: WorkflowJobCommand,
  deps?: {
    /** Issue #3922: forwarded to resolveScreenerNdGateForHost. */
    readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  },
): Promise<void> {
  if (command.screenMode !== "non-deterministic") return;
  const gate = await resolveScreenerNdGateForHost({ env, readSettingRaw: deps?.readSettingRaw });
  if (gate.invalid) {
    structuredLog.warn("screenerWorkflowRoutes.nd_mode_invalid_value", {
      message: `[screener-workflow] ${screenerNdConfigErrorEvent()}: SCREENER_ND_MODE value ${JSON.stringify(gate.raw)} is not "on"/"off" — failing closed to off.`,
      rawValue: gate.raw,
    });
  }
  if (!gate.enabled) {
    throw new WorkflowError(
      "invalid_command",
      "Non-deterministic screen command refused: the SCREENER_ND_MODE gate is closed in this environment (issue #2530). Refusing the start outright — never a synchronous deterministic fallback.",
    );
  }
}

/** Start a workflow when the port is available; null → caller falls back to sync. */
export async function tryStartScreenerWorkflow(
  env: Env,
  command: WorkflowJobCommand,
  deps?: {
    /**
     * Issue #3922: the hosting instance's per-login settings
     * reader, when the caller can supply one — the backstop
     * gate then resolves through the stored layer too. Absent
     * → the env-only resolution, exactly as before.
     */
    readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  },
): Promise<WorkflowHandle | null> {
  // Issue #2530 backstop, BEFORE the fallback try/catch — see
  // assertScreenModeGate: an ND command while the gate is
  // closed THROWS instead of returning null (the null path
  // means "fall back to the synchronous screen", which for an
  // ND request would be a silent downgrade to a deterministic
  // run the caller did not ask for).
  await assertScreenModeGate(env, command, { readSettingRaw: deps?.readSettingRaw });
  try {
    const ports = createWorkflowPorts(env);
    if (!ports) return null;
    return await ports.start(command);
  } catch (err) {
    structuredLog.warn("screenerWorkflowRoutes.async_start_failed", {
      message: "[screener-workflow] Async start failed, falling back to sync",
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/** 202 response for an accepted async screen. */
export function workflowAcceptedResponse(handle: WorkflowHandle): Response {
  return Response.json(
    {
      jobId: handle.jobId,
      workflowId: handle.workflowId,
      status: "queued",
      ...(handle.existing ? { existing: true } : {}),
      statusUrl: handle.statusUrl,
    },
    { status: 202 },
  );
}
