/**
 * Issue Qunsultant/cfagent#488 — schedule model unification questions (#457).
 *
 * #457 (closed 2026-10-21) answered the inventory questions as research,
 * but the confusion it documented never left the codebase: two schedule
 * systems with overlapping names still exist, and nothing in code said
 * so in one place. This module is that one place — the canonical
 * description of the three schedule systems, test-pinned to each of
 * their live sources (see tests/schedule-systems-488.test.ts) so drift
 * in any source fails a test instead of silently re-confusing them.
 *
 * NEVER-EITHER/OR compliance: this slice keeps BOTH schedule systems
 * behind their existing surfaces. It unifies the DESCRIPTION, not the
 * stores: no system is removed, no endpoint is removed, no creation
 * path is deleted. Merging the stores is a genuinely separate slice
 * and is carried below, not smuggled in here.
 *
 * The three systems, verified against current main:
 *  1. Orchestrator durable schedules — the Agents SDK durable schedule
 *     store inside the Orchestrator DO. These are the "schedules" of
 *     the Schedules panel and POST /api/schedules/create.
 *  2. ScheduledAgent goals — budget-checked agent operations evaluated
 *     on Worker cron ticks. These are the "goals" of the Scheduled
 *     goals UI and POST /api/schedule/goals. NOT the same store as (1).
 *  3. Worker cron triggers — platform triggers declared in
 *     wrangler.jsonc and dispatched by the Worker's scheduled() handler.
 *     These drive (2) and the nightly passes; they are not themselves
 *     user schedules.
 */

export interface ScheduleSystem {
  id: string;
  name: string;
  owner: string;
  storage: string;
  creation: string;
  execution: string;
}

import { getBuiltinScheduledGoals } from "@supra/tik/config";

export const SCHEDULE_SYSTEMS: ScheduleSystem[] = [
  {
    id: "orchestrator-durable-schedules",
    name: "Orchestrator durable schedules",
    owner:
      "OrchestratorAgent (src/agents/orchestrator.ts, scheduleMaintenance.ts, routes/schedules.ts)",
    storage: "Orchestrator Durable Object SQLite via the Agents SDK this.schedule API store",
    creation:
      "POST /api/schedules/create, gated to CREATABLE_SCHEDULE_CALLBACKS; baselines reconciled on agent start (removeUnownedBaselineSchedules)",
    execution: "The Durable Object wakes the agent callback directly at the scheduled time",
  },
  {
    id: "scheduled-agent-goals",
    name: "ScheduledAgent goals",
    owner: "ScheduledAgent (src/agents/scheduled-agent.ts, src/schedule.ts)",
    storage:
      "ScheduledAgent Durable Object SQL, key 'goals'; seeded from the built-in goals config only when storage is empty",
    creation:
      "POST /api/schedule/goals (schedule dashboard API); the UI toggle and trigger endpoints share the same store",
    execution:
      "Worker */30 cron tick -> ScheduledAgent onCron -> budget-check via PaymentsAgent -> Orchestrator jobs (except social.publish, executed through the social goal executor)",
  },
  {
    id: "worker-cron-triggers",
    name: "Worker cron triggers",
    owner: "Worker entry (src/server.ts scheduled(), wrangler.jsonc crons)",
    storage: "None — platform trigger configuration, not a user schedule store",
    creation:
      "Editing wrangler.jsonc crons and deploying; a new trigger is an owner deployment action, not a user action",
    execution:
      "Cloudflare Cron Triggers invoke scheduled(event); the handler dispatches on event.cron",
  },
];

/** Mirrors CREATABLE_SCHEDULE_CALLBACKS in src/agents/orchestrator.ts (test-pinned). */
export const CREATABLE_SCHEDULE_CALLBACKS_INVENTORY = [
  "autonomousOptionsAnalysis",
  "autonomousMarketScreen",
  "autonomousStrategyDiscovery",
  "autonomousGoalScreen",
  // Issue #4366 — a job defined from the externalized spec is schedulable
  // through the same store; the callback runs that engine job by id.
  "runPipelineJobSchedule",
  // Issue #6298 (#6029 (a)) — the OODA research run as a stored schedule;
  // it fires through `runResearchAndPublish`, the one path whose stage deps
  // are wired (the door's research deps are the fail-closed defaults).
  "runResearchSchedule",
] as const;

/**
 * The ids of the built-in goals config, derived from the config
 * itself (test-pinned) — never a second handwritten list, so the
 * inventory cannot drift from the config it describes. Issue
 * #4411 added the monthly Autopilot evaluation as the ninth id.
 */
export const SCHEDULED_GOAL_IDS_INVENTORY: readonly string[] = getBuiltinScheduledGoals().map(
  (goal) => goal.id,
);

/** Mirrors the crons array in wrangler.jsonc (test-pinned). */
export const WORKER_CRON_TRIGGERS_INVENTORY = ["0 3 * * *", "*/30 * * * *", "0 4 * * *"] as const;

export interface ScheduleUnificationAnswer {
  question: string;
  answer: string;
  evidence: string;
}

export const SCHEDULE_UNIFICATION_ANSWERS: ScheduleUnificationAnswer[] = [
  {
    question: "How many schedule systems are there?",
    answer:
      "Three execution systems — Orchestrator durable schedules, ScheduledAgent goals, and Worker cron triggers — behind ONE logical schedule store (issue #3121 Phase 2, #3123): the unified ScheduleStore port (`unified_schedules`, one record model, one management service), physically placed by ownership — OrchestratorAgent instances host screen/followup/worker-duty records, the ScheduledAgent hosts goal records — with the Agents SDK scheduler staying the alarm substrate.",
    evidence:
      "SCHEDULE_SYSTEMS in this module; src/supra/supratik/ports/unifiedSchedulePorts.ts; src/services/unifiedScheduleManagement.ts; src/agents/scheduled-agent.ts goals in the unified store; OrchestratorAgent this.schedule API arms the alarm.",
  },
  {
    question: "Which component manages durable schedules?",
    answer:
      "OrchestratorAgent only. ScheduledAgent does not manage durable schedules — it holds goals, which are a different store evaluated on ticks.",
    evidence:
      "Issue #457 research (verified on main 2026-10-21); src/agents/orchestrator.ts route table vs src/agents/scheduled-agent.ts listGoals/addGoal.",
  },
  {
    question: "Are ScheduledAgent goals and Orchestrator durable schedules the same thing?",
    answer:
      "No. One logical store now holds both (the unified `unified_schedules` table behind the ScheduleStore port), but different creation surfaces (/api/schedule/goals vs /api/schedules/create) and different execution (tick-evaluated, budget-checked job creation vs direct callback wake). Treating a goal id as a schedule id, or vice versa, is a category error.",
    evidence:
      "src/supra/supratik/config/builtin-scheduled-goals.json (built-in goals) vs src/agents/orchestrator.ts CREATABLE_SCHEDULE_CALLBACKS; src/server.ts scheduled() */30 dispatch; src/supra/supratik/ports/unifiedSchedulePorts.ts (one record model, kind=goal vs kind=screen).",
  },
  {
    question: "What, if anything, unifies the two user-facing systems today?",
    answer:
      "Orchestrator jobs are the convergence point: a due goal creates an Orchestrator job, and a durable schedule runs inside the Orchestrator. The stores, creation APIs, and UIs remain separate; this module is the single canonical description of both, test-pinned to their sources.",
    evidence:
      "src/agents/scheduled-agent.ts onCron job creation; src/agents/orchestrator.ts scheduleMaintenance; this module's pinned inventories.",
  },
  {
    question: "Why is the daily options-research run not a fourth Worker cron trigger?",
    answer:
      "Deliberately: it rides the */30 tick via the research schedule guard instead of adding a trigger, per the free-plan ceiling note in wrangler.jsonc. Adding a trigger is a deployment decision, not a schedule-creation action.",
    evidence:
      "wrangler.jsonc crons comment; src/server.ts scheduled() research dispatch on the */30 tick.",
  },
  {
    question: "What does the unified Jobs UI list?",
    answer:
      "One surface (PlatformAdmin Jobs panel) listing all three systems' jobs: ScheduledAgent goals with their per-run history, Orchestrator durable schedules with theirs, and Worker cron triggers read-only and labelled deployment-only. It merges the management surface and the run-ledger read (one merged read, GET /api/ledger/runs) — the stores, endpoints, and existing panels all stay.",
    evidence:
      "UNIFIED_JOBS_UI in this module; src/client/JobsPanel.tsx; GET /api/ledger/runs (the one merged read); GET /api/schedule/systems.",
  },
  {
    question: "What does a per-run job record contain?",
    answer:
      "System, job/goal id, operation/callback, started/finished, a three-valued outcome (success/failure/skipped — skipped is its own value because executors genuinely skip), triggeredBy (manual/scheduled/triggered/copilot/autopilot — the five dispatch modes, #5028), the §4 consolidated-ledger linkage (trigger — the eight-valued ledger vocabulary sitting alongside triggeredBy per the O4 decision — plus scheduleId, asyncJobId, and workflowId, each an explicit null when the run has none), error text on failure, the skip reason on skipped, and a descriptor plus artifact references on success. A failure without error text and a skip without a reason cannot be constructed.",
    evidence:
      "src/supra/supraflo/ports/jobRunRecordPorts.ts; src/supra/supraflo/core/jobRunRecords.ts buildJobRunRecord; src/services/consolidatedScheduling.ts resolveLedgerTrigger; tests/job-run-records-2964.test.ts.",
  },
  {
    question: "Which firings leave a per-run record?",
    answer:
      "Every ScheduledAgent goal firing that reaches a terminal point (budget rejections, pipeline/social/resource/index/chain outcomes, generic job creation, and loop-catch failures); every firing of the four creatable orchestrator callbacks, SDK or manual, recorded by their method wrappers with the outcome the callback itself reports; every firing of the internal-only callbacks, recorded the same way — the #3788 four since #3788, the stage callback since #3310, the reminder callback since #4186; the copilot Think task's firings, recorded since #3788; and manual triggers of other non-creatable callbacks via the generic trigger route, recorded invocation-level. Disabled or not-due goals and refused (paused) triggers leave no record — no run happened. Framework sweep callbacks are the named gap, carried below.",
    evidence:
      "src/agents/scheduled-agent.ts onCron recordGoalRun points; src/supra/supratik/core/scheduleCallbackRunRecords.ts; src/supra/supratik/doors/schedulesHandler.ts trigger branch; src/supra/suprares/core/stockCopilotCycle.ts (copilot firing record, #3788); src/supra/supratik/core/scheduleWatchdog.ts (watchdog, #3788).",
  },
];

export interface ScheduleUnificationCarried {
  question: string;
  owner: string;
  reason: string;
}

export const SCHEDULE_UNIFICATION_CARRIED: ScheduleUnificationCarried[] = [
  {
    question: "Rotating-thesis baseline scanner: keep, remove, or replace?",
    owner: "human owner",
    reason:
      "Carried from the #457 close comment: a product decision about the baseline set, not an engineering fact this slice can settle.",
  },
  {
    question: "Externalize the baseline set into config?",
    owner: "human owner",
    reason:
      "Carried from the #457 close comment: externalizing baselines changes deployment behavior and needs an owner direction on the config surface.",
  },
  {
    question: "Merge the durable-schedule store and the goals store into one schedule store?",
    owner: "human owner",
    reason:
      "Genuinely separate slice: it requires a store migration, a merged creation API, and a merged UI, and must keep both existing paths working behind a switch per NEVER-EITHER/OR. This slice documents the seam instead of merging it.",
  },
  {
    question: "Do SDK firings of framework sweep callbacks leave per-run records?",
    owner: "follow-up slice",
    reason:
      "Resolved by #3121 #4242: the two sweeps now record their own runs (recordScheduleCallbackRun, the #3394 wrapper) with the sweep-result object mapped to an outcome by the pure helpers in sweepWatchdogSchedule (counts in detail), and the watchdog's per-sweep heartbeat row already was its run record — all three rows are keyed by record id and the Schedules home shows them. The watchdog still skips the three by name rather than flagging schedules it cannot observe: its lookup is by alarm id, and these rows are keyed by record id. The four internal-only callbacks (executeAsyncJob, expireStaleOrderDraft, collectIvHistory, autoRenewETradeTokens) WERE the carried gap here and are resolved by #3788: their orchestrator methods now record their own runs (RECORDED_SCHEDULE_CALLBACKS), so the watchdog watches them.",
  },
];

export function findScheduleSystem(id: string): ScheduleSystem | undefined {
  return SCHEDULE_SYSTEMS.find((system) => system.id === id);
}

/**
 * Issue #2964 — the unified Jobs management surface. This is a UI
 * merge, NOT a store merge: every existing panel, endpoint, and
 * store stays (see SCHEDULE_UNIFICATION_CARRIED's store-merge item,
 * still carried). The Jobs panel reads the existing endpoints and
 * adds per-run records beside them.
 */
export interface UnifiedJobsSection {
  id: string;
  source: string;
  editable: boolean;
  note?: string;
}

export const UNIFIED_JOBS_UI: {
  panel: string;
  mount: string;
  sections: UnifiedJobsSection[];
} = {
  panel: "JobsPanel",
  mount: "PlatformAdmin, beside the Scheduled goals panel",
  sections: [
    {
      id: "scheduled-agent-goals",
      source:
        "GET /api/schedule/goals + GET /api/schedule/runs; create via POST /api/schedule/goals; trigger via POST /api/schedule/goals/:id/trigger",
      editable: true,
    },
    {
      id: "orchestrator-schedules",
      source:
        "GET /api/schedules + GET /api/schedules/runs + GET /api/schedules/callbacks; create via POST /api/schedules/create; trigger via POST /api/schedules/:id/trigger",
      editable: true,
    },
    {
      id: "worker-cron-triggers",
      source:
        "GET /api/schedule/systems (this module's WORKER_CRON_TRIGGERS_INVENTORY, test-pinned to wrangler.jsonc)",
      editable: false,
      note: "deployment-only: Worker cron triggers are declared in wrangler.jsonc and deployed, never edited from the UI",
    },
  ],
};

/** The per-run record fields, in storage order (see data/jobRunRecordPorts.ts). Issue #3121 S1 extends the #2964 shape with the §4 ledger linkage (trigger, scheduleId, asyncJobId, workflowId) — extended, not rewritten. Issue #4767 extends it with the run kind + origin run id (kind, originRunId). */
export const JOB_RUN_RECORD_FIELDS: readonly string[] = [
  "system",
  "jobId",
  "operation",
  "started",
  "finished",
  "outcome",
  "triggeredBy",
  "trigger",
  "scheduleId",
  "asyncJobId",
  "workflowId",
  "kind",
  "originRunId",
  "error",
  "detail",
  "descriptor",
  "artifactRefs",
];
