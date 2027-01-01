/**
 * Screener A2A doors — deterministic dispatch (SupraRes) (#5828; #2223 final slice
 * origin).
 *
 * Serves the screener card's operations as Worker service dispatch:
 * no Durable Object, no logic, data, schema, or state of its own.
 * Envelope extraction and error-token mapping live here; every
 * operation delegates — run_screen / run_goal_screen to the one
 * engine seams, latest / history / list_tasks to the SupraRes doors
 * (screenerDoors.ts, D1 run records and
 * the D1 task ledger). Anything this shell can do is doable without
 * it through those same doors (agent-independence, suprahub-SW-15).
 *
 * Identity discipline: run and read operations are attributed to
 * getServiceUserLogin(env) explicitly — a caller-supplied userLogin
 * in the body is overridden, never trusted — and fail closed
 * (not_configured) when no service identity exists. The request's
 * test seam (yahooDeps) and the scheduled layer's data-mode label
 * (yahooDataMode) are not in the accepted field set: an A2A caller
 * cannot inject a fetcher or stamp a run with a data mode.
 *
 * Gates: the isScreenRunning in-flight probe is retired with the
 * DO (#5828) — no D1 equivalent gates admission. The quota charge
 * stays: run_screen charges through the engine seam's D1
 * chargeScreenQuota gate (SupraPay, deterministic in D1); goal
 * quota charges inside the goal seam. A completed run whose own
 * record says success:false surfaces as a dispatch failure with
 * the record attached; a partial run stays a success (#462).
 */
import type { TradingMode } from "../../../config/modeSwitch";
import { AGENT_ERROR_CATALOG, AgentErrorCode } from "../../../aspects/errorCodes";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import type { Env } from "../../../types";
import type { OptionScreenerFilter, StockScreenerFilter } from "../../../types";
import type { ScreeningProviderAssetClass } from "../../../trading";
import { defaultUniverseId } from "../../../config/defaultUniverse";
import type { ScreenerRunRequest, ScreenerRunResult } from "../ports/screenerPorts";
import {
  aggregateShardResults,
  runStockScreenViaEngine,
  type RunStockScreenViaEngine,
} from "../../supraflo/workflows/runStockScreenViaEngine";
import {
  runGoalScreenViaEngine,
  type RunGoalScreenViaEngine,
} from "../../supraflo/workflows/runGoalScreenViaEngine";
import { workflowTenantId } from "../../supraflo/workflows/screenerWorkflowRoutes";
import type { GoalScreenSubmissionInput } from "../../../services/goalScreenWorkflowSubmission";
import { type StockScreenRunSpec } from "../../supraflo/workflows/stockScreenSpecTypes";
import type { ScreenerTask } from "../../../services/screenerTaskLedger";
import { createScreenerDoors } from "../doors/screenerDoors";
import type { PlatformContext } from "../../supraset/core/platformContext";
import { screenerPlatformContextFor } from "./screenerPlatformContext";
import { pickerEntry } from "../../suprareg/catalogue/index";
import {
  audienceRefusalBody,
  classifyScreenerCaller,
  minimumPersonaForSurface,
  personaMeetsAudience,
  type ScreenerCaller,
} from "./screenerPersona";
import type { PersonaId } from "../../supraset/core/personaSettings";
import type { ScenarioDefinition } from "../../../services/goalScenarioEngine";

/**
 * The operations this dispatch serves. This constant is the
 * anti-drift source of truth: the screener card's operations must
 * equal it (pinned in tests/a2a_remaining_handlers_p2223.test.ts).
 */
export const SCREENER_A2A_OPERATIONS = [
  "screener.run_screen",
  "screener.run_goal_screen",
  "screener.latest",
  "screener.history",
  "screener.list_tasks",
] as const;

export type ScreenerA2AOperation = (typeof SCREENER_A2A_OPERATIONS)[number];

/**
 * How many D1 ledger tasks the goal read-back scans for the run's
 * idempotency key. The value the DO-era dispatch scanned (200),
 * named here so the bound is one visible constant, not a literal
 * buried in the read-back.
 */
export const GOAL_TASK_READBACK_LIMIT = 200;

type ScreenerA2AErrorToken =
  | "forbidden"
  | "missing_operation"
  | "unknown_operation"
  | "invalid_input"
  | "not_configured"
  | "internal_error";

/**
 * Map the local error tokens onto AGENT_ERROR_CATALOG keys (the
 * slice-1 pattern): request-shape and configuration failures are
 * ERR_UNKNOWN_AGENT_ERROR; delegation failures are
 * ERR_TOOL_EXECUTION_FAILED. No catalog keys are invented here.
 */
const SCREENER_A2A_CATALOG_CODES: Record<ScreenerA2AErrorToken, AgentErrorCode> = {
  forbidden: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  missing_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  unknown_operation: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  invalid_input: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  not_configured: AgentErrorCode.UNKNOWN_AGENT_ERROR,
  internal_error: AgentErrorCode.TOOL_EXECUTION_FAILED,
};

/** Resolve a local error token to its AGENT_ERROR_CATALOG token. */
function screenerErrorCatalogCode(token: ScreenerA2AErrorToken): AgentErrorCode {
  const code = SCREENER_A2A_CATALOG_CODES[token] ?? AgentErrorCode.UNKNOWN_AGENT_ERROR;
  // Defensive: the catalog is the authority; never emit a token it
  // does not define.
  return AGENT_ERROR_CATALOG[code] ? code : AgentErrorCode.UNKNOWN_AGENT_ERROR;
}

export interface ScreenerA2ADataResult {
  ok: boolean;
  operation?: string;
  /** Stable local error token when ok is false. */
  code?: ScreenerA2AErrorToken;
  /** Stable AGENT_ERROR_CATALOG token when ok is false. */
  errorToken?: AgentErrorCode;
  correlationId: string;
  /** #7743: the one PlatformContext this dispatch resolved. */
  platformContext?: PlatformContext;
  result?: unknown;
  error?: string;
}

/**
 * The SupraRes doors this shell delegates reads to (#5828): D1 run
 * records (latest/history, service-login filtered) and the D1 task
 * ledger (list_tasks). Implemented by createScreenerDoors(env) in
 * src/supra/suprares/doors/screenerDoors.ts; injectable for tests.
 */
export interface ScreenerA2ADoors {
  getLatest(userLogin: string): Promise<ScreenerRunResult | null>;
  getHistory(userLogin: string, limit?: number): Promise<ScreenerRunResult[]>;
  listScreenerTasks(userLogin: string, limit?: number): Promise<ScreenerTask[]>;
}

/**
 * Persona enforcement (#7838/#7946): each A2A operation's nav
 * surface; its audience is derived by audience rule
 * (run/latest/history consumer research/execution; list_tasks
 * is the job ledger — schedules:list, tenant minimum). The A2A
 * caller is the service principal (tenant), never an end user.
 */
export const SCREENER_A2A_OPERATION_SURFACES: Record<ScreenerA2AOperation, string> = {
  "screener.run_screen": "stock-screener-v2:screener",
  "screener.run_goal_screen": "goal-screen",
  "screener.latest": "stock-screener-v2:runs",
  "screener.history": "stock-screener-v2:runs",
  "screener.list_tasks": "schedules:list",
};

export interface ScreenerA2ADeps {
  /** Test seam: persona classification (production: service principal). */
  classifyCaller?: (env: Env, caller: ScreenerCaller) => Promise<PersonaId | null>;
  /**
   * The SupraRes read doors. Optional: absent, the dispatch builds
   * the real doors from env (createScreenerDoors); tests inject a
   * fake. The field never selects a different data home.
   */
  doors?: ScreenerA2ADoors;
  /**
   * The D1 quota gate run_screen charges through, forwarded to the
   * engine seam. Optional: absent, the seam charges through its
   * own D1 chargeScreenQuota port (the one production charge path);
   * tests inject a stub. There is no isScreenRunning gate (#5828).
   */
  chargeScreenQuota?: (input: {
    userLogin: string;
    tenantId?: string;
    runId: string;
  }) => Promise<void> | void;
  /**
   * Issue #4278: the one engine seam run_screen runs through.
   * Optional: absent, the dispatch calls the real seam; tests
   * inject a fake. The field exists only so a test can
   * substitute the seam — it never selects a different engine.
   */
  runStockScreenViaEngine?: RunStockScreenViaEngine;
  /**
   * Issue #4279: the one goal seam run_goal_screen runs through.
   * Optional: absent, the dispatch calls the real seam; tests
   * inject a fake. Same idiom as runStockScreenViaEngine. The
   * goal read-back is a D1 record check through the doors above —
   * no DO SQL store is bound here (#5828).
   */
  runGoalScreenViaEngine?: RunGoalScreenViaEngine;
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

class ScreenerA2AInputError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function triggerArg(args: Record<string, unknown>, operation: string): "manual" | "scheduled" {
  const value = args.trigger;
  if (value === undefined) return "manual";
  if (value === "manual" || value === "scheduled") return value;
  throw new ScreenerA2AInputError(
    `Operation "${operation}" requires "trigger" to be "manual" or "scheduled" when present.`,
  );
}

function environmentArg(args: Record<string, unknown>, operation: string): TradingMode | undefined {
  const value = args.environment;
  if (value === undefined) return undefined;
  if (value === "paper" || value === "live") return value;
  throw new ScreenerA2AInputError(
    `Operation "${operation}" requires "environment" to be "paper" or "live" when present.`,
  );
}

function positiveNumberArg(
  args: Record<string, unknown>,
  key: string,
  operation: string,
): number | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new ScreenerA2AInputError(
      `Operation "${operation}" requires "${key}" to be a positive number when present.`,
    );
  }
  return value;
}

function serviceLoginOrFail(env: Env, operation: string): string {
  const login = getServiceUserLogin(env);
  if (!login) {
    throw new ScreenerA2ANotConfiguredError(
      `Operation "${operation}" requires a configured service identity (SERVICE_USER_LOGIN): ` +
        "A2A screen runs are attributed to the service identity and fail closed without one (issue #1185).",
    );
  }
  return login;
}

class ScreenerA2ANotConfiguredError extends Error {}

async function executeOperation(
  operation: ScreenerA2AOperation,
  args: Record<string, unknown>,
  env: Env,
  deps: ScreenerA2ADeps,
): Promise<{ result: unknown; failureError?: string }> {
  const doors = deps.doors ?? createScreenerDoors(env as unknown as Record<string, unknown>);
  const seam = deps.runStockScreenViaEngine;
  switch (operation) {
    case "screener.run_screen": {
      const userLogin = serviceLoginOrFail(env, operation);
      const req: ScreenerRunRequest = {
        trigger: triggerArg(args, operation),
        userLogin,
      };
      if (args.filters !== undefined) {
        if (!isRecord(args.filters)) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "filters" to be an object when present.`,
          );
        }
        req.filters = args.filters as StockScreenerFilter;
      }
      if (args.sector !== undefined) {
        if (typeof args.sector !== "string") {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "sector" to be a string when present.`,
          );
        }
        req.sector = args.sector;
      }
      if (args.universe !== undefined) {
        if (typeof args.universe !== "string" || args.universe.trim().length === 0) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "universe" to be a non-empty string when present.`,
          );
        }
        req.universe = args.universe as ScreenerRunRequest["universe"];
      }
      const maxItems = positiveNumberArg(args, "maxItems", operation);
      if (maxItems !== undefined) req.maxItems = maxItems;
      const maxSymbols = positiveNumberArg(args, "maxSymbols", operation);
      if (maxSymbols !== undefined) req.maxSymbols = maxSymbols;
      if (args.symbols !== undefined) {
        if (!Array.isArray(args.symbols)) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "symbols" to be an array when present.`,
          );
        }
        req.symbols = args.symbols as ScreenerRunRequest["symbols"];
      }
      const environment = environmentArg(args, operation);
      if (environment !== undefined) req.environment = environment;
      if (args.provider !== undefined) {
        // #7743: provider selection validated against the SupraReg
        // catalogue; the stock engine seam's provider set is unchanged.
        if (typeof args.provider !== "string" || !pickerEntry("provider", args.provider)) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "provider" to be a SupraReg catalogue provider when present.`,
          );
        }
        if (args.provider !== "etrade" && args.provider !== "yahoo") {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" provider "${args.provider}" is in the catalogue but not a stock-screen engine provider.`,
          );
        }
        req.provider = args.provider;
      }
      if (args.portfolioContext !== undefined) {
        if (typeof args.portfolioContext !== "boolean") {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "portfolioContext" to be a boolean when present.`,
          );
        }
        req.portfolioContext = args.portfolioContext;
      }
      // Issue #4278: run_screen goes through the one engine seam.
      // The spec carries trigger /
      // filters; the overrides carry provider, sector, caps, and
      // symbols. Deliver is false: the operation returns the
      // result to the A2A caller, and no bridge delivery exists
      // on this door (the direct path never delivered either —
      // runScreen only persists + marks the deliver boundary).
      // Universe ALL fans out on the engine — the direct path
      // screened ZERO symbols for ALL (resolveUniverse refuses
      // it) — and the shards aggregate back into the one ALL
      // result this operation has always returned. Admission
      // gates: no isScreenRunning probe (#5828 — retired with the
      // DO); the D1 chargeScreenQuota gate inside the seam is the
      // admission charge, fail-closed before any start.
      const runEngine = seam ?? runStockScreenViaEngine;
      const spec: StockScreenRunSpec = {
        source: "mesh",
        trigger: req.trigger,
        deliver: false,
        filters: req.filters ?? {},
        universe: req.universe ?? (req.symbols ? "symbols" : defaultUniverseId()),
        asyncRequested: false,
        delivery: {},
        userLogin,
      };
      const outcome = await runEngine({
        env,
        spec,
        userLogin,
        ...(deps.chargeScreenQuota ? { chargeScreenQuota: deps.chargeScreenQuota } : {}),
        ...(req.environment !== undefined ? { environment: req.environment } : {}),
        ...(req.portfolioContext !== undefined ? { portfolioContext: req.portfolioContext } : {}),
        commandOverrides: {
          ...(req.provider ? { provider: req.provider } : {}),
          ...(req.sector ? { sector: req.sector } : {}),
          ...(req.maxItems !== undefined ? { maxItems: req.maxItems } : {}),
          ...(req.maxSymbols !== undefined ? { maxSymbols: req.maxSymbols } : {}),
          ...(req.symbols ? { shards: [{ shardId: "symbols", symbols: req.symbols }] } : {}),
        },
      });
      const result =
        outcome.results.length === 1
          ? outcome.results[0]
          : aggregateShardResults(outcome.results, "ALL");
      // The run record's honest-failure shape: success:false + error.
      // The record stays attached so the caller sees what ran.
      if (result && result.success === false) {
        return { result, failureError: result.error ?? "The screen run reported success:false." };
      }
      return { result };
    }
    case "screener.run_goal_screen": {
      const userLogin = serviceLoginOrFail(env, operation);
      if (!isRecord(args.scenario)) {
        throw new ScreenerA2AInputError(
          `Operation "${operation}" requires a "scenario" object argument.`,
        );
      }
      const idempotencyKey = args.idempotencyKey;
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0) {
        throw new ScreenerA2AInputError(
          `Operation "${operation}" requires a non-empty string "idempotencyKey" argument.`,
        );
      }
      const environment = environmentArg(args, operation);
      let assetClasses: ScreeningProviderAssetClass[] | undefined;
      if (args.assetClasses !== undefined) {
        if (
          !Array.isArray(args.assetClasses) ||
          !args.assetClasses.every((v) => typeof v === "string")
        ) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "assetClasses" to be an array of strings when present.`,
          );
        }
        assetClasses = args.assetClasses as ScreeningProviderAssetClass[];
      }
      let symbols: string[] | undefined;
      if (args.symbols !== undefined) {
        if (!Array.isArray(args.symbols) || !args.symbols.every((v) => typeof v === "string")) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "symbols" to be an array of strings when present.`,
          );
        }
        symbols = args.symbols as string[];
      }
      let baseStockFilter: StockScreenerFilter | undefined;
      if (args.baseStockFilter !== undefined) {
        if (!isRecord(args.baseStockFilter)) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "baseStockFilter" to be an object when present.`,
          );
        }
        baseStockFilter = args.baseStockFilter as StockScreenerFilter;
      }
      let baseOptionsFilter: OptionScreenerFilter | undefined;
      if (args.baseOptionsFilter !== undefined) {
        if (!isRecord(args.baseOptionsFilter)) {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "baseOptionsFilter" to be an object when present.`,
          );
        }
        baseOptionsFilter = args.baseOptionsFilter as OptionScreenerFilter;
      }
      let provider: "yahoo" | undefined;
      if (args.provider !== undefined) {
        if (args.provider !== "yahoo") {
          throw new ScreenerA2AInputError(
            `Operation "${operation}" requires "provider" to be "yahoo" when present (the goal screen's only alternate provider).`,
          );
        }
        provider = args.provider;
      }
      // Issue #4279/#5828: run_goal_screen goes through the one goal
      // seam. The submission carries the A2A caller's base filters
      // onto the goal command, so the migration does not silently
      // drop them; delivery is absent, exactly as the direct path
      // (the dispatch returns the result to the A2A caller — it
      // never delivered). The read-back is a D1 record check: the
      // seam reads the canonical D1 run record, and readTask below
      // resolves the ledger task through the SupraRes doors — no DO
      // SQL store (getSql) is bound or consulted.
      const submission: GoalScreenSubmissionInput = {
        jobId: idempotencyKey,
        source: "a2a",
        trigger: triggerArg(args, operation),
        userLogin,
        tenantId: workflowTenantId(env),
        scenario: args.scenario as unknown as ScenarioDefinition,
        scenarioSource: "built",
        ...(assetClasses ? { assetClasses } : {}),
        ...(symbols ? { symbols } : {}),
        ...(environment !== undefined ? { environment } : {}),
        ...(provider ? { provider } : {}),
        ...(baseStockFilter ? { baseStockFilter } : {}),
        ...(baseOptionsFilter ? { baseOptionsFilter } : {}),
      };
      const runGoal = deps.runGoalScreenViaEngine ?? runGoalScreenViaEngine;
      const result = await runGoal({
        env,
        submission,
        readTask: async (key) => {
          const tasks = await doors.listScreenerTasks(userLogin, GOAL_TASK_READBACK_LIMIT);
          return tasks.find((t) => t.idempotencyKey === key) ?? null;
        },
      });
      return { result };
    }
    case "screener.latest": {
      const userLogin = serviceLoginOrFail(env, operation);
      return { result: await doors.getLatest(userLogin) };
    }
    case "screener.history": {
      const userLogin = serviceLoginOrFail(env, operation);
      const limit = positiveNumberArg(args, "limit", operation);
      return { result: await doors.getHistory(userLogin, limit) };
    }
    case "screener.list_tasks": {
      const userLogin = serviceLoginOrFail(env, operation);
      const limit = positiveNumberArg(args, "limit", operation);
      return { result: await doors.listScreenerTasks(userLogin, limit) };
    }
  }
}

/** Dispatch one A2A body through the screener operations. Never throws. */
export async function dispatchScreenerA2A(
  env: Env,
  body: unknown,
  deps: ScreenerA2ADeps,
): Promise<ScreenerA2ADataResult> {
  const correlationId = crypto.randomUUID();
  const extracted = extractA2AOperation(body);
  if (!extracted) {
    return {
      ok: false,
      code: "missing_operation",
      errorToken: screenerErrorCatalogCode("missing_operation"),
      correlationId,
      error: "No A2A operation found in the request body.",
    };
  }
  const { operation, args } = extracted;
  if (!(SCREENER_A2A_OPERATIONS as readonly string[]).includes(operation)) {
    return {
      ok: false,
      operation,
      code: "unknown_operation",
      errorToken: screenerErrorCatalogCode("unknown_operation"),
      correlationId,
      error: `Unknown operation: "${operation}".`,
    };
  }
  const op = operation as ScreenerA2AOperation;
  // #7743: resolve once per dispatch; service identity only, a
  // caller-supplied login is never trusted (identity discipline).
  const platformContext = screenerPlatformContextFor({
    serviceId: op === "screener.run_goal_screen" ? "goalscr" : "stockscr",
    userLogin: getServiceUserLogin(env) ?? undefined,
    trigger: typeof args.trigger === "string" ? args.trigger : undefined,
  });
  try {
    const surface = SCREENER_A2A_OPERATION_SURFACES[op];
    const audience = minimumPersonaForSurface(surface) ?? "admin";
    const persona = await (deps.classifyCaller ?? classifyScreenerCaller)(env, {
      userLogin: getServiceUserLogin(env) ?? "",
      principalKind: "service-token",
    });
    if (!personaMeetsAudience(persona, audience)) {
      const refusal = audienceRefusalBody(op, audience, persona);
      return {
        ok: false,
        operation,
        code: "forbidden",
        errorToken: screenerErrorCatalogCode("forbidden"),
        correlationId,
        platformContext,
        result: refusal,
        error: refusal.error,
      };
    }
    const { result, failureError } = await executeOperation(op, args, env, deps);
    if (failureError !== undefined) {
      return {
        ok: false,
        operation,
        code: "internal_error",
        errorToken: screenerErrorCatalogCode("internal_error"),
        correlationId,
        platformContext,
        result,
        error: failureError,
      };
    }
    return { ok: true, operation, correlationId, platformContext, result };
  } catch (err) {
    if (err instanceof ScreenerA2AInputError) {
      return {
        ok: false,
        operation,
        code: "invalid_input",
        errorToken: screenerErrorCatalogCode("invalid_input"),
        correlationId,
        error: err.message,
      };
    }
    if (err instanceof ScreenerA2ANotConfiguredError) {
      return {
        ok: false,
        operation,
        code: "not_configured",
        errorToken: screenerErrorCatalogCode("not_configured"),
        correlationId,
        error: err.message,
      };
    }
    return {
      ok: false,
      operation,
      code: "internal_error",
      errorToken: screenerErrorCatalogCode("internal_error"),
      correlationId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface ScreenerA2AOutcome {
  text: string;
  data: ScreenerA2ADataResult;
}

function successText(data: ScreenerA2ADataResult): string {
  const result = data.result as Record<string, unknown> | null;
  switch (data.operation) {
    case "screener.run_screen": {
      const partial = result?.partial ? " (qualified partial: incomplete quote set)" : "";
      return `screener.run_screen completed: scanned ${typeof result?.totalScanned === "number" ? result.totalScanned : 0} symbol(s), ${typeof result?.matchedCount === "number" ? result.matchedCount : 0} matched${partial}. The run is recorded under the service identity.`;
    }
    case "screener.run_goal_screen": {
      const task = (result?.task ?? {}) as Record<string, unknown>;
      return `screener.run_goal_screen completed: task ${String(task.id ?? "unknown")} ${result?.executed === false ? "already existed (duplicate delivery suppressed)" : "executed"}.`;
    }
    case "screener.latest":
      return data.result === null
        ? "screener.latest completed: no screen run has been recorded for the service identity yet."
        : "screener.latest completed: the most recent screen run for the service identity is attached.";
    case "screener.history":
      return `screener.history completed: ${Array.isArray(data.result) ? data.result.length : 0} recorded run(s) for the service identity.`;
    case "screener.list_tasks":
      return `screener.list_tasks completed: ${Array.isArray(data.result) ? data.result.length : 0} screener task(s).`;
    default:
      return `${data.operation ?? "screener operation"} completed.`;
  }
}

/** Wrap a dispatch result in the collected { text, data } outcome. */
export function screenerA2AOutcome(data: ScreenerA2ADataResult): ScreenerA2AOutcome {
  if (!data.ok) {
    return {
      text: `${data.operation ?? "screener operation"} failed: ${data.error ?? "unknown error"}`,
      data,
    };
  }
  return { text: successText(data), data };
}
