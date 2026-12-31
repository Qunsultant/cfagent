/**
 * superseded-by: src/supra/supratik/adapters/workerHost.ts (createWorkerScheduledRuntime)
 *
 * DEPRECATED — ScheduledAgent DO retired under #8494 (2026-12-25, #COO-spr9).
 * Successor is the Worker SupraTik runtime over D1/D1 alarms (#8473,
 * PR #8566); zero binding reads in src. Wrangler binding removed;
 * migration v24 deleted_classes. No data migration — DO rows abandoned.
 * Frozen archive copy — never imported, never built.
 *
 * @deprecated Superseded by the Worker successor named above.
 */
/**
 * ScheduledAgent — thin Think wrapper (#7606).
 *
 * The agent owns nothing deterministic: no data, no logic, no
 * config, no gateway. Every deterministic surface — callback
 * wrappers, approvals/agentic loop, pipeline delegates,
 * synthesized schedules, alarm plane, A2A/NLQ, async
 * sweeps, request hosting, settings, ScreenerAgent gateway,
 * budget wiring, goal execution — lives in the SupraTik
 * capability folders (src/supra/supratik/{config,core,ports,
 * adapters,gateway}) behind the one barrel, `@supra/tik`. This
 * class only installs the delegates that keep the exact RPC
 * and SDK alarm-callback names resolving on the instance
 * (stored schedule rows address callbacks by string).
 *
 * Residency, stated plainly: until the firer cutover (#7604),
 * the alarm plane (#7605), and host retirement (#7607) — all
 * owner-gated — alarm/RPC-invoked service code still executes
 * in this DO isolate, and DO storage/SQL/settings/ORM surfaces
 * still arrive through the SupraTik host adapter. Tick firing
 * and the two clocks stay until the user approves cutover.
 */
import { PortThink } from "../actors/thinkAdapter";
import {
  installScheduledAgentDelegates,
  type ScheduledAgentServiceSurface,
} from "@supra/tik";

export {
  SCHEDULED_AGENT_AUDIT_ACTOR,
  boundedPipelineHostStartupLeg,
  type ScheduledAgentCronOpts,
} from "@supra/tik";

// Declaration merging: the public surface is the SupraTik
// service surface, installed as delegates below. The class
// body itself carries no behaviour.
// Think lifecycle hooks stay typed by PortThink/Think
// (their declarations are Think's); the delegates installed
// below are the SupraTik service methods of the same names.
export interface ScheduledAgent
  extends Omit<
    ScheduledAgentServiceSurface,
    "getScheduledTasks" | "onRequest" | "beforeTurn" | "onStepEnd"
  > {}

export class ScheduledAgent extends PortThink {}

installScheduledAgentDelegates(ScheduledAgent.prototype);
