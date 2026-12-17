/**
 * SupraTik adapters — the ScheduledAgent DO host adapter (#7606).
 *
 * The one place that wires the extracted SupraTik services to the
 * Durable Object that still hosts them. The agent class
 * (src/agents/scheduled-agent.ts) is a thin wrapper: it installs
 * these delegates and owns nothing deterministic — no data, no
 * logic, no config, no doors. Every method body lives in
 * ../core, ../doors, ../config, or the deprecated adapter, and
 * reaches DO/Think surfaces only through the host port
 * (../ports/host.ts).
 *
 * Delegate installation preserves the exact public surface:
 * stored SDK schedule rows resolve alarm callbacks by string on
 * the agent instance, and RPC callers address the same names.
 * Internal service calls resolve through the runtime facade, so
 * an instance override (tests stub scheduler/audit methods this
 * way) is honoured exactly as class dispatch honoured it.
 *
 * Residency, stated plainly: until the firer cutover (#7604),
 * the alarm plane (#7605), and host retirement (#7607) — all
 * owner-gated — alarm/RPC-invoked service code still executes
 * in the DO isolate, and DO storage/SQL/settings/ORM surfaces
 * still arrive through this adapter. The extraction makes
 * those swaps wiring changes, not rewrites.
 */
import { scheduledAgentStoresService } from "../core/stores";
import { scheduledAgentWatchdogService } from "../core/watchdog";
import { scheduledAgentPipelineService } from "../doors/pipeline";
import { scheduledAgentOnStartService } from "../core/onStart";
import { scheduledAgentRequestService } from "../doors/request";
import { scheduledAgentContextsService } from "../core/contexts";
import { scheduledAgentAsyncJobsService } from "../core/asyncJobsHost";
import { scheduledAgentSettingsService } from "../core/settings";
import { scheduledAgentBudgetService } from "./budget";
import { scheduledAgentCallbackDepsService } from "../core/callbackDeps";
import { scheduledAgentResearchService } from "../doors/research";
import { scheduledAgentCallbackExecutionService } from "../core/callbackExecution";
import { scheduledAgentAgenticLoopService } from "../core/agenticLoop";
import { scheduledAgentGoalExecutionService } from "../core/goalExecution";
import { scheduledAgentA2aService } from "../doors/a2a";
import { scheduledAgentSynthesizedService } from "../core/synthesized";
import { scheduledAgentNlqService } from "../doors/nlq";
import { scheduledAgentScreenerService } from "../doors/screener";
import { scheduledAgentApprovalsService } from "../core/approvals";
import { scheduledAgentDeprecatedDelegationService } from "./orchestratorDelegation.deprecated";
import {
  createScheduledAgentHostState,
  type ScheduledAgentHostPort,
  type ScheduledAgentRuntime,
} from "../ports/host";

/** Every extracted service method, composed once. */
export const scheduledAgentService = {
  ...scheduledAgentStoresService,
  ...scheduledAgentWatchdogService,
  ...scheduledAgentPipelineService,
  ...scheduledAgentOnStartService,
  ...scheduledAgentRequestService,
  ...scheduledAgentContextsService,
  ...scheduledAgentAsyncJobsService,
  ...scheduledAgentSettingsService,
  ...scheduledAgentBudgetService,
  ...scheduledAgentCallbackDepsService,
  ...scheduledAgentResearchService,
  ...scheduledAgentCallbackExecutionService,
  ...scheduledAgentAgenticLoopService,
  ...scheduledAgentGoalExecutionService,
  ...scheduledAgentA2aService,
  ...scheduledAgentSynthesizedService,
  ...scheduledAgentNlqService,
  ...scheduledAgentScreenerService,
  ...scheduledAgentApprovalsService,
  ...scheduledAgentDeprecatedDelegationService,
};

export const SCHEDULED_AGENT_SERVICE_METHODS = Object.keys(
  scheduledAgentService,
) as readonly string[];

type AgentLike = Record<string, any>;

const runtimes = new WeakMap<object, ScheduledAgentRuntime>();

function basePrototype(agent: AgentLike): AgentLike {
  const ctor = agent.constructor as { prototype?: object } | undefined;
  const proto = ctor?.prototype ?? Object.getPrototypeOf(agent);
  return (Object.getPrototypeOf(proto) ?? {}) as AgentLike;
}

function hostMethod(agent: AgentLike, name: string): (...args: any[]) => any {
  // An own-property override (the test stubbing pattern) wins;
  // otherwise the base class implementation runs with the agent
  // as `this`, exactly as the inline class method did.
  if (Object.prototype.hasOwnProperty.call(agent, name)) {
    const own = agent[name];
    return (...args: any[]) => own.apply(agent, args);
  }
  const base = basePrototype(agent)[name];
  return (...args: any[]) => base.apply(agent, args);
}

function createHostPort(agent: AgentLike): ScheduledAgentHostPort {
  const base = basePrototype(agent);
  return {
    get bindings() {
      const workerEnv = agent.env ?? {};
      return {
        agentDb: workerEnv.AGENT_DB,
        orchestratorAgent: workerEnv.ORCHESTRATOR_AGENT,
        researchAgent: workerEnv.RESEARCH_AGENT,
      };
    },
    workerEnv: () => agent.env,
    slackEnv: () =>
      Object.fromEntries(
        Object.entries(agent.env ?? {}).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      ),
    get ctx() {
      return agent.ctx;
    },
    get storage() {
      return agent.ctx?.storage;
    },
    get sql() {
      return agent.ctx?.storage?.sql;
    },
    sessionId: () => agent.ctx.id.toString(),
    schedule: ((...args: any[]) =>
      hostMethod(agent, "schedule")(...args)) as ScheduledAgentHostPort["schedule"],
    scheduleEvery: ((...args: any[]) =>
      hostMethod(agent, "scheduleEvery")(
        ...args,
      )) as ScheduledAgentHostPort["scheduleEvery"],
    listSchedules: ((...args: any[]) =>
      hostMethod(agent, "listSchedules")(
        ...args,
      )) as ScheduledAgentHostPort["listSchedules"],
    getScheduleById: ((...args: any[]) =>
      hostMethod(agent, "getScheduleById")(
        ...args,
      )) as ScheduledAgentHostPort["getScheduleById"],
    cancelSchedule: ((...args: any[]) =>
      hostMethod(agent, "cancelSchedule")(
        ...args,
      )) as ScheduledAgentHostPort["cancelSchedule"],
    reconcileScheduledTasks: () =>
      hostMethod(agent, "internal_reconcileScheduledTasks")(),
    reconcileDeclaredTasks:
      typeof agent.reconcileScheduledTasks === "function" ||
      typeof base.reconcileScheduledTasks === "function"
        ? () => hostMethod(agent, "reconcileScheduledTasks")()
        : undefined,
    superOnStart: (props) => base.onStart.call(agent, props),
    superBeforeTurn: (ctx) => base.beforeTurn.call(agent, ctx),
    get activeTurn() {
      return agent.activeTurn;
    },
    lifecycleStart: () => agent.lifecycle.start(),
    runTurn: (input) => agent.runTurn(input),
    runAgentTool: (cls, options) => agent.runAgentTool(cls, options),
    get keepAliveWhile() {
      return typeof agent.keepAliveWhile === "function"
        ? (work: () => Promise<unknown>) => agent.keepAliveWhile(work)
        : undefined;
    },
  } as ScheduledAgentHostPort;
}

/**
 * The per-instance runtime facade the services execute against.
 * Created lazily on first delegate call (so prototype-only
 * instances in tests work), then shared for the isolate's life:
 * one state object, one host port, every service method bound
 * to the facade so internal calls see instance overrides.
 */
export function scheduledAgentRuntime(
  agent: object,
): ScheduledAgentRuntime {
  const existing = runtimes.get(agent);
  if (existing) return existing;
  const host = createHostPort(agent as AgentLike);
  const state = createScheduledAgentHostState();
  // Isolate state stays backed by the instance fields it always
  // was: service reads/writes and any external field access see
  // the same values.
  const agentRecord = agent as AgentLike;
  for (const field of [
    "goalFiringClaims",
    "activeAgenticLoop",
    "agenticLoopTurnQueue",
    "scheduledOptionsSlots",
    "scheduledDiscoverySlots",
  ] as Array<keyof typeof state>) {
    if (agentRecord[field] === undefined && state[field] !== undefined) {
      agentRecord[field] = state[field];
    }
    Object.defineProperty(state, field, {
      enumerable: true,
      configurable: true,
      get: () => agentRecord[field],
      set: (value) => {
        agentRecord[field] = value;
      },
    });
  }
  const service = scheduledAgentService as Record<string, any>;
  const schedulerDelegates: Record<string, (...args: any[]) => any> = {
    schedule: (...args) => (host.schedule as any)(...args),
    scheduleEvery: (...args) => (host.scheduleEvery as any)(...args),
    listSchedules: (...args) => (host.listSchedules as any)(...args),
    getScheduleById: (...args) => (host.getScheduleById as any)(...args),
    cancelSchedule: (...args) => (host.cancelSchedule as any)(...args),
  };
  const runtime: ScheduledAgentRuntime = new Proxy(
    { host, state } as Record<string, any>,
    {
      get(_target, prop) {
        if (prop === "host") return host;
        if (prop === "state") return state;
        const agentRecord = agent as AgentLike;
        // Instance overrides win over the service surface.
        if (
          typeof prop === "string" &&
          Object.prototype.hasOwnProperty.call(agentRecord, prop)
        ) {
          const own = agentRecord[prop];
          return typeof own === "function" ? own.bind(agentRecord) : own;
        }
        if (typeof prop === "string" && prop in service) {
          return service[prop].bind(runtime);
        }
        if (typeof prop === "string" && prop in schedulerDelegates) {
          return schedulerDelegates[prop];
        }
        // Base-class surface (broadcast, keepAliveWhile, env, ctx…).
        const value = agentRecord[prop as string];
        return typeof value === "function"
          ? value.bind(agentRecord)
          : value;
      },
      has(_target, prop) {
        return (
          prop === "host" ||
          prop === "state" ||
          (typeof prop === "string" &&
            (prop in service ||
              prop in schedulerDelegates ||
              prop in (agent as AgentLike)))
        );
      },
      ownKeys() {
        return [
          ...new Set([
            "host",
            "state",
            ...Object.keys(service),
            ...Reflect.ownKeys(agent as object).map(String),
          ]),
        ];
      },
      getOwnPropertyDescriptor(_target, prop) {
        if (prop === "host" || prop === "state") {
          return {
            configurable: true,
            enumerable: true,
            value: prop === "host" ? host : state,
          };
        }
        if (typeof prop === "string" && prop in service) {
          return {
            configurable: true,
            enumerable: true,
            value: service[prop].bind(runtime),
          };
        }
        return Reflect.getOwnPropertyDescriptor(agent as object, prop);
      },
    },
  ) as ScheduledAgentRuntime;
  runtimes.set(agent, runtime);
  return runtime;
}

/**
 * Install one delegate per service method on the agent
 * prototype. Each delegate is a single forwarding call into
 * the runtime facade — the agent file carries no behaviour.
 */
export function installScheduledAgentDelegates(
  prototype: object,
): void {
  const service = scheduledAgentService as Record<string, any>;
  for (const name of Object.keys(service)) {
    Object.defineProperty(prototype, name, {
      configurable: true,
      writable: true,
      enumerable: false,
      value: function (this: object, ...args: unknown[]) {
        const runtime = scheduledAgentRuntime(this) as Record<
          string,
          any
        >;
        return runtime[name](...args);
      },
    });
  }
}
