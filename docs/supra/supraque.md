# SupraQue — the queues and events capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraQue owns event-driven transport: queues, events, and DLQs. Work signals
travel through SupraQue — triggers, stage events, delivery signals. It carries
signals between systems; it never executes anything. A queue is a carrier, not
an executor, and a DLQ entry is a named failure, never a silent drop.

SupraQue does not execute jobs, decide when work fires, or publish run
outputs. SupraFlo executes; SupraTik decides when; SupraPub owns publication
outcomes.

## 1. Transport contract

1. **Signals are named.** A trigger, a stage event, and a delivery signal each
   carry the identity of what sent it and what it is for. An unnamed signal
   is not carried.
2. **Delivery failure is a DLQ entry, named.** A signal that cannot be
   delivered lands in the DLQ by name. It is never dropped silently and never
   retried forever without a record.
3. **Queues carry; they do not decide.** A queue delivers a trigger into
   SupraFlo. It does not decide whether the work should run — that is
   SupraTik's cadence, SupraPre's refusal, or SupraFlo's lifecycle.
4. **Replay and audit state live in D1 where recorded.** In-flight state is
   the queue's; durable replay/audit state is D1's.

## 2. Queues and events on main

**Residency (#7665 slice 1):** the queue-transport implementation is
resident in `src/supra/supraque/` behind the `@supra/que` barrel —
ports (`messagingPorts`, `deadLetterStorePorts`, `stageName`),
adapters (CF Queue, in-memory, port factories), and core (dead-letter
record/persist/replay, DLQ depth alert, job-pipeline and screener
event consumers). The former `src/messaging/` home is archived
path-mirrored under `archive/src/messaging/*.deprecated.ts` with
superseded-by markers; consumers import `@supra/que` only. Screener
event bodies remain SupraRes-owned; SupraQue owns transport only.

Cloudflare Queues + DLQs (`JOB_PIPELINE_EVENTS`, screener event/delivery
queues) carry stage events and delivery signals, with Worker consumers and D1
for replay/audit state where recorded. Queues carry stage events and delivery;
event-driven execution paths are not the production norm.

Managed webhook deliveries (#7156) ride `JOB_PIPELINE_EVENTS` as
`webhook.received` claim-check envelopes: the envelope names the receipt,
endpoint, event type, and payload hash; the payload stays on the receipt
record. The consumer routes each delivery to its registered consumer, retries
real routing failures, and dead-letters unrouted deliveries by name with the
envelope persisted, so the DLQ replay route can re-drive them to
`job-pipeline-events` once their consumer lands.

## 3. Boundaries

- **SupraQue vs SupraFlo:** SupraQue delivers event triggers into SupraFlo.
  SupraFlo executes. A queue is never an executor.
- **SupraQue vs SupraTik:** SupraTik fires schedules on cadence; SupraQue
  delivers event triggers on arrival. Time and event are different doors into
  the same executor.
- **SupraQue vs SupraPub:** SupraQue may carry delivery triggers and signals.
  SupraPub owns the publication outcome (delivered/skipped, per channel).
  A carried signal is not a delivered output.
- **SupraQue vs SupraRec:** A DLQ entry names the failure. The run record
  that explains it is SupraRec's; the queue does not own the ledger.

## 4. Landed vs open

**Landed on main:**

- Queues + DLQs carry stage events and delivery signals.
- Managed webhook deliveries (#7156): claim-check envelopes, named
  dead-letter landings for unrouted deliveries, and replay to
  `job-pipeline-events` through the DLQ replay route.

**Open:**

- Event-driven execution paths are not the production norm (supralab.md §4).
  The gap is a stated boundary, not a tracked issue in this record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Queues | `JOB_PIPELINE_EVENTS`; screener event/delivery queues; Worker consumers | Cloudflare Queues, supralab.md §3 |
| DLQs | Named dead-letter entries for undeliverable signals | Cloudflare DLQs, supralab.md §3 |
| Replay/audit state | D1 replay/audit state where recorded | D1, supralab.md §3 |
| Webhook delivery | `webhook.received` claim-check envelopes on `job-pipeline-events`; registered-consumer routing; retry on routing failure; `no_handler` DLQ landing with envelope persisted; replay re-drives to `job-pipeline-events` | `src/supra/suprapub/adapters/webhookDelivery.ts` (moved under #7579 slice 2; envelope semantics unchanged), #7156 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## Failed-delivery retry (#7890, #7859)

The claim-check envelope (`core/deliveryRetryEnvelope.ts`,
`suprapub.delivery_retry`) rides the existing `screener-events`
work queue through the existing `MessageProducer` port; exhausted
retries land in the named DLQ `screener-events-dlq`. The envelope
carries references only (Rec record id, claim identity, channel,
attempt) — payloads never cross the bus.
