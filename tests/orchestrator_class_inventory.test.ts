/**
 * Issue #992: the OrchestratorAgent class-body inventory — standing
 * gate for the #992 decomposition of src/supra/supravia/adapters/orchestratorWorkerHost.ts.
 *
 * #359's breakup closed at 2,802 lines; two days of feature work
 * regrew the file to 3,427 lines / 148,783 B (tip 57fedf37) because
 * nothing pinned the class body the way thin_router_inventory pins
 * the route dispatcher. #992 extracted 45 methods into eight modules
 * under src/agents/orchestrator/ (scheduleMaintenance,
 * scheduledCallbacks, nlqPorts, asyncJobs, autopilot, reportDispatch,
 * chatTurnHelpers, httpEntry). Subset 2 then extracted the
 * research-publish cluster into a ninth module (researchPublish),
 * leaving the class at 1,977 lines / 89,925 B: state/lifecycle
 * ownership, the Think lifecycle, ensureTables, the stale-task
 * sweep, autonomousOptionsAnalysis and routeRequest stay in the
 * class; the extracted clusters execute only through thin delegating
 * wrappers + the per-module context builders.
 *
 * This pin fails if:
 *  (a) orchestrator.ts grows beyond the post-refactor budget —
 *      BUDGET_LINES / BUDGET_BYTES below (the measured result plus
 *      ~5% headroom; regrowth like the post-#359 +596 lines trips it
 *      immediately);
 *  (b) execution owned by the extracted modules reappears inline in
 *      the class (the INSERT markers and store constructions below),
 *      or new schedule registrations are added inline instead of in
 *      the extracted modules (the this.schedule / this.scheduleEvery
 *      call-site counts are capped at the post-refactor counts:
 *      routeRequest's contexts, the retained arming sites, and the
 *      context builders' binding arrows);
 *  (c) any delegating wrapper disappears from the class — the SDK
 *      dispatches scheduled callbacks by method name, so every name
 *      below must stay declared on the class;
 *  (d) an extracted module loses the execution marker it owns.
 *
 * Deliberate growth updates this pin in the same change (the #359
 * pin rule); the pin's purpose is that class-body regrowth is never
 * unintentional. The one retained inline construction,
 * `new ScheduledTasksService(` for autonomousOptionsAnalysis (count
 * exactly 1), is deliberate: that method is pinned in place by
 * tests/options_latest_runs.test.ts, whose span pin asserts the
 * class-scope call form `recordOptionsRun(this.ctx.storage…`, which
 * the module-call pattern cannot reproduce. The stale-task sweep
 * pair (sweepStaleLedgerTasks / ensureStaleSweepSchedule) is
 * retained for the same reason: tests/stale-sweep-wiring.test.ts
 * asserts the class-scope form
 * `scheduleEvery(STALE_SWEEP_INTERVAL_SECONDS…`. Both clusters stay
 * until those pins are revisited deliberately in a follow-up slice.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, statSync } from "node:fs";

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");
const ORCH = "agents/orchestrator.ts";

/** Post-refactor budget for orchestrator.ts (result: 1,977 lines / 89,925 B).
 *  Raised deliberately in the same change (the pin rule above):
 *  consolidation C1 (#1201) adds the autonomousGoalScreen delegating
 *  wrapper + its creatable/account-scoped list entries — measured
 *  95,030 B after the addition; budget keeps ~270 B headroom.
 *  Consolidation C3 (#1277) adds the POST /jobs/:id/retry route in
 *  onRequest + the retryAsyncJob delegating wrapper (execution in
 *  orchestrator/asyncJobs.ts) and one stageChain field on the
 *  autonomousMarketScreen wrapper — measured 2,079 lines / 96,028 B
 *  after the addition; budget keeps similar headroom.
 *  Channel consolidation (#1262) adds channel wireup — measured
 *  2,079 lines / 97,953 B; budget keeps ~350 B headroom.
 *  R2 knowledge corpus S1 (#1169, supersedes PR #1510) adds the
 *  knowledgeCorpus delegating wrapper + its import — measured
 *  2,109 lines / 97,520 B after the addition (main alone, with
 *  #1495's presets, already sat at 2,093 lines); budget keeps
 *  similar headroom. This is the documented deliberate-growth
 *  update, not a weakened assertion: the pin still fails on any
 *  further unintentional regrowth.
 *  Service-path blob capture (#1661) adds two getStorage
 *  delegating accessors + comments — measured 2,124 lines /
 *  98,517 B after the addition on the pre-merge tree.
 *  Slice 2 shard jobs projection (#1676) adds the
 *  reconcileShardJobProjection delegating wrapper + its import
 *  (execution in orchestrator/shardJobReconcile.ts) — measured
 *  2,125 lines / 98,706 B after the addition (main alone already
 *  sat at 2,120 lines / 98,291 B, 9 B of headroom); budget keeps
 *  similar headroom.
 *  Feed seam (#1236) adds one binding arrow, submitAsyncJob, on
 *  the schedules route context for the feed-snapshot route (the
 *  class itself gains no logic) — combined tree measured
 *  2,126 lines / 98,774 B; BUDGET_LINES keeps #1676's 2130 and
 *  BUDGET_BYTES keeps the slice's 103_300 (measured 98_359 +
 *  ~5% headroom at slice time, the pin's convention).
 *  Slice 3 audit + reports projection (#1688) adds the
 *  seedCanonicalReports delegating wrapper + its import
 *  (execution in orchestrator/canonicalReportSeed.ts) —
 *  measured 2,143 lines / 99,642 B after the addition on the
 *  pre-#1236 tree; budget lines rise to 2150 and bytes keep
 *  Combined #1661 merge tree measured 2,148 lines / 99,936 B;
 *  budget lines keep 2150 and bytes keep 103_300, which still
 *  cover the combined tree.
 *  Knowledge + memory unification (#1723, parent #1717 slice (c))
 *  passes Worker env into the memory route call site (MEMORY_READ_MODE
 *  env level on GET /memory) — measured 2,152 lines / 100,195 B
 *  after the addition; budget lines rise to 2160, bytes keep
 *  103_300, which still cover the tree.
 *  Screener workflows (#1737) add the two PUBLIC workflow
 *  doors (recordWorkflowScreenReport +
 *  deliverWorkflowScreenOutcome) + their doc comment —
 *  measured 2,192 lines / 101,411 B on the rebased tree;
 *  budget lines rise to 2200, bytes keep 103_300.
 *  Async jobs systems unification (#1724, parent #1717 slice (d))
 *  adds the DO-entry delivery + list-envelope resolution to onRequest
 *  (HTTP_DELIVERY_MODE queue decision, JOB_LIST_ENVELOPE list branch,
 *  scoped-carrier fields, /mcp route wiring) — measured 2,278 lines
 *  / 105,064 B after the addition on the tree rebased onto #1737;
 *  budget lines rise to 2280 and bytes rise to 109_100, which still
 *  cover the tree.
 *  Agents SDK actors (#1738) migrate Orchestrator/Research/Trading
 *  from Think to Agent<Env> behind the actor port: the actor
 *  session/turn/runner wiring (getActorSession, createActorTurnRunner,
 *  getMessages/addMessages, waitUntilStable poll, abort/reset/clear
 *  for the memory-reset route, turnEpoch) + comment updates —
 *  measured on the pre-rebase tree 2,315 lines / 106,258 B; the
 *  combined tree with #1724/#1725 measures 2,401 lines /
 *  109,911 B, so budget lines rise to 2410 and bytes to 110_500.
 *  AI Gateway (#1741) wires the actor turn through the gateway
 *  port (two imports + gateway/modelTurn selection in
 *  createActorTurnRunner; the turn execution itself lives in
 *  src/gateway/, the class gains no logic) — measured 2,411
 *  lines / 110,562 B on the rebased tree, so budget lines rise
 *  to 2420 and bytes to 111_200.
 *  Observability (#1743) wires the actor turn's gateway emit
 *  to the stream sink (two imports + emit closure in
 *  createActorTurnRunner; the stream lives in src/observability/,
 *  the class gains no logic) — measured 2,420 lines / 111,043 B
 *  on the rebased tree, so budget lines rise to 2430 and bytes
 *  to 112_000.
 *  REST-REST twins (#1733, parent #1717 slice (m)) passes
 *  env into the audit-routes call (one line, the AUDIT_WRITE_MODE
 *  global-env level; the switch itself lives in
 *  src/config/restTwinsModes.ts, the class gains no logic) —
 *  measured 2,431 lines / 111,643 B after the addition, so
 *  budget lines rise to 2440 and bytes keep 112_000.
 *  Payments re-scope (#1735, parent #1717 slice (o)) adds the
 *  scopedPaymentsFlowModes carrier field + its import + the
 *  payments-routes call-site passthrough (the switch itself lives
 *  in src/config/paymentsFlowModes.ts, the class gains no logic) —
 *  measured 2,447 lines / 112,495 B after the addition, so
 *  budget lines rise to 2450 and bytes rise to 113_000.
 *  Think fleet (#1952, tracker #1951) migrates the class from
 *  Agent to PortThink: the Think turn facet + epoch-gated wrapper,
 *  the port* domain-hook renames (PortThink owns the
 *  Think-signature names), the port-transcript accessor renames
 *  (Think owns getMessages/addMessages/runTurn), and the dual-store
 *  clear — measured 2,507 lines / 115,690 B after the migration,
 *  so budget lines rise to 2520 and bytes rise to 116_500.
 *  Goal Screen workflow submission (#1996, #1972 slice 1) adds
 *  the two PUBLIC goal doors (recordWorkflowGoalScreenReport +
 *  deliverWorkflowGoalScreenOutcome) + their imports
 *  (execution in orchestrator/goalScreenDispatch.ts) — measured
 *  2,547 lines / 116,920 B after the addition, so budget lines
 *  rise to 2560 and bytes rise to 117_500.
 *  Live PaymentWorkflow assurance (#2059) mounts the new route
 *  module (one import + one call site between the payments and
 *  agentic-payments handlers; the route logic itself lives in
 *  routes/paymentAssuranceLive.ts, the class gains no logic) —
 *  measured 2,571 lines / 117,949 B after the addition, so
 *  budget lines rise to 2580 and bytes rise to 118_500.
 *  A2A door (#2223 slice 1) adds the thin handleA2A delegating
 *  method + its import (execution in
 *  orchestrator/a2aDispatch.ts; the class gains no logic beyond
 *  wiring its storage/audit/session and NLQ ports into the
 *  dispatch) — measured 2,608 lines / 119,919 B after the
 *  addition, so budget lines rise to 2620 and bytes rise
 *  to 120_500.
 *  Data foundation step 1 (#2303, #1976 step 1) wires the
 *  data-provider ports into the class (two adapter type imports
 *  + the lazy dataProviderPorts() accessor building the provider
 *  config/capture ports from env, passed into the data-provider
 *  routes; execution in src/data/) — at budget on its build
 *  base, but main's #2280 retention/resource work (ORM execQuery
 *  cursor measurement to the resource sink) regrew the class in
 *  the same window — measured 2,631 lines / 121,082 B on the
 *  merged tree, so budget lines rise to 2640 and bytes rise
 *  to 121_700.
 *  Agent Mesh S3 (#2327) makes the research-stub helper fail
 *  closed on a missing identity (the getResearchExecutor guard +
 *  its comment; no new logic surface) — measured 2,646 lines /
 *  121,915 B on the merged tree (over #2303's step-1 wiring),
 *  so budget lines rise to 2660 and bytes rise to 122_500.
 *  Agent Mesh S5 (#2341) adds one field to the chat-turn helpers
 *  context — the turnUserLogin resolver the mesh doors read their
 *  acting identity through (the door logic itself lives in
 *  orchestrator/meshDoors.ts; the class gains no logic) —
 *  measured 2,650 lines / 122,177 B on the branch tree, so the
 *  budgets keep 2660 / 122_500, which still cover the tree.
 *  Agent Mesh S8 (#2369) adds two fields to the NLQ ports
 *  context — env + ensureTables, which the chat screen's
 *  workflow start and mas_reports read-back read through
 *  orchestrator/nlqPorts.ts (the class gains no logic) —
 *  measured 2,654 lines / 122,537 B on the branch tree, so
 *  budget bytes rise to 122_700; lines keep 2660.
 *  Service-user provisioning (#2331 slice 1) wires the new route
 *  module (one import + one call site after the maintenance
 *  delegation; the route logic itself lives in
 *  routes/serviceUser.ts, the class gains no logic) — measured
 *  2,663 lines / 123,052 B on the branch tree, so budget lines
 *  rise to 2670 and bytes rise to 123_200.
 *  Agent Mesh S15 (#2421) restores the class's handleA2A wiring
 *  (one import + the thin delegation to
 *  orchestrator/a2aDispatch.ts, which #2178 left caller-less;
 *  the dispatch logic itself lives in that module, the class
 *  gains no new logic surface) — measured 2,641 lines /
 *  123,727 B on the branch tree, so budget bytes rise to
 *  123_900; lines keep 2670.
 *  Agent Mesh S17 (#2428) adds the turn's mesh-trace mint (two
 *  imports + the turnTraceparent() lazy mint on the turn stash
 *  + one resolver line in each of chatTurnHelpersContext and
 *  nlqPortsContext; the recording/assembly logic lives in
 *  data/createMeshTracePorts.ts + observability/meshTrace.ts,
 *  the class gains no logic surface) — measured 2,693 lines /
 *  125,930 B on the branch tree, so budget lines rise to 2700
 *  and bytes rise to 126_100.
 *  Issue #2457 adds the admin tenant-queue delegation (import +
 *  onRequest early branch + routeRequest delegation, no logic in
 *  the class) — measured 2,714 lines / 127,049 B, so budget lines
 *  rise to 2725 and bytes rise to 127_250.
 *  Issue #2482 adds the broker environment selection resolution
 *  (import + dispatcher binding + writeSetting on both broker
 *  contexts) — measured 2,726 lines / 127,725 B, so budget lines
 *  rise to 2735 and bytes rise to 128_250.
 *  Issue #2489 adds the KV wipe delegation (import + onRequest
 *  early branch + routeRequest delegation, no logic in the class)
 *  — measured 2745 lines / 128577 B, so budget lines rise to
 *  2760 and bytes rise to 129_250.
 *  Issue #2530 adds the screener-interpretation audit door
 *  (recordWorkflowScreenInterpretationAudit — one recordAudit
 *  delegation, no logic in the class).
 *  Issue #2496 wires the SDK-provided MCP client consumption
 *  (one import + the waitForMcpConnections field + the
 *  ensureMeshMcpDiscovery delegation + the onStart/portBeforeTurn
 *  call sites + the CHAT_NLQ_MODE gate composition; the client
 *  logic itself lives in orchestrator/meshMcpClient.ts, the
 *  class gains no logic surface) — measured 2,868 lines /
 *  137,257 B on the rebased tree, so budget lines rise to 2885
 *  and bytes rise to 138_000.
 *  Durable turn submissions (#2566) rewire the chat-turn driver
 *  onto Think's submission queue (the submission logic itself
 *  lives in orchestrator/durableTurnSubmission.ts in the #992
 *  extraction pattern; the class gains the context builder, the
 *  two thin delegating halves, the submittedTurnRoutes /
 *  activeSubmittedTurn fields, the portBeforeTurn metadata
 *  adoption, and the abortAllRequests cancellation) — measured
 *  3,000 lines / 141,512 B recomposed onto current main (the
 *  slice's +132 lines / +7,123 B delta over its original base
 *  applied exactly onto the current main tip), so budget lines
 *  rise to 3010 and bytes rise to 142_400.
 *  Provider/broker slice 1 (#2594) adds the broker gate delegation
 *  handleBrokerGateRoutes (+14 lines / +743 B), measured 3,014 lines /
 *  142,255 B; budget lines rise to 3025.
 *  Issue #2567 wires the stuck-running alert delivery into the
 *  async-jobs context (notifyStuckRun — a postSlackText delivery
 *  + outcome audit, no detection logic in the class) — measured
 *  3,037 lines / 143,658 B recomposed onto current main (the
 *  slice's +23 lines / +1,403 B delta over its original base
 *  applied onto the #2594-landed tip), so budget lines rise to
 *  3050 and bytes rise to 144_500.
 *  Issue #2693 (#2494 Think adoption, screener slice 1) adds the
 *  observe-only getScheduledTasks override + its context builder
 *  (declaration and occurrence recording live in
 *  orchestrator/scheduledTasksObserve.ts; the class gains no
 *  dispatch logic) — measured 3,056 lines / 144,599 B on the
 *  branch tree, so budget lines rise to 3070 and bytes rise
 *  to 145_500.
 *  Issue #2681 adds the migration delegation + context
 *  pass-through in routeRequest (the class gains no logic);
 *  budgets re-measured on the merged tree: 3,084 lines /
 *  146,284 B, so lines rise to 3090 and bytes rise to 146_500.
 *  Issue #2705 adds the getSkills framework override (one
 *  import + the thin delegation; the source and the pack live
 *  in orchestrator/skillPacks.ts, the class gains no logic) —
 *  measured 3,101 lines / 147,123 B on the branch tree, so
 *  budget lines rise to 3110 and bytes rise to 147_500.
 *  Provider/broker slice 2 (#2598) adds the options feed gate
 *  delegation handleOptionsProviderGateRoutes, re-measured on
 *  the merged tree: 3,116 lines / 148,016 B, so budget lines
 *  rise to 3120 and bytes rise to 148_500.
 *  Replay #2863 adds criteria/patternRef/presetRef fields to the
 *  persistScreenerReport wrapper — measured 3,123 lines / 148,501 B,
 *  so budget lines rise to 3135 and bytes rise to 149_500.
 *  Unified Jobs UI (#2964) widens the four creatable schedule
 *  callback methods to accept the SDK's schedule argument and
 *  record each firing via scheduleCallbackRunRecords (the
 *  recording logic itself lives in
 *  orchestrator/scheduleCallbackRunRecords.ts; the class gains
 *  only wiring) — measured 3,187 lines / 152,444 B on the
 *  branch tree, so budget lines rise to 3190 and bytes rise
 *  to 153_000.
 *  Issue #2373 slice C (#3057) adds scheduleKind +
 *  authorizedAtSubmission to the autonomousMarketScreen and
 *  autonomousGoalScreen payload types (the payment decision
 *  itself lives in src/services/scheduledTasks.ts; the class
 *  gains no logic) — measured 3,198 lines / 153,161 B on the
 *  combined tree, so budget lines rise to 3210 and bytes rise
 *  to 153_500.
 *  Issue #2220 adds the platform-users import + delegation block
 *  (after the agentic-payments delegation, no other orchestrator
 *  logic changed) — measured 3,209 lines / 153,727 B after the
 *  addition; budget lines rise to 3220 and bytes rise to
 *  154_100, keeping similar headroom.
 *  Issue #2222 (v2 rebuild stacking #3109 + #3101) adds the
 *  platform-account import + delegation block after the
 *  platform-users block (after the agentic-payments delegation;
 *  no other orchestrator logic changed) — measured 3,220 lines /
 *  154,371 B on the stacked tree, so budget lines rise to 3230
 *  and bytes rise to 154_800, keeping similar headroom.
 *  Issue #2222 (v3 rebuild stacking users + tenant + account)
 *  reorders the tenant block before the account block and
 *  re-measures: 3,227 lines / 154,701 B on the stacked tree,
 *  within the 3230 / 154_800 budget, so no bump is needed.
 *  Issue #3153 adds the delegations import + delegation block
 *  (after the service-user delegation, no other orchestrator
 *  logic changed) — measured 3,238 lines / 155,218 B after the
 *  addition; budget lines rise to 3250 and bytes rise to
 *  155_800, keeping similar headroom.
 *  Issue #3169 (program #2218) adds the channel-admin
 *  delegation block (import + dispatch after the account
 *  block) — measured 3,239 lines / 155,343 B on the stacked
 *  tree, so budget lines rise to 3250 and bytes rise to
 *  155_800, keeping similar headroom.
 *  Merged #3153 + #3169 tree measures 3,253 lines / 156,154 B,
 *  so budget lines rise to 3270 and bytes rise to 156_800,
 *  keeping similar headroom.
 *  Q7 #3156 adds the audit-policy-port wiring (import +
 *  auditPolicyPortPromise/auditPolicyPort() + context entry) —
 *  measured 3,272 lines / 156,989 B on the stacked tree, so
 *  budget lines rise to 3290 and bytes rise to 157_600,
 *  keeping similar headroom.
 *  Bot merge of main adds the #3089 broker-routed order
 *  endpoints block (+25 lines) — measured 3,297 lines /
 *  158,614 B, so budget lines rise to 3310 and bytes rise
 *  to 159_200, keeping similar headroom.
 *  #5052 (triggered dispatch mode) adds the JobRunTrigger
 *  import (+1 line) and the #5157 merge adds the
 *  schedule-watchdog async context (+2 lines) — measured
 *  3,311 lines / 151,083 B on the merged tree, so budget
 *  lines rise to 3325, keeping similar headroom. Bytes
 *  unchanged — measured well under the 159,200 budget.
 *  #4438 adds the delivery-claims door methods (import
 *  block + tryClaimDelivery/wasClaimedDelivery/
 *  releaseDeliveryClaim + deliveryClaimsDoor(), +43 lines)
 *  — measured 3,364 lines / 153,639 B on the merged tree,
 *  so budget lines rise to 3380, keeping similar headroom.
 *  Bytes unchanged — measured well under the 159,200 budget.
 *  #4238 (IV history collection as a unified-store record)
 *  adds the ensureIvHistoryCollectionRecord delegating
 *  wrapper + its import and the onStart adoption call
 *  (execution in orchestrator/scheduleMaintenance.ts) —
 *  measured 3,374 lines / 154,253 B after the addition;
 *  budget lines stay 3380, keeping similar headroom.
 *  #4242 (sweeps + watchdog as unified-store records) wraps
 *  the two sweep methods in the #3394 recorder (import +
 *  two wrapper methods + the unrecorded-body rename) —
 *  measured 3,418 lines / 156,852 B after the addition, so
 *  budget lines rise to 3435, keeping similar headroom.
 *  Bytes unchanged — measured well under the 159,200 budget.
 *  #4186 (the NLQ-armed reminder callback) wraps the
 *  sendScheduledReminder method in the #3394 recorder (the
 *  recordScheduleCallbackRun wrapper + its doc comment,
 *  mirroring the #3788/#3310/#4242 internal-callback wrappers;
 *  the recording logic itself lives in
 *  orchestrator/scheduleCallbackRunRecords.ts, the class gains
 *  only wiring) — measured 3,437 lines / 157,863 B after the
 *  addition, so budget lines rise to 3450, keeping similar
 *  headroom. Bytes unchanged — measured well under the 159,200
 *  budget.
 *  #3185 (bridge slice, PR #5935) moves the five usage-events
 *  doors + the maintenance prune leg out of orchestrator.ts into
 *  orchestrator/usageEventsDoors.ts (thin wrappers left inline,
 *  per the #992 pattern) — measured 3,449 lines / 159,461 B after
 *  the extraction, so budget lines rise to 3500 and bytes rise to
 *  159_500, keeping similar headroom. The raise is the owner's
 *  explicit decision 2026-11-20 (option (b)): the bridge adds the
 *  #3185 tenant-mirror integration (migration 0077, reconcile
 *  sweep, retention/DSAR) and main already had only 11 lines /
 *  1,061 bytes of headroom — a deliberate raise to measured +
 *  headroom, not drift.
 *  #5890 (one row per job, #3121 program) adds the
 *  pruneSupersededDeclaredTaskAlarms wrapper + its import and
 *  the three ensure-guard rewrites (fail-closed list +
 *  planGuardAlarm + surplus cancel; the pure helpers
 *  planGuardAlarm / supersededDeclaredTaskAlarmIds already live
 *  in src/services/unifiedScheduleManagement.ts, the class gains
 *  only call-site logic + the one prune wrapper) — measured
 *  3,560 lines / 163,471 B on the branch tree (main alone sat at
 *  3,449 lines / 159,393 B, 107 B under the byte budget, so any
 *  growth tripped it; CI shard 4/4 failed on this pin only,
 *  PR #6013 head 60e4351e). Budget lines rise to 3740 and bytes
 *  rise to 171_700 — measured + ~5% headroom, the pin's
 *  convention — so the pin still fails on any further
 *  unintentional regrowth.
 *  #5100 (F3 of #5094) enforces the bound account at execution:
 *  the fire-time enforceScheduleBinding guard (one private
 *  method) + its four schedule-callback call sites, the
 *  scheduleMaintenanceContext env carrier, and the copilot
 *  turn-start binding resolution in portBeforeTurn — measured
 *  3,843 lines / 176,028 B on the branch tree. Budget lines rise
 *  to 4040 and bytes rise to 184_900 — measured + ~5% headroom,
 *  the pin's convention — so the pin still fails on any further
 *  unintentional regrowth.
 *  #6100 (attribution envelope) stamps the boundary in recordAudit
 *  (the envelope resolve + authorisation override parameter + the
 *  three call-site passthroughs; the stamping itself lives in
 *  src/supra/suprasec/core/audit/attributionEnvelope.ts) — measured 4,029 lines /
 *  185,038 B on the rebased tree after the two added comments were
 *  tightened, so budget bytes rise to 185_400, keeping ~360 B
 *  headroom. Lines keep 4040 (measured 4,029).
 *  #6006 (outcome fold) wires the job_outcomes claim-check into
 *  projectQueuedRunLedger and the fold into recordFeedJobOutcome
 *  (the projection itself lives in
 *  src/services/runLedgerProjectionHooks.ts) — measured 4,064
 *  lines / 186,709 B on the rebased tree, so budget lines rise to
 *  4070 and bytes rise to 187_300 (~590 B headroom).
 *  #6101 (D1-first run ledger) DELETES projectQueuedRunLedger and
 *  reconcileRunLedgerProjection, with runLedgerProjectionHooks.ts,
 *  runLedgerProjectionPosting.ts, runLedgerProjection.ts and the
 *  runLedgerQueueTransport — the D1 writer
 *  (D1JobRunRecordStore.foldJobOutcome via recordLedgerRunD1) is
 *  the only ledger write left, and recordFeedJobOutcome folds
 *  through it. The deletion pin below asserts the RPCs stay
 *  deleted; they are never re-added to the expectations. The
 *  #6006 budget entry above is history, not a live expectation.
 *  #5160 (IDP profile) adds the two thin get/setIdpProfileConfig
 *  delegating wrappers + their imports (execution in
 *  orchestrator/idpProfileConfig.ts; the class gains no logic) —
 *  measured 4,078 lines / 187,445 B on the rebased tree, so
 *  budget lines rise to 4080 and bytes rise to 187_900.
 *  #5976 (one OODA configuration) adds the thin researchConfigForMcp
 *  delegating wrapper + its import (execution in
 *  orchestrator/researchConfigDoor.ts; the class gains no logic) —
 *  measured 4,084 lines / 187,876 B on the rebased tree, so budget
 *  lines rise to 4090 and bytes rise to 188_400, which keeps headroom
 *  for the next delegating wrapper rather than a 24 B margin.
 *  #6482 (runaway alarm loop stop) adds the runPipelineJobSchedule
 *  recordScheduleCallbackRun wrapper + the alarms-port resolveFloor
 *  wiring + env pass-throughs (the floor itself lives in
 *  src/supra/supratik/config/scheduleFrequencyFloor.ts; the class gains no logic) —
 *  measured 4,112 lines / 189,365 B on the rebased tree, so budget
 *  lines rise to 4120 and bytes rise to 189_900, which keeps headroom
 *  for the next delegating wrapper rather than a 35 B margin.
 *  #6102 (mas_events D1 replacement) makes recordAudit async via the
 *  audit event port + the waitUntil fire-and-forget in audit() —
 *  measured 4,125 lines / 190,149 B on the rebased tree, so budget
 *  lines rise to 4140 and bytes rise to 190_700.
 *  #6503 (no-derived consolidation) moves the executor-deps build to
 *  the extracted module (agentScheduleExecutor.ts, D1 store +
 *  start-paused wiring) and retires the scheduled-tick route —
 *  measured 4,140 lines / 191,508 B on the rebased tree, so budget
 *  lines rise to 4150 and bytes rise to 192_000, which keeps headroom
 *  for the next delegating wrapper.
 *  #3122 (agentic loop safeguards, landed on main after the #6503
 *  rebase) adds the loop state + turn queue + run-ID mint to the
 *  class — measured 4,160 lines / 192,343 B on the rebased tree, so
 *  budget lines rise to 4170 and bytes rise to 192_900.
 *  #6554 (F1, merge async_jobs into the engine as its async
 *  capability) adds the async-capability engine accessor + the engine
 *  wiring to orchestrator.ts — measured 4,198 lines / 194,066 B on
 *  the rebased tree, so budget lines rise to 4198 and bytes rise to
 *  194_600.
 *  #6101 (run-ledger D1 consolidation) shrinks the class across its
 *  steps — projector hooks, outcome folds, and (step 8) the
 *  seedCanonicalReports delegating wrapper + its import, the seed
 *  retired — measured 4,039 lines / 186,885 B on the rebased tree;
 *  budget keeps 4198 and 194_600 (a shrink needs no budget change).
 *  #7577 (g) deletes the settings RPC wrappers (seedGovernanceHalt,
 *  get/setIdpProfileConfig, get/setReportDispatchHitl) — measured
 *  4,127 lines / 194,387 B; budget unchanged. readSettingRaw/
 *  writeSetting stay for the named-exception families only. */
const BUDGET_LINES = 4198;
const BUDGET_BYTES = 194_600;

const count = (haystack: string, needle: string) =>
  haystack.split(needle).length - 1;

const DELEGATED_METHODS = [
  // scheduleMaintenance
  "getScreenerExecutionContext",
  "migrateLegacyScreenSchedules",
  "removeUnownedBaselineSchedules",
  "ensureStrategyScanSchedule",
  // Issue #3121 #4238 — the IV collection record adoption wrapper.
  "ensureIvHistoryCollectionRecord",
  // scheduledCallbacks
  "autoRenewETradeTokens",
  "autonomousMarketScreen",
  "autonomousStrategyDiscovery",
  "collectIvHistory",
  "expireStaleOrderDraft",
  "sendScheduledReminder",
  // nlqPorts
  "nlqSchedulingPort",
  "copilotStockScreenPort",
  // asyncJobs
  "submitAsyncJob",
  "recoverQueuedAsyncJobs",
  "getAsyncJob",
  "listAsyncJobs",
  "executeAsyncJob",
  // Issue #3784: the stale-async-job sweep callback — execution in
  // orchestrator/asyncJobs.ts (sweepStaleAsyncJobs), armed from
  // onStart beside the #618 ledger sweep.
  "sweepStaleAsyncJobs",
  // autopilot: wrappers deleted #7979 — policy is the service
  // src/services/autopilotPolicy.ts, consumed directly by Worker
  // route dispatch / SupraTik evaluation; no class delegation remains.
  // reportDispatch
  "readSettingRaw",
  "writeSetting",
  "createReportConfirmation",
  "storeResearchReportCanonicalAsync",
  "confirmationDeliveryMeta",
  "deliverStoredReportEmail",
  "deliverStoredReportWebhook",
  "persistScreenerReportCanonical",
  "sendReportEmail",
  "sendReportWebhook",
  // chatTurnHelpers
  "extractMessageText",
  "createTurnTools",
  "deriveTurn",
  "assembleGrounding",
  // httpEntry
  "logChatActivity",
  "enqueueHttpRequest",
  // researchPublish
  "runResearchAndPublish",
  "deliverResearchReport",
  "sendResearchSummaryEmail",
];

describe("orchestrator class inventory (#992 standing gate)", () => {
  it("keeps orchestrator.ts within the post-refactor size budget", () => {
    const text = src(ORCH);
    const lineCount =
      text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    expect(lineCount).toBeLessThanOrEqual(BUDGET_LINES);
    const byteCount = Buffer.byteLength(text.replace(/\r\n/g, "\n"), "utf8");
    expect(byteCount).toBeLessThanOrEqual(BUDGET_BYTES);
  });

  it("keeps extracted execution out of the class body", () => {
    const text = src(ORCH);
    for (const marker of [
      "INSERT INTO mas_async_jobs",
      "INSERT INTO mas_policy_verdicts",
      "INSERT INTO mas_report_confirmations",
      "INSERT INTO mas_autopilot",
      "INSERT INTO mas_settings",
      "new SqlDiscoveryRunStore(",
      "new SqlIvHistoryStore(",
    ]) {
      expect(count(text, marker), marker).toBe(0);
    }
    // Deliberate retention: autonomousOptionsAnalysis only (see header).
    expect(count(text, "new ScheduledTasksService(")).toBe(0); // #8628: options core moved to scheduledCallbacks module
  });

  it("keeps the deleted #6101 run-ledger projection RPCs deleted", () => {
    // Issue #6101 — projectQueuedRunLedger and
    // reconcileRunLedgerProjection are deleted by design (with
    // runLedgerProjectionHooks.ts, runLedgerProjectionPosting.ts,
    // runLedgerProjection.ts and the runLedgerQueueTransport):
    // the D1 writer is the only ledger write left. They must not
    // be re-added to the class or to this inventory's expectations.
    const text = src(ORCH);
    for (const marker of [
      "projectQueuedRunLedger",
      "reconcileRunLedgerProjection",
      "runLedgerProjectionHooks",
      "runLedgerProjectionPosting",
      "runLedgerProjection",
      "runLedgerQueueTransport",
      "runLedgerReconcile",
    ]) {
      expect(count(text, marker), marker).toBe(0);
    }
    // The fold itself survives, now D1-direct: recordFeedJobOutcome
    // still folds outcomes, without any projection RPC.
    expect(text).toContain("recordFeedJobOutcome");
  });

  it("caps inline schedule registrations at the post-refactor counts", () => {
    const text = src(ORCH);
    // Bumped 6 -> 7 / 3 -> 4 for issue #2681: the migration context
    // binds schedule/scheduleEvery as pass-throughs; the re-arm itself
    // lives in routes/orchestratorMigration.ts, not inline.
    // Bumped 7 -> 8 for issue #3089 (via main merge): the
    // broker-routed order context binds schedule as a pass-through
    // arrow in the same pattern; no inline registration added.
    expect(count(text, "this.schedule(")).toBeLessThanOrEqual(8);
    expect(count(text, "this.scheduleEvery(")).toBeLessThanOrEqual(4);
  });

  it("keeps every delegated method declared on the class", () => {
    const text = src(ORCH);
    for (const name of DELEGATED_METHODS) {
      const declared = new RegExp(
        `^  (private )?(async )?${name}\\(`,
        "m",
      ).test(text);
      expect(declared, name).toBe(true);
    }
  });

  it("keeps the extracted modules present with their execution markers", () => {
    // #2388 exception (owner-authorized 2026-10-30, #2331 comment
    // 6515869065): asyncJobs.ts serves its table through the
    // async-job ports (createAsyncJobPorts) instead of holding the
    // INSERT statements — the same ports pattern as the #2359 pin
    // updates below; the statements live in
    // src/data/d1AsyncJobAdapter.ts. This is an exception
    // change to a #992 shared-gate expectation, not slice work.
    expect(src("supra/supraflo/core/asyncJobs.ts")).toContain(
      "createAsyncJobPorts",
    );
    // #2359 (#1976 step 4d) pin update: the extracted modules
    // now serve their tables through the data layer's
    // orchestrator-table ports instead of holding the INSERT
    // statements — the markers' intent (these modules own
    // their tables' composition for the class) is unchanged;
    // the statements moved behind the ports (same pattern as
    // the #2358 update above).
    // #7223 pin update: autopilot.ts now composes through the
    // D1-first autopilot root (createAutopilotPorts) instead of
    // the DO-only family root — the marker's intent is unchanged;
    // the composition moved to the D1 home's root.
    expect(src("services/autopilotPolicy.ts")).toContain(
      "createAutopilotPorts(",
    );
    expect(src("services/autopilotPolicy.ts")).toContain(
      ".verdicts",
    );
    // #7893: confirmations are D1-only — the DO table ports leg is
    // deleted; the module composes through the D1 confirmation store.
    expect(src("supra/suprapub/adapters/reportDispatch.ts")).toContain(
      "createReportConfirmationInD1(",
    );
    expect(src("supra/suprapub/adapters/reportDispatch.ts")).toContain(
      "reportConfirmationStore",
    );
    expect(src("supra/suprapub/adapters/reportDispatch.ts")).not.toContain(
      "createOrchestratorTablePorts(",
    );
    // #2337 (#1976 step 2) pin update: the extracted module now
    // composes the discovery-run / IV stores through the data
    // layer's composition root instead of constructing the SQL
    // stores directly — the marker's intent (this module owns
    // the store composition for its callbacks) is unchanged;
    // the construction form moved behind the ports.
    // #7893: sync DO composition root deleted; async D1 builder.
    expect(src("supra/supratik/core/scheduledCallbackHandlers.ts")).toContain(
      "buildOptionsDiscoveryPorts(",
    );
    expect(src("supra/supratik/core/scheduledCallbackHandlers.ts")).toContain(
      ".discoveryRuns",
    );
    expect(src("supra/supratik/core/scheduledCallbackHandlers.ts")).toContain(
      ".ivHistory",
    );
    // #7152 pin update: the publish leg no longer stores the canonical
    // row itself — generation + the canonical row moved to the SupraDoc
    // generate.apply stage, which the leg invokes, and whose writer
    // still stores through storeReportAtGeneration. The marker's intent
    // (the publish leg owns the canonical-row write for its reports)
    // is unchanged; the store form moved behind the stage (same
    // pattern as the #2337 update above).
    expect(src("services/researchWorkflowStageServices.ts")).toContain(
      "registerSupraDocGenerateStep(",
    );
    expect(src("services/researchWorkflowStageServices.ts")).toContain(
      "GENERATE_APPLY_STEP",
    );
    expect(src("supra/supradoc/adapters/writer.ts")).toContain(
      "storeReportAtGeneration",
    );
    expect(src("supra/supradoc/adapters/writer.ts")).toContain(
      "storeReport(storeInput, deps.env)",
    );
  });
});

describe("orchestrator settings wrappers deleted (#7577 (g))", () => {
  it("settings RPC wrappers and moved modules are gone", () => {
    const text = src(ORCH);
    for (const marker of [
      "seedGovernanceHalt",
      "getIdpProfileConfig",
      "setIdpProfileConfig",
      "setReportDispatchHitl",
      "orchestrator/researchConfigDoor",
      "orchestrator/idpProfileConfig",
      "orchestrator/governanceSeed",
    ]) {
      expect(count(text, marker), marker).toBe(0);
    }
    // The named-exception pair stays (screening/ND/NLQ families).
    expect(text).toContain("private readSettingRaw(");
    expect(text).toContain("private writeSetting(");
  });
});
