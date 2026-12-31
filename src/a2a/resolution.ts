/**
 * Issue #2223 (slice 1) — A2A-owned agent resolution.
 *
 * The dispatcher used to resolve names through the planner's
 * OPERATION_CATALOG (src/orchestrate.ts). That map cannot serve A2A:
 * it has no "orchestrator" entry, its tasks/memory/nlq entries name
 * bindings that do not exist, and it carries no instance names —
 * while A2A needs per-agent instance names (SURVEY §1, §2):
 *
 * - trading keeps its verbatim resolution (the one working path):
 *   TRADING_AGENT, instance "trading" (the service identity's
 *   instance, #1185).
 * - The orchestrator's five surface names (orchestrator, search,
 *   tasks, memory, nlq) originally all resolved to ONE instance of
 *   OrchestratorAgent: the shared orchestrator address. Five names
 *   on five instances would fragment the mas_memory /
 *   mas_transactions / mas_reports stores those operations share
 *   (SURVEY §6.4). Since #8481 they are Worker dispatch surfaces:
 *   the executor (./orchestratorWorkerExecutor.ts) keeps the shared
 *   address as its session identity, so state stays unified with
 *   no DO instance resolved.
 * - scheduled resolves to the live "default" instance: the bare
 *   name would start a virgin instance that seeds default
 *   schedules on first read and serves plausible-looking wrong
 *   state (SURVEY §1.4).
 * - payments keeps parity: no instance override, the URL name is
 *   the instance (its handler lands in a later slice).
 *
 * Final slice (this change) — the six remaining agents:
 *
 * - screener (#5828) is a THIN SHELL: Worker service dispatch, no
 *   Durable Object. The entry carries no binding; the dispatcher
 *   calls dispatchScreenerA2A in-process with injected SupraRes
 *   gateway, attributed to the configured service identity and
 *   failing closed without one. The class, its binding, and its
 *   instance naming are retired (migration v17 deleted_classes).
 * - research lands on research:<service-login>: instances are
 *   per-login and the run methods' literal "default" login fallback
 *   is a legacy value, not the service identity (SURVEY §1.5). No
 *   identity → null, same honest failure.
 * - report-asset lands on the service instance "default"; identity
 *   travels in the request, not the instance name (SURVEY §1.6).
 * - browser is stateless and slack's helpers are env-driven: both
 *   keep URL-name parity, like payments.
 * - sandbox/browser/slack/payments/aisearch: Worker handlers
 *   (#8143), URL-name parity, no DO binding.
 *
 * OPERATION_CATALOG is deliberately NOT touched: adding entries
 * there changes planner behavior (SURVEY §2). This map is A2A's
 * own; the anti-drift pins tie the cards to what is served.
 */
import type { Env } from "../types";

export interface A2AResolution {
  /**
   * Durable Object namespace binding name in wrangler.jsonc.
   * Absent only for a Worker-dispatch surface (workerHandler set):
   * no DO instance is resolved for it.
   */
  binding?: string;
  /**
   * In-process Worker handler for a thin-shell surface (#5828):
   * the dispatcher calls the named handler directly instead of
   * resolving a DO stub. The shell holds no logic, data, schema,
   * or state of its own — it delegates to the capability's gateway.
   */
  workerHandler?: "screener" | "report-asset" | "browser" | "slack" | "sandbox" | "aisearch" | "payments" | "trading" | "research" | "scheduled" | "orchestrator";
  /**
   * Durable Object instance name. A string pins the instance; a
   * function computes it from env and may return null when the
   * agent is not configured for this deployment (the dispatcher
   * then fails honestly instead of starting a wrong instance).
   * Absent = the URL name is the instance name.
   */
  instanceName?: string | ((env: Env) => string | null);
}

export const A2A_RESOLUTIONS: Readonly<Record<string, A2AResolution>> = {
  trading: { workerHandler: "trading" }, // #8470 Worker dispatch, no DO; service identity login, fail-closed
  orchestrator: { workerHandler: "orchestrator" }, // #8481 Worker dispatch, no DO; shared session identity in the executor
  search: { workerHandler: "orchestrator" }, // #8481 Worker dispatch, no DO; shared session identity in the executor
  tasks: { workerHandler: "orchestrator" }, // #8481 Worker dispatch, no DO; shared session identity in the executor
  memory: { workerHandler: "orchestrator" }, // #8481 Worker dispatch, no DO; shared session identity in the executor
  nlq: { workerHandler: "orchestrator" }, // #8481 Worker dispatch, no DO; shared session identity in the executor
  payments: { workerHandler: "payments" }, // #8143 Worker dispatch, no DO
  scheduled: { workerHandler: "scheduled" }, // #8473 Worker SupraTik runtime, no DO
  aisearch: { workerHandler: "aisearch" }, // #8143 Worker dispatch, no DO
  // #5828 thin shell: no binding, no instance — Worker dispatch to
  // dispatchScreenerA2A over SupraRes gateway (src/a2a/index.ts).
  screener: { workerHandler: "screener" },
  research: { workerHandler: "research" }, // #8468 SupraRes Worker executor, no DO
  // @deprecated SupraDoc (#7214, decides #7153) — frozen with the class:
  // no new operations, no new callers. Successor is the SupraDoc engine
  // (generate) + the one SupraDoc fetch (reads); repointed only when a
  // SupraDoc A2A surface exists, never in this slice.
  // superseded by src/supra/supradoc/core/engine.ts (generate) + src/supra/supradoc/adapters/fetch.ts (reads).
  "report-asset": { workerHandler: "report-asset" }, // #7153 in-process SupraDoc dispatch, no DO
  browser: { workerHandler: "browser" }, // #8143 Worker dispatch, no DO
  slack: { workerHandler: "slack" }, // #8143 Worker dispatch, no DO
  sandbox: { workerHandler: "sandbox" }, // #8143 Worker dispatch, no DO
};

/** Resolve an A2A agent name, or undefined when A2A does not serve it. */
export function resolveA2AAgent(name: string): A2AResolution | undefined {
  return A2A_RESOLUTIONS[name];
}

/**
 * The instance name a resolution dispatches to: the pinned string,
 * the function's result (null = not configured), or the URL name
 * when the entry carries no override.
 */
export function resolveA2AInstanceName(
  resolution: A2AResolution,
  name: string,
  env: Env,
): string | null {
  const instanceName = resolution.instanceName;
  if (instanceName === undefined) return name;
  if (typeof instanceName === "function") return instanceName(env);
  return instanceName;
}
