/**
 * Issue #6861 slice 1 — the scheduler census: the one enforced list
 * of every scheduler, trigger, and alarm-creation site in the
 * repository, and the one enforced list of the seven trigger types.
 *
 * The gate this register feeds (`tests/scheduler_census_6861.test.ts`)
 * re-measures the tree on every run and holds it against this
 * baseline: a file, a count, or a cron expression that is not
 * dispositioned here fails CI. A new scheduler, trigger, or alarm
 * outside SupraTik cannot land silently — it lands only as a new
 * entry here, with its disposition and reason, in the same PR.
 *
 * Dispositions (the only three; there is no fourth):
 * - "supratik-path" — the site IS SupraTik's scheduling path (or
 *   its dispatch transport): the one capability's own arming,
 *   ticking, and dispatch surface.
 * - "declared-consumer" — the site uses the scheduling substrate
 *   without creating a schedule of its own, or is the execution
 *   side SupraTik dispatches to. Its `supratikPath` names the
 *   SupraTik surface it rides on, so a consumer can never be
 *   mistaken for a second scheduler.
 * - "removed" — the type or site is gone (kept only for a type
 *   whose removal is itself the disposition; no live site carries
 *   it today).
 *
 * Scan scopes, stated so they are decisions, not omissions:
 * - The SDK-schedule scan counts every line that calls the SDK
 *   schedule surface, in all of `src/` — the same measure as the
 *   C3 creation-path pin (`tests/consolidation_c3_creation_paths.test.ts`),
 *   which stays the count authority for that surface. This register
 *   mirrors its counts, and the gate test cross-checks the two
 *   tables, so a new arming site must be enumerated in both.
 * - The worker-cron scan reads the live cron list from
 *   `wrangler.jsonc` (comments stripped). The two duty crons that
 *   stay commented out per #4112 are recorded in the watchdog
 *   entry's note, not counted as live.
 * - The timer and manual-trigger scans cover server-side `src/`
 *   except `src/client/`: client timers are UI refresh, debounce,
 *   and polling, and client trigger calls are thin wrappers over
 *   the censused server routes — they cannot arm a schedule or
 *   dispatch work, so they are out of this gate's scope by design.
 * - This file itself is excluded from its own scans: it is data
 *   plus assertions — it names the files, it schedules nothing —
 *   the same exclusion the alarm-surface pin gives its register.
 *
 * The seven trigger types (#6861 scope item 4) live in
 * TRIGGER_TYPE_REGISTER below: each type is the SupraTik path, a
 * declared consumer, or removed. No silent eighth type: the type
 * is a closed union and the gate asserts exactly seven entries.
 */

/** One scheduler/trigger/alarm creation mechanism. */
export type SchedulerSiteKind =
  | "sdk-schedule"
  | "worker-cron"
  | "queue-dispatch"
  | "workflow-dispatch"
  | "timer"
  | "manual-trigger";

/** Where a site stands against the one scheduling capability. */
export type SchedulerSiteDisposition = "supratik-path" | "declared-consumer" | "removed";

/** One dispositioned site in the census. */
export interface SchedulerCensusEntry {
  /** Repo-relative file that carries the site (`wrangler.jsonc` for cron entries). */
  file: string;
  kind: SchedulerSiteKind;
  /**
   * Sites of this kind in this file. For the line-scanned kinds
   * (SDK schedule, workflow dispatch, timer, manual trigger) this
   * is the counted line count; for the file-scanned kinds (queue
   * dispatch) it is 1 — the file is the site.
   */
  count: number;
  disposition: SchedulerSiteDisposition;
  /** What schedules work here, in one line. */
  what: string;
  /**
   * Where the SupraTik path lives for this site, or — for a
   * declared consumer — why it is a consumer and which SupraTik
   * surface it rides on. Never empty: an undocumented site is the
   * drift this register exists to stop.
   */
  supratikPath: string;
  /** The cron expression, for worker-cron entries only. */
  expression?: string;
}

/**
 * Every scheduler/trigger/alarm site, dispositioned. Ordered by
 * kind, then by file, so a diff that adds one is visible at a
 * glance.
 */
export const SCHEDULER_CENSUS: readonly SchedulerCensusEntry[] = [
  {
    file: "src/supra/supraexp/hubs/equityhub/fluent/StockScreenerFluentPage.tsx",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Elapsed-seconds ticker while a manual screen runs; UI progress only, cleared on completion, schedules no work (#7838).",
    supratikPath: "Client progress display, not a scheduler: it never starts work.",
  },
  {
    file: "src/supra/supradoc/client/runExport.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Browser download spacing delay between consecutive export downloads so popup blockers do not suppress the second file; moved out of src/client into the SupraDoc client entry in #7800, which brought it inside this census scan.",
    supratikPath:
      "A client-side awaitable delay inside one download action: it starts no work and arms nothing.",
  },
  {
    file: "src/supra/supratik/core/asyncJobsHost.ts",
    kind: "sdk-schedule",
    count: 1,
    disposition: "supratik-path",
    what: "The heartbeat arm plus 9 context binding arrows (onStart reconcile, schedules route, maintenance, async jobs, NLQ ports, tick reflection deps — arming happens in the alarms port, not inline). (moved to asyncJobsHost.ts in SupraTik extraction #7848)",
    supratikPath:
      "SupraTik's host: the heartbeat arm is the one recurring alarm, armed with its stamped system source (#6861 slice 1); the arrows only bind the alarms port.",
  },
  {
    file: "src/supra/supratik/core/agenticLoop.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Agentic-loop duration cap: a one-shot timer that aborts the loop controller when its configured duration is reached. (moved to agenticLoop.ts in SupraTik extraction #7848)",
    supratikPath: "A cap on a running loop, not a scheduler: it ends work, it never starts it.",
  },
  {
    file: "src/supra/supratik/core/approvals.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The trigger-goal method (definition), its two context binding arrows, and the approval-continuation call. (moved to approvals.ts in SupraTik extraction #7848)",
    supratikPath:
      "Run-now through the SupraTik firing path: a manual trigger fires one due goal through the same callback methods the tick uses.",
  },
  {
    file: "src/supra/supratik/core/goalExecution.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The trigger-goal method (definition), its two context binding arrows, and the approval-continuation call. (moved to goalExecution.ts in SupraTik extraction #7848)",
    supratikPath:
      "Run-now through the SupraTik firing path: a manual trigger fires one due goal through the same callback methods the tick uses.",
  },
  {
    file: "src/supra/supratik/doors/a2a.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The trigger-goal method (definition), its two context binding arrows, and the approval-continuation call. (moved to a2a.ts in SupraTik extraction #7848)",
    supratikPath:
      "Run-now through the SupraTik firing path: a manual trigger fires one due goal through the same callback methods the tick uses.",
  },
  {
    file: "src/supra/supratik/doors/nlq.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The trigger-goal method (definition), its two context binding arrows, and the approval-continuation call. (moved to nlq.ts in SupraTik extraction #7848)",
    supratikPath:
      "Run-now through the SupraTik firing path: a manual trigger fires one due goal through the same callback methods the tick uses.",
  },
  {
    file: "src/supra/supratik/ports/host.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The trigger-goal method (definition), its two context binding arrows, and the approval-continuation call. (moved to host.ts in SupraTik extraction #7848)",
    supratikPath:
      "Run-now through the SupraTik firing path: a manual trigger fires one due goal through the same callback methods the tick uses.",
  },
  // --- SDK schedule surface: the one arming surface. ---
  {
    file: "src/actors/cfAgentsAdapter.ts",
    kind: "sdk-schedule",
    count: 2,
    disposition: "supratik-path",
    what: "Actor schedule-port bindings onto the agent SDK schedule methods (delegation, not arming).",
    supratikPath:
      "The actor port's schedule surface; arming flows through the SupraTik creators, never inline here.",
  },
  {
    file: "src/actors/thinkAdapter.ts",
    kind: "sdk-schedule",
    count: 2,
    disposition: "supratik-path",
    what: "PortThink base schedule overrides: the fleet's single arming funnel, delegating to the SDK methods after the state-off enforcement check.",
    supratikPath:
      "The single arming funnel: every Think arming passes this choke point on its way to the SupraTik creators.",
  },
  {
    file: "src/agents/orchestrator.ts",
    kind: "sdk-schedule",
    count: 6,
    disposition: "supratik-path",
    what: "Context binding arrows for the remaining class-owned modules plus the onStart reconcile bindings (arming happens in the alarms port, not inline).",
    supratikPath: "Bindings only; the actual arms go through the SupraTik alarms port.",
  },
  {
    file: "src/supra/supratik/core/goalExecution.ts",
    kind: "sdk-schedule",
    count: 1,
    disposition: "supratik-path",
    what: "The tick reflection binding arrow only (#7838: the heartbeat SDK alarm arm is retired — ensureHeartbeatAlarm cancels and arms nothing; the Worker cron firer over D1 records is the clock).",
    supratikPath:
      "Binding only; the actual arms go through the SupraTik D1 alarms port, fired by the Worker cron.",
  },
  // #7838: src/supra/supratik/core/serviceTriggers.ts is deliberately
  // ABSENT from the sdk-schedule census — its onStart reconcile arms
  // through the D1 alarms port directly, no SDK schedule call site.
  {
    file: "src/supra/supratik/doors/nlq.ts",
    kind: "sdk-schedule",
    count: 2,
    disposition: "supratik-path",
    what: "The heartbeat arm plus 9 context binding arrows (onStart reconcile, schedules route, maintenance, async jobs, NLQ ports, tick reflection deps — arming happens in the alarms port, not inline). (moved to nlq.ts in SupraTik extraction #7848)",
    supratikPath:
      "SupraTik's host: the heartbeat arm is the one recurring alarm, armed with its stamped system source (#6861 slice 1); the arrows only bind the alarms port.",
  },
  {
    file: "src/supra/supratik/doors/request.ts",
    kind: "sdk-schedule",
    count: 3,
    disposition: "supratik-path",
    what: "The heartbeat arm plus 9 context binding arrows (onStart reconcile, schedules route, maintenance, async jobs, NLQ ports, tick reflection deps — arming happens in the alarms port, not inline). (moved to request.ts in SupraTik extraction #7848)",
    supratikPath:
      "SupraTik's host: the heartbeat arm is the one recurring alarm, armed with its stamped system source (#6861 slice 1); the arrows only bind the alarms port.",
  },

  {
    file: "src/agents/nlq/execution.ts",
    kind: "sdk-schedule",
    count: 4,
    disposition: "supratik-path",
    what: "NLQ executor arming via the scheduling port (capability path) or the direct port (fallback); payloads carry the agent stamp.",
    supratikPath:
      "NLQ arms through the SupraTik scheduling port with an agent provenance stamp on every payload.",
  },
  {
    file: "src/supra/supraflo/core/asyncJobs.ts",
    kind: "sdk-schedule",
    count: 3,
    disposition: "supratik-path",
    what: "Async-job substrate arming of the execute callback (submit, recovery, not-before re-arm), each stamped with the system provenance.",
    supratikPath:
      "The async-job substrate arms through the SupraTik scheduler with a stamped source; the substrate itself retires under #5963, not this slice.",
  },
  {
    file: "src/supra/supravia/core/copilotPorts.ts",
    kind: "sdk-schedule",
    count: 2,
    disposition: "supratik-path",
    what: "NLQ scheduling-port bindings onto the agent SDK schedule methods.",
    supratikPath: "Bindings only; the NLQ executor arms through them with a stamped payload.",
  },
  {
    file: "src/supra/supravia/routeDispatch.ts",
    kind: "sdk-schedule",
    count: 7,
    disposition: "supratik-path",
    what: "Dispatcher context binding arrows (delegation contexts; actual arming happens in the route modules, not inline).",
    supratikPath: "Bindings only; the routes arm through the SupraTik alarms port.",
  },
  {
    file: "src/supra/supratik/core/scheduleMaintenance.ts",
    kind: "sdk-schedule",
    count: 2,
    disposition: "supratik-path",
    what: "Strategy-scan baseline arm (payload built by the shared builder, stamped with the system provenance) plus the blank-broker repair re-stamp.",
    supratikPath:
      "The baseline arm is a SupraTik system arm with a named origin; the re-stamp preserves the original creation record.",
  },
  {
    file: "src/server/routes/handlers/etradeBrokerOrders.ts",
    kind: "sdk-schedule",
    count: 1,
    disposition: "supratik-path",
    what: "Order-draft expiry arm (15-minute timer for a previewed draft), stamped with the user provenance for the draft's owner.",
    supratikPath:
      "The one direct SDK arm outside the unified creators; stamped in #6861 slice 1 so its row carries a source.",
  },
  {
    file: "src/supra/supratik/doors/schedulesHandler.ts",
    kind: "sdk-schedule",
    count: 3,
    disposition: "supratik-path",
    what: "The alarms-port arm only (cron/interval/delayed): resume/update re-arm through it; payloads arrive builder-validated.",
    supratikPath:
      "The SupraTik alarms port: the one place a stored schedule is armed onto the SDK scheduler.",
  },
  {
    file: "src/services/agentScheduleCapability.ts",
    kind: "sdk-schedule",
    count: 3,
    disposition: "supratik-path",
    what: "The capability module's alarms-port arm (cron/interval/delayed): resume/update re-arm through it; the create path writes paused records instead of arming.",
    supratikPath:
      "The SupraTik alarms port (capability side): same shape as the routes port, one arming template.",
  },
  {
    file: "src/supra/supraflo/core/jobPipelineEngine.ts",
    kind: "sdk-schedule",
    count: 3,
    disposition: "declared-consumer",
    what: "Job-pipeline stage scheduling registers with the platform schedule host (definition registration plus the stage control plane's schedule operations); the engine never touches the SDK directly.",
    supratikPath:
      "Host-mediated registration: the schedule host arms, the engine only registers — a consumer of the SupraTik scheduling surface, not a second creator.",
  },
  {
    file: "src/supra/supratik/core/tick.ts",
    kind: "sdk-schedule",
    count: 1,
    disposition: "supratik-path",
    what: "Reflection route deps' schedule binding arrow onto the tick host's SDK schedule method (delegation, not arming — the reflection route's schedule leg is satisfied by the host).",
    supratikPath:
      "Bindings only; the tick's riders arm through the SupraTik alarms port, never inline here. Added in #7215, when the reflection rider moved to the direct door.",
  },
  // --- Worker cron triggers: the live cron list. ---
  {
    file: "wrangler.jsonc",
    kind: "worker-cron",
    count: 1,
    disposition: "supratik-path",
    what: "Hourly heartbeat watchdog cron: checks the heartbeat SDK alarm exists and is fresh, re-arms it when missing or stale.",
    supratikPath:
      "The ADR 0030 watchdog entry point (consolidatedCronEntries router, entry point watchdog). The 0 3 renewal and 0 4 retention crons stay commented out per #4112 — not live, not counted.",
    expression: "0 * * * *",
  },
  {
    file: "wrangler.jsonc",
    kind: "worker-cron",
    count: 1,
    disposition: "supratik-path",
    what: "Half-hourly tick cron: the pipeline leg of the tick fires due pipeline schedules from the Worker.",
    supratikPath:
      "The tick entry point (consolidatedCronEntries router, entry point tick), restored by #6796 as the pipeline's only firer.",
    expression: "*/30 * * * *",
  },
  // --- Queue dispatch: the dispatch transport. ---
  {
    file: "src/server.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "The Worker queue entry: batch deliveries arrive here and are handed to the batch handler.",
    supratikPath: "SupraTik's queue front door: the Worker entry that feeds the batch handler.",
  },
  {
    file: "src/server/routes/queue.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "The batch handler plus the consumer wiring: job-pipeline completions, screener-events work, and the tick/cron entry points that call into the host.",
    supratikPath:
      "SupraTik's queue consumer: the one handler every queue batch flows through, including the Worker cron entry points.",
  },
  {
    file: "src/supra/supraque/adapters/cfQueueMessagingAdapter.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "The queue send adapter: the QueuePort implementation that publishes messages onto the queue bindings.",
    supratikPath: "SupraTik's queue producer port: the one send path onto the queues.",
  },
  {
    file: "src/supra/supraque/adapters/createJobPipelineMessaging.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "Job-pipeline messaging composition: wires the queue send adapter to the job-pipeline events queue.",
    supratikPath: "SupraTik's dispatch composition root for the job-pipeline queue.",
  },
  {
    file: "src/supra/supraque/adapters/createMessagingPorts.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "Messaging-ports composition: builds the queue ports the pipeline and screener hosts send through.",
    supratikPath:
      "SupraTik's messaging composition: the ports are built once here and passed down, never constructed inline.",
  },
  {
    file: "src/supra/supraque/core/jobPipelineEventsConsumer.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "Job-pipeline events consumer: extracts completions from queue messages and routes them to the pipeline host.",
    supratikPath:
      "SupraTik's job-pipeline queue consumer (queue job-pipeline-events, with its dead-letter queue).",
  },
  {
    file: "src/supra/supraque/core/screenerEventsConsumer.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "Screener-events consumer: extracts stage work from queue messages for the stage report consumer.",
    supratikPath:
      "SupraTik's screener queue consumer (queues screener-events and screener-events-delivery, each with its dead-letter queue).",
  },
  {
    file: "src/supra/supraflo/adapters/stageQueueTransport.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "supratik-path",
    what: "Stage-queue transport: publishes the analysis-done stage message onto the shared screener-events queue after the canonical report row lands.",
    supratikPath:
      "SupraTik's stage transport: the one publish path for analysis-done stage messages.",
  },
  {
    file: "src/supra/supraflo/core/scheduledTasksPipeline.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Pipeline host door: builds its job-pipeline messaging from the composition root and awaits workflow outcomes.",
    supratikPath:
      "Consumes the SupraTik queue composition; it sends and awaits through the one messaging root, it does not build a queue of its own.",
  },
  {
    file: "src/types.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Environment binding declarations for the queue bindings (types only; no dispatch).",
    supratikPath:
      "Declarations, not dispatch: the Env type names the bindings the SupraTik queue ports bind to.",
  },
  {
    file: "src/supra/supraflo/adapters/jobPipelineWorkflow.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Job-pipeline workflow host: builds its job-pipeline messaging from the composition root for completion routing.",
    supratikPath:
      "Consumes the SupraTik queue composition from the workflow residency; it does not build a queue of its own.",
  },
  {
    file: "src/services/completionTrigger.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "References the job-pipeline events handler by name in a dated RCA comment; dispatches nothing.",
    supratikPath:
      "A comment reference only: the file schedules nothing and sends nothing — accounted for so the marker scan stays total.",
  },
  {
    file: "src/supra/suprapub/doors/managedWebhooks.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Managed webhook route (#7156): builds its SupraQue producer from the job-pipeline messaging composition root for webhook deliveries.",
    supratikPath:
      "Consumes the SupraTik queue composition; it sends through the one messaging root, it does not build a queue of its own.",
  },
  {
    file: "src/supra/supravia/webhookIngress.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Managed webhook ingress (#7156): sends the claim-check delivery envelope through the injected SupraQue producer port; the job-pipeline events consumer owns delivery.",
    supratikPath:
      "Consumes the queue composition through the producer port; it builds no queue of its own.",
  },
  {
    file: "src/server/routes/handlers/dlq.ts",
    kind: "queue-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "DLQ operator routes: replay re-drives a dead-lettered record to its source queue binding, including job-pipeline-events (#7156).",
    supratikPath:
      "An operator replay path over the existing queue bindings; it creates no dispatch of its own.",
  },
  // --- Workflow dispatch: SupraTik dispatches TO the workflow residency. ---
  {
    file: "src/supra/supraflo/core/scheduledTasksPipeline.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Pipeline host door: starts a managed workflow instance and awaits its outcome.",
    supratikPath:
      "SupraTik dispatches the feed job to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/server/routes/handlers/sagaEntry.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Saga entry route: starts a managed saga workflow instance for a cross-domain saga.",
    supratikPath:
      "SupraTik dispatches the saga to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/supra/supraflo/core/discreteJobDispatch.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Discrete-job dispatch: starts a managed workflow instance for a discrete job (including the 07:00 opportunity hunt) and awaits its outcome.",
    supratikPath:
      "SupraTik dispatches the discrete job — the hunt's firing path — to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/supra/supraflo/ports/paymentWorkflowSubmission.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Payment workflow submission: starts a managed payment workflow instance.",
    supratikPath:
      "SupraTik dispatches the payment job to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/supra/supraflo/adapters/cfWorkflowAdapter.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Workflow adapter: delegates its start call to the one start seam (the adapter is the seam's caller, not a second seam).",
    supratikPath: "Delegation to the one start seam: the adapter adds no start path of its own.",
  },
  {
    file: "src/supra/supraflo/adapters/jobPipelineWorkflow.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Job-pipeline workflow host: restarts a managed workflow instance by id.",
    supratikPath:
      "A restart through the one seam's restart operation: re-driving an existing instance, never a new schedule.",
  },
  {
    file: "src/supra/supraflo/ports/legRegistry.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Leg registry: starts a managed workflow instance for a registered leg.",
    supratikPath:
      "SupraTik dispatches the leg to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/supra/supraflo/adapters/optionsWorkflowHost.ts",
    kind: "workflow-dispatch",
    count: 2,
    disposition: "declared-consumer",
    what: "Options workflow host: starts managed workflow instances for the options screen runs it hosts.",
    supratikPath:
      "SupraTik dispatches the screen runs to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/supra/supraflo/adapters/researchWorkflowHost.ts",
    kind: "workflow-dispatch",
    count: 1,
    disposition: "declared-consumer",
    what: "Research workflow host: starts a managed workflow instance for a research run.",
    supratikPath:
      "SupraTik dispatches the research run to the workflow residency through the one start seam; the workflow executes.",
  },
  {
    file: "src/supra/supraflo/adapters/workflowInstanceSeam.ts",
    kind: "workflow-dispatch",
    count: 2,
    disposition: "declared-consumer",
    what: "The one start seam itself: the start and restart definitions every workflow dispatch flows through (the binding create calls live here and nowhere else).",
    supratikPath:
      "The seam SupraTik dispatches through: one start, one restart — a new workflow dispatch adds a caller here, never a second seam.",
  },
  // --- In-process timers: execution and polling, never schedule creation. ---
  {
    file: "src/agents/orchestrator.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Turn-queue drain poll: a 100ms awaitable delay inside the wait-for-pending-turn loop.",
    supratikPath:
      "A sleep inside a drain loop: it waits for turns to finish, it never arms or re-drives work on a cadence.",
  },
  {
    file: "src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Listings fetch retry backoff: an awaitable delay between attempts of the in-flight Nasdaq listings fetch (#7838 census).",
    supratikPath:
      "A backoff inside a fetch: it waits between retries, it never arms or re-drives work on a cadence.",
  },

  {
    file: "src/supra/supraflo/core/scheduledTasksPipeline.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "Workflow-outcome poll sleeps: awaitable delays while awaiting an already-started workflow instance's outcome.",
    supratikPath:
      "Polling for an outcome SupraTik already dispatched: the dispatch is the workflow start, the timer only waits.",
  },
  {
    file: "src/supra/supraflo/core/asyncJobs.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "Per-job execution-deadline abort timer plus the run heartbeat interval while a job executes.",
    supratikPath:
      "A deadline and a heartbeat on work SupraTik already started: neither arms a future run.",
  },
  {
    file: "src/supra/supraflo/core/startupGate.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Startup-gate readiness timeout (#7857): a one-shot timer that bounds how long a readiness request waits for migration -> seeding, answering named 503 STARTUP_GATE_TIMEOUT when it fires.",
    supratikPath:
      "A deadline on an in-flight gate wait: it ends the wait, it never arms or re-drives work on a cadence.",
  },
  {
    file: "src/supra/supravia/core/copilotPorts.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "Injectable sleep defaults: awaitable delays the NLQ ports use when no sleep is injected.",
    supratikPath:
      "Sleep defaults: they pause the current operation, they never schedule a future one.",
  },
  {
    file: "src/supra/suprares/adapters/researchPublish.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Dispatch heartbeat interval: stamps a research task's liveness while its dispatch is in flight.",
    supratikPath: "A heartbeat on an in-flight dispatch: it observes work, it never starts it.",
  },
  {
    file: "src/data/d1RetryPolicy.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Retry backoff sleep: an awaitable delay between database retry attempts.",
    supratikPath:
      "A backoff pause inside a retry: it delays the current attempt, it never schedules a future run.",
  },
  {
    file: "src/data/d1ClaimAdapter.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Claim retry backoff sleep: an awaitable delay between SQLITE_BUSY retry attempts on the D1 claim batch.",
    supratikPath:
      "A backoff pause inside a retry: it delays the current attempt, it never schedules a future run.",
  },
  {
    file: "src/gateway/gatewayPorts.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Request timeout abort: a one-shot timer that aborts the controller when a gateway call exceeds its timeout.",
    supratikPath: "A timeout guard on a live call: it ends work, it never starts it.",
  },
  {
    file: "src/mcps/client/mcpClient.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "Request timeout aborts: one-shot timers that abort the controller when an MCP call exceeds its timeout.",
    supratikPath: "Timeout guards on live calls: they end work, they never start it.",
  },
  {
    file: "src/mcps/public/publicTradingMcp.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Injectable sleep default: an awaitable delay used when no sleep is injected.",
    supratikPath:
      "A sleep default: it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/supra/suprasec/core/throttle/outboundRateLimiter.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Rate-limit wait sleep: an awaitable delay while waiting for outbound capacity.",
    supratikPath:
      "A wait inside a rate limit: it paces the current call, it never schedules a future run.",
  },
  {
    file: "src/services/checkoutPortGuard.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Call timeout race: a one-shot timer that rejects the waiter when a provider call exceeds its timeout.",
    supratikPath: "A timeout guard on a live call: it ends the wait, it never starts work.",
  },
  {
    file: "src/supra/supraflo/core/discreteJobDispatch.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Dispatch settle poll sleep: an awaitable delay while awaiting an already-started discrete-job instance's outcome.",
    supratikPath:
      "Polling for an outcome SupraTik already dispatched: the dispatch is the workflow start, the timer only waits.",
  },
  {
    file: "src/services/durableFibers.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Slice pacing sleep: an awaitable delay between simulated preview slices.",
    supratikPath:
      "A pacing pause inside a preview: it spaces the current work, it never schedules a future run.",
  },
  {
    file: "src/supra/supraflo/core/jobPipelineEngine.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Default sleep: an awaitable delay the engine uses when no sleep is injected.",
    supratikPath:
      "A sleep default: it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/services/marketStream.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Market-stream refresh cycle: a self-rescheduling timeout that runs the next refresh cycle for live market data.",
    supratikPath:
      "The one recurring cycle outside the scheduler: a market-data refresh loop, not a schedule — it re-drives its own refresh, it never arms a schedule row or dispatches a job.",
  },
  {
    file: "src/supra/supradoc/adapters/reportBodyStore.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Sleep helper: an awaitable delay used by the report body store.",
    supratikPath:
      "A sleep helper: it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/services/resilience.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Sleep/backoff helper: an awaitable delay used by the resilience helpers.",
    supratikPath:
      "A sleep helper: it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/services/webFetch.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Fetch timeout abort: a one-shot timer that aborts the fetch controller when it exceeds its timeout.",
    supratikPath: "A timeout guard on a live fetch: it ends work, it never starts it.",
  },
  {
    file: "src/supra/supratap/feed/config/feedJobTimeouts.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "Timer shim plus a feed-job timeout: the injectable timer surface the feed-job timeout config uses.",
    supratikPath:
      "A SupraFlo job timeout config: it bounds a running feed job, it never schedules one.",
  },
  {
    file: "src/trading/optionsScreener.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Retry pause: an awaitable 500ms delay between retries.",
    supratikPath:
      "A retry pause inside a screen: it delays the current attempt, it never schedules a future run.",
  },
  {
    file: "src/trading/platformHistory.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Batch gap sleep: an awaitable delay between history batches.",
    supratikPath:
      "A gap pause inside a history read: it spaces the current work, it never schedules a future run.",
  },
  {
    file: "src/trading/screenerPipeline.ts",
    kind: "timer",
    count: 4,
    disposition: "declared-consumer",
    what: "Batch pause sleeps: awaitable delays between screener pipeline batches.",
    supratikPath:
      "Pacing pauses inside a screen run: they space the current work, they never schedule a future run.",
  },
  {
    file: "src/trading/etrade/client.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "Retry pauses: awaitable delays between provider client retries.",
    supratikPath:
      "Retry pauses inside provider calls: they delay the current attempt, they never schedule a future run.",
  },
  {
    file: "src/supra/supraflo/adapters/optionsWorkflowHost.ts",
    kind: "timer",
    count: 2,
    disposition: "declared-consumer",
    what: "One doc comment naming the injectable sleep idiom plus the sleep default itself: an awaitable delay used when no sleep is injected.",
    supratikPath:
      "A sleep default (plus the comment that documents it): it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/supra/supraflo/adapters/researchWorkflowHost.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Injectable sleep default: an awaitable delay used when no sleep is injected.",
    supratikPath:
      "A sleep default: it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/supra/supraflo/workflows/runGoalScreenViaEngine.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Injectable sleep default: an awaitable delay used when no sleep is injected.",
    supratikPath:
      "A sleep default: it pauses the current operation, it never schedules a future one.",
  },
  {
    file: "src/supra/supraflo/workflows/runStockScreenViaEngine.ts",
    kind: "timer",
    count: 1,
    disposition: "declared-consumer",
    what: "Injectable sleep default: an awaitable delay used when no sleep is injected.",
    supratikPath:
      "A sleep default: it pauses the current operation, it never schedules a future one.",
  },
  // --- Manual triggers: run-now through the callback methods. ---

  {
    file: "src/supra/supratik/doors/scheduledA2aDispatch.ts",
    kind: "manual-trigger",
    count: 2,
    disposition: "declared-consumer",
    what: "The agent-to-agent trigger-goal door declaration plus its dispatch call into the executor.",
    supratikPath:
      "Run-now through the SupraTik executor: the A2A door triggers a goal, it never arms one.",
  },
  {
    file: "src/supra/supratik/core/agentScheduleExecutor.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The executor's trigger-goal call into the host's trigger method.",
    supratikPath:
      "Run-now through the SupraTik executor: the trigger runs the goal's callback now, it never arms a schedule.",
  },
  {
    file: "src/supra/supraflo/core/pipelineGatewayOperations.ts",
    kind: "manual-trigger",
    count: 2,
    disposition: "declared-consumer",
    what: "The mesh-door trigger-goal declaration plus its call into the door.",
    supratikPath:
      "Run-now through the SupraTik mesh door: the door triggers a goal, it never arms one.",
  },
  {
    file: "src/supra/supratik/doors/schedulesHandler.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The single-trigger route's call into the unified trigger (the per-schedule run-now route, plus the bulk run-now route in the same file).",
    supratikPath:
      "Run-now through the SupraTik management service: the routes trigger through the one unified trigger, they never arm.",
  },
  {
    file: "src/services/agentScheduleCapability.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The capability's unified-trigger call (the approve path's run-now of a just-approved schedule).",
    supratikPath:
      "Run-now through the SupraTik management service: the capability triggers through the one unified trigger.",
  },
  {
    file: "src/services/unifiedScheduleManagement.ts",
    kind: "manual-trigger",
    count: 3,
    disposition: "declared-consumer",
    what: "The unified trigger (definition) plus its two callers: the bulk run-now scope trigger and the single-schedule trigger helper.",
    supratikPath:
      "The one unified trigger: every run-now route and door funnels through this implementation.",
  },
  {
    file: "src/supra/supraflo/core/workflowStageSchedule.ts",
    kind: "manual-trigger",
    count: 1,
    disposition: "declared-consumer",
    what: "The stage adapter's unified-trigger call (the paused-trigger path dispatches a stage schedule's own callback).",
    supratikPath:
      "Run-now through the SupraTik management service: the stage trigger dispatches the stage's callback now.",
  },
];

/** One of the seven trigger types (#6861 scope item 4). */
export type TriggerTypeId =
  | "worker-cron"
  | "sdk-alarms"
  | "d1-dispatcher"
  | "queues"
  | "workflows"
  | "timers"
  | "manual-trigger";

/** Where a trigger type stands against the one scheduling capability. */
export type TriggerTypeStatus = "supratik-path" | "declared-consumer" | "removed";

/** One dispositioned trigger type. */
export interface TriggerTypeEntry {
  id: TriggerTypeId;
  status: TriggerTypeStatus;
  /** Repo-relative files that evidence the type. */
  evidence: string[];
  /** The type's standing, in one line. */
  note: string;
}

/**
 * The seven trigger types, each dispositioned — the enforced list
 * #6861 scope item 4 requires. There is no eighth type: the id is
 * a closed union and the gate asserts exactly these seven entries.
 * The `removed` status is unused today (no type has been removed);
 * it exists so a future removal is recorded here, not silently
 * dropped from the list.
 */
export const TRIGGER_TYPE_REGISTER: readonly TriggerTypeEntry[] = [
  {
    id: "worker-cron",
    status: "supratik-path",
    evidence: ["wrangler.jsonc", "src/services/consolidatedCronEntries.ts"],
    note: "The SupraTik path for time: the live hourly watchdog cron and the half-hourly tick cron route through the one cron router; the two duty crons stay off per #4112.",
  },
  {
    id: "sdk-alarms",
    status: "supratik-path",
    evidence: [
      "src/supra/supratik/adapters/workerHost.ts",
      "src/supra/supratik/doors/schedulesHandler.ts",
    ],
    note: "The SupraTik path for firing: the SDK alarms are the live tick driver (the heartbeat alarm is the one recurring alarm) until the phase-2 dispatcher move retires them for Worker crons.",
  },
  {
    id: "d1-dispatcher",
    status: "supratik-path",
    evidence: [
      "src/supra/supratik/adapters/workerHost.ts",
      "src/schedule.ts",
      "src/services/unifiedScheduleManagement.ts",
    ],
    note: "The SupraTik path for due rows: the tick evaluates due D1 schedule rows and dispatches them; the dispatcher moves to the Worker in phase 2.",
  },
  {
    id: "queues",
    status: "supratik-path",
    evidence: [
      "src/server.ts",
      "src/server/routes/queue.ts",
      "src/supra/supraque/adapters/cfQueueMessagingAdapter.ts",
    ],
    note: "The SupraTik path for dispatch transport: queue batches flow through the one batch handler and the queue ports; the job-pipeline and screener queues each have a consumer and a dead-letter queue.",
  },
  {
    id: "workflows",
    status: "declared-consumer",
    evidence: [
      "src/supra/supraflo/adapters/workflowInstanceSeam.ts",
      "src/supra/supraflo/core/discreteJobDispatch.ts",
    ],
    note: "SupraTik dispatches TO the workflow residency: the workflow executes the job SupraTik scheduled (including the 07:00 hunt dispatch); the workflow never schedules.",
  },
  {
    id: "timers",
    status: "declared-consumer",
    evidence: [
      "src/services/marketStream.ts",
      "src/supra/supraflo/core/asyncJobs.ts",
      "src/supra/supraflo/core/discreteJobDispatch.ts",
    ],
    note: "Execution and polling, not schedule creation: the timer census (29 files) dispositions every in-process timer as a consumer — sleeps, timeout guards, heartbeats, polls, and the one market-stream refresh cycle.",
  },
  {
    id: "manual-trigger",
    status: "declared-consumer",
    evidence: [
      "src/supra/supratik/doors/schedulesHandler.ts",
      "src/services/unifiedScheduleManagement.ts",
    ],
    note: "Run-now through the callback methods: the single and bulk trigger routes fire a schedule's own callback now through the one unified trigger; they never arm a schedule.",
  },
];

/** The closed set of trigger-type ids. */
export const TRIGGER_TYPE_IDS: readonly TriggerTypeId[] = [
  "worker-cron",
  "sdk-alarms",
  "d1-dispatcher",
  "queues",
  "workflows",
  "timers",
  "manual-trigger",
];

/** The files the register covers, per kind. */
export function filesOnSchedulerSurface(
  entries: readonly SchedulerCensusEntry[] = SCHEDULER_CENSUS,
): string[] {
  return [...new Set(entries.map((entry) => entry.file))].sort();
}

/**
 * Assert the register's invariants. Refuses loudly rather than
 * guessing: an empty register, a duplicate (file, kind), a
 * non-positive count, an undocumented site, an invalid kind or
 * disposition, a worker-cron entry without its expression, or a
 * trigger-type register that is not exactly the seven types is a
 * defect in the inventory, not a runtime condition.
 */
export function assertSchedulerCensus(
  entries: readonly SchedulerCensusEntry[] = SCHEDULER_CENSUS,
  triggerTypes: readonly TriggerTypeEntry[] = TRIGGER_TYPE_REGISTER,
): void {
  if (entries.length === 0) {
    throw new Error(
      "Scheduler census refused: the register is empty (the scheduling surface is not nothing).",
    );
  }
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry.file.trim()) {
      throw new Error("Scheduler census refused: an entry carries no file.");
    }
    // One entry per file per kind — except worker-cron, where one
    // file (wrangler.jsonc) holds several crons: those are keyed by
    // their expression as well.
    const key =
      entry.kind === "worker-cron"
        ? `${entry.kind} ${entry.file} ${entry.expression ?? ""}`
        : `${entry.kind} ${entry.file}`;
    if (seen.has(key)) {
      throw new Error(
        `Scheduler census refused: duplicate site ${key} (one entry per file per kind).`,
      );
    }
    seen.add(key);
    if (
      entry.kind !== "sdk-schedule" &&
      entry.kind !== "worker-cron" &&
      entry.kind !== "queue-dispatch" &&
      entry.kind !== "workflow-dispatch" &&
      entry.kind !== "timer" &&
      entry.kind !== "manual-trigger"
    ) {
      throw new Error(`Scheduler census refused: ${key} carries an unknown kind.`);
    }
    if (
      entry.disposition !== "supratik-path" &&
      entry.disposition !== "declared-consumer" &&
      entry.disposition !== "removed"
    ) {
      throw new Error(`Scheduler census refused: ${key} carries an unknown disposition.`);
    }
    if (!Number.isInteger(entry.count) || entry.count < 1) {
      throw new Error(`Scheduler census refused: ${key} carries no site count.`);
    }
    if (!entry.what || entry.what.trim().length === 0) {
      throw new Error(
        `Scheduler census refused: ${key} carries no description — an undocumented site is the drift this register prevents.`,
      );
    }
    if (!entry.supratikPath || entry.supratikPath.trim().length === 0) {
      throw new Error(
        `Scheduler census refused: ${key} carries no SupraTik path — a site with no disposition reason is the drift this register prevents.`,
      );
    }
    if (
      entry.kind === "worker-cron" &&
      (typeof entry.expression !== "string" || !entry.expression.trim())
    ) {
      throw new Error(
        `Scheduler census refused: ${key} is a worker-cron entry without its cron expression.`,
      );
    }
  }
  if (triggerTypes.length !== TRIGGER_TYPE_IDS.length) {
    throw new Error(
      `Scheduler census refused: the trigger-type register holds ${triggerTypes.length} types, not the seven — a silent eighth type (or a dropped type) is the drift this register prevents.`,
    );
  }
  const typeSeen = new Set<string>();
  for (const type of triggerTypes) {
    if (!(TRIGGER_TYPE_IDS as readonly string[]).includes(type.id)) {
      throw new Error(
        `Scheduler census refused: trigger type '${type.id}' is not one of the seven.`,
      );
    }
    if (typeSeen.has(type.id)) {
      throw new Error(`Scheduler census refused: duplicate trigger type ${type.id}.`);
    }
    typeSeen.add(type.id);
    if (
      type.status !== "supratik-path" &&
      type.status !== "declared-consumer" &&
      type.status !== "removed"
    ) {
      throw new Error(
        `Scheduler census refused: trigger type ${type.id} carries an unknown status.`,
      );
    }
    if (!type.evidence || type.evidence.length === 0) {
      throw new Error(`Scheduler census refused: trigger type ${type.id} carries no evidence.`);
    }
    if (!type.note || type.note.trim().length === 0) {
      throw new Error(`Scheduler census refused: trigger type ${type.id} carries no note.`);
    }
  }
}
