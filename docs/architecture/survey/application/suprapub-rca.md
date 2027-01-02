---
type: survey
status: snapshot
domains: [application, observability]
capabilities: [SupraDoc, SupraPub, SupraSet]
issue: ["#7165", "#7166"]
adr: []
---

# SupraPub RCA — delivery is split, no named home; one run is delivered twice

**Status as of promotion (2026-12-11):** historical RCA (2026-12-04). The
capability now exists in code (`src/supra/suprapub/` —
deliver/suppressor/index, with the fail-closed no-fallback correction
recorded at the end of this document); the deliver-once first slice landed
under #7165/#7166. Delivery consolidation across all consumers was started
by the COO lane as #7579 (open at promotion), which owns the remaining
consumer migration named in "Out of scope" below; #7165 also remains open.
The census below is the 2026-12-04 state ("no `src/supra/suprapub/`" no
longer holds; sibling capability directories have since appeared under
`src/supra/`).

Date: 2026-12-04. Base: main 76f838c2b.
Owner direction (2026-12-04 06:48 EST): SupraPub delivers the scheduled screen
result TWICE — first through local Slack, then through A2A — so delivery is done
twice. The per-minute dedup guard in the OrchestratorAgent was built for no
reason; it treats the symptom. Fix: deliver ONLY ONCE (one channel). Do NOT
build extraneous guards.
Owner direction (2026-12-04 06:51 EST): build SupraPub as ONE platform-wide
capability at src/supra/suprapub/, one implementation used by all consumers,
no dependency on DO (code, data, config), along the CIO/CAIO pattern for
SupraDoc/SupraSet (#7152).

## The capability does not exist in code

The capability doc (docs/supra/suprapub.md, #7013) exists on main. The
capability itself does not exist in code: src/supra/ on main contains ONLY
supraflo (src/supra/supraflo/config/, 5 files). There is no
src/supra/suprapub/, no src/supra/supradoc/, no src/supra/supraset/.

## Defect class: split delivery, no named home; duplicate delivery of one run

Delivery is split across families with no named home. Each family delivers
through its own path, and the same run's result is delivered by more than one
of them. There is no single delivery invocation per run, no single record of
whether a run was delivered, and no single place that decides "deliver once".

## Census — every delivery implementation on main 76f838c2b

### Slack senders (the transports)

1. `deliverScreenerToSlack` (src/services/screenerSlackDelivery.ts:249) —
   the master entry. A2A first, direct fallback. ONE call = ONE delivery,
   except the documented partial-A2A-success edge: "A partial A2A success
   followed by a complete direct re-send can duplicate a file in the
   channel in that edge; at-least-once with an honest status beats silent
   loss."
2. `deliverScreenerToSlackA2A` (screenerSlackDelivery.ts:208) — cfpay A2A
   transport. No direct call sites outside the master entry (gatedSlackDelivery.ts:5
   confirms every direct A2A call site routes through deliverGatedSlack).
3. `deliverScreenerToSlackDirect` (screenerSlackDelivery.ts:44) — Slack Web
   API / incoming webhook ("local Slack"). Reached only as the master
   entry's fallback.
4. `deliverGatedSlack` (src/services/gatedSlackDelivery.ts:52) — the gated
   dispatch (tenant channel gate + recipient verification) → the master
   entry. One send.
5. `postSlackText` (src/agents/social/delivery.ts:93, re-exported by
   src/agents/resourceGoals.ts:68) — a DIRECT Slack post that BYPASSES the
   master entry entirely. Called from scheduled-agent.ts (3 sites),
   screener-agent.ts:3707, workflowScreenDelivery.ts:373 (alert fallback),
   server routes (core.ts:623, dlq.ts:195, queue.ts:496,576), and
   observability/otelAlerting.ts:379. Each is its own delivery, with no
   shared outcome record.

### Email senders

6. `createFollowupDeliveryPort` (src/services/screenerFollowupDelivery.ts:117)
   — deliver: Slack via the master entry; email via cfpay-A2A first, local
   ETradeEmailTradingService fallback (:250-316). notify: Slack via the
   master entry; email via cfpay-A2A first, local fallback (:427-463).
7. `screenerPublishers.publishCompleted` (src/events/screenerPublishers.ts:577)
   — Slack via the master entry; email via cfpay-A2A first, local fallback.
   Comment at :583: "Sending a separate summary and then a file generated
   a duplicate pair of Slack messages for each screen" — a past duplicate,
   fixed by resolving the PDF first.
8. `screeningDelivery.ts` — screening channel delivery (Slack via the master
   entry, email via ETradeEmailTradingService, webhook via
   ETradeWebhookService).

### The deliver-stage machinery (the generic path)

9. `deliverJobs.ts` (the deliver-job registry, #3539 J6) — Slack via the
   master entry, email via cfpay-A2A else the one EmailSender port, webhook
   via ETradeWebhookService, UX via verified read-back. This one HAS the
   duplicate-suppression discipline: the delivery-dataset store
   (src/data/deliveryDatasetPorts.ts — one record per (report, channel)
   pair, resume re-delivers only what did not complete) plus the ONE
   suppressor (src/supra/suprapub/core/suppression.ts, #3943 — a
   (runId, destination) claim; a re-run never re-sends).
10. `deliverPipelineJobs.ts` (deliver.apply step) — delegates to the
    `screenerDeliverOutcome` sink, wired TWICE by host:
    - `buildDeliverDoor` (src/agents/scheduledTasksPipeline.ts:681) →
      `screenerOrchestratorDoor(env)` → OrchestratorAgent DO over A2A →
      `deliverWorkflowScreenOutcome` (src/agents/orchestrator.ts:2850) →
      `scheduleScreenerFollowups` → `recordScreenerRunMainJob`
      (src/agents/orchestrator/asyncJobs.ts:2016) → the followup chain.
    - `buildWorkflowDeliverService` (src/supra/supraflo/adapters/screenerPipelineJobs.ts:2177)
      → `createWorkflowScreenDeliverService` (src/services/workflowScreenDelivery.ts:239)
      → the followup chain INLINE (runFollowupDeliver / runFollowupNotify
      via followupChainServices.ts + the followup delivery port).
11. `documentPublish.ts` (publishDocument fanout) — the #7152-noted fanout;
    SupraDoc hands off, SupraPub delivers.
12. `discoveryReportPublish.ts`, `scheduleWebhookFollowup.ts`,
    `orderExecutionNotifier.ts` (createDeliverChannelSenders) — further
    per-family delivery legs.

### The scheduled screen's delivery (the driving defect)

13. The scheduled screen's engine run is submitted with `deliver: false`
    (src/services/scheduledTasks.ts:2009 — "delivery stays the service's
    publishScreenerEvent bus path below, exactly as before"). The workflow
    deliver node SKIPS for scheduled screens. Delivery is the service's
    `publishScreenerEvent` (scheduledTasks.ts:1104).
14. `publishScreenerEvent` has three legs, DESIGNED to be mutually exclusive:
    (a) the followupScheduler chained bridge (if wired) → the followup
    chain delivers, returns early; (b) the durable queue → a subscriber
    delivers ("an event is never delivered twice and never lost
    in-process"); (c) the in-process bus (ScreenerEventBus →
    screenerPublishers.publishCompleted) — fallback only when no
    subscriber received the event.
15. BUT the followup chain and the bus publisher are TWO SEPARATE delivery
    invocations of the same run's result, and the deliver node is a THIRD.
    The sharded-path comment states the hazard outright
    (scheduledTasks.ts, autonomousMarketScreenSharded): "publishing one
    would make the follow-up bridge record a second main job + a second
    report chain (double delivery)."
16. WITHIN the followup chain, a successful delivery ALSO plans a
    "delivered" lifecycle notification (workflowScreenDelivery.ts: ~420 —
    planLifecycleNotifications("delivered", ...) after runFollowupDeliver
    returns sent) — a second Slack post for the same run unless the
    channel is suppressed. The "completed" notification is suppressed on
    delivery channels (suppressChannels), but the "delivered" notification
    is planned after the delivery itself.

### The two deliveries the owner observed

- "Local Slack" first = the in-process bus publisher path
  (screenerPublishers.publishCompleted → deliverScreenerToSlack). It is
  the local, in-process delivery, and it fires first.
- "A2A" second = the followup-chain / deliver-door path
  (buildDeliverDoor → OrchestratorAgent DO over A2A →
  scheduleScreenerFollowups → followup chain → deliverScreenerToSlack).
  It fires second, over A2A.
- Both invoke the Slack sender for the SAME run's result → two Slack
  messages. The email leg has the same shape (cfpay-A2A first, local
  fallback) in both paths.

## Why the dedup guard is extraneous

The guard (src/agents/orchestrator/scheduledCallbacks.ts:544-572) is:

- the comment (wrong): "Old or duplicate cron records can still invoke the
  same universe more than once in an hour. Keep the last delivered slot per
  universe in DO storage so only one run publishes to Slack."
- the in-memory Set: `deps.scheduledScreenerSlots` (:550-555), declared at
  :295.
- the DO-storage key: `screener:scheduled:last-slot:${universe}` (:556),
  read at :557, written at :571, with the "duplicate minute slot"
  skip at :558-566.

It suppresses a second RUN (same universe, same minute). It cannot suppress
a second DELIVERY of one run — the duplicate is two delivery invocations of
the same run, not two runs. The code comment's premise (duplicate cron
records) is wrong; the real cause is duplicate delivery. The guard is
extraneous and must be REMOVED entirely — not moved to SupraTik, not moved
to SupraFlo, not moved to D1.

## What already exists to reuse (do not rebuild)

- The delivery-dataset port (src/data/deliveryDatasetPorts.ts): one record
  per (report, channel) pair; resume re-delivers only what did not
  complete. The D1 adapter is the production residency.
- The ONE suppressor (src/supra/suprapub/core/suppression.ts, #3943):
  (runId, destination) claims; a re-run never re-sends. The D1 claims
  adapter (src/data/d1DeliveryClaimsAdapter.ts, migration 0097) is the
  production store.
- The master Slack entry (deliverScreenerToSlack): A2A first, direct
  fallback, honest failure. One call = one delivery.
- The gated dispatch (deliverGatedSlack): tenant gate + recipient
  verification before any send.
- The named skip reasons (suprapub.md §2): followups_disabled,
  delivery_opted_out, email_recipient_not_configured,
  slack_transport_not_configured, delivery_not_configured,
  delivery_not_requested, duplicate_suppressed.

## Fix (first slice)

1. Build src/supra/suprapub/ as the ONE platform-wide delivery capability:
   a single implementation (the canonical delivery contract) used by ALL
   consumers. The contract: one delivery invocation per run per channel,
   per-(report, channel) outcome records through the delivery dataset,
   suppression through the ONE suppressor, named skip reasons, no DO
   dependency (code, data, or config).
2. First slice: route the scheduled screen delivery through the one
   SupraPub implementation so the result is delivered exactly once —
   remove the duplicate invocation (the bus publisher leg for a run the
   followup chain already delivers, or vice versa per the canonical
   channel decision), and make the "delivered" lifecycle notification not
   re-post to the channel it just delivered on.
3. Remove the dedup guard ENTIRELY from the OrchestratorAgent
   (scheduledCallbacks.ts:544-572 + the :295 interface field). Do NOT
   move it anywhere.
4. No DO dependency for SupraPub: no Durable Object in the code path, no
   DO storage, no DO binding/config. (The OrchestratorAgent DO host itself
   is out of scope — only SupraPub's dependency is in scope.)

## Out of scope (own sub-issues, not built here)

- Migrating every other consumer (manual publisher, screening delivery,
  documentPublish fanout, discovery, webhooks, order notifications) onto
  the one SupraPub implementation — follow-up slices, one per consumer
  family, each its own sub-issue under the build issue.
- Per-stage delivery notifications (#6896, open).
- The delivery-config consolidation (SupraSet/#6899) where values still
  resolve through legacy carriers.
- The OrchestratorAgent's other non-orchestration responsibilities
  (separate program; the dedup guard removal is part of THIS build).
- #7164 (filed 2026-12-04 by a stopped coordinator under the old wrong
  RCA — "Build D1 dedup slot") is OBSOLETE: the guard is extraneous and
  must be removed, not moved to D1. It is superseded by this build's
  deliver-once fix; the parent handles its closure.

## What worked (do not regress)

- The master Slack entry's A2A-first/direct-fallback with honest failure
  (#1216 contract: a transport that could not post the files reports
  failure so the other is tried; never a text-only success for a file
  delivery).
- The delivery-dataset resume discipline (re-deliver only what did not
  complete) and the ONE suppressor (a re-run never re-sends).
- The gated dispatch (tenant gate + recipient verification before send).
- The named skip reasons (a skipped delivery is recorded with its reason,
  never dressed up as delivered).

## Correction — no fallback at all (owner, 2026-12-04 09:40 EST)

The #7166 build shipped `createSupraPubSuppressor` with a process-shared
in-memory fallback when AGENT_DB is unbound. The owner corrected this:
SupraPub must have NO fallback at all, no DO at all. The in-memory
fallback was REMOVED in the #7166 CI fix round (same PR, fix commit):
`createSupraPubSuppressor` now throws when AGENT_DB is unbound — delivery
is refused, no claim is made, and the missing store is visible as an
explicit failure (the bus logs `screenerEvents.subscriber_failed`).
The pin test `tests/supra/suprapub/component/suprapub-deliver-once.generated.contract.small.i2.test.ts` now pins
fail-closed (throws) and pins that `src/supra/suprapub/` contains no
fallback and no in-memory suppressor construction. The transport
fallbacks named elsewhere in this RCA (A2A→direct, cfpay→local) are the
pre-existing delivery transports' behavior, not a SupraPub claim-store
fallback, and are unchanged.
