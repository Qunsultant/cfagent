# 0002. Metering is a real gate: pay-per-use and/or subscription; no payment means no usage

- Formerly: ADR 0045 (flat numbering before 2026-12-20 categorization; now business 0002, see ../README.md old-to-new mapping)

- Status: Accepted (owner ruling 2026-12-08)
- Date: 2026-12-08
- Deciders: owner
- Issue: #7378
- Implementing PR: #7386

## Context

Verified live on `main`, 2026-12-07.

1. **#584 EP-009** rules metering as a gate: "reserve budget before fan-out, attribute usage, explain quota effects."
2. **Live code says "metering is advisory, never throws" only in comments** (`src/services/scheduledReports.ts`, researchPublish, research-agent call sites). No issue or ADR ever ruled metering advisory. ADR 0002 R6 says the opposite for mirrors: a mirror failure "must surface as an error, never a log line" — usage events today log and continue.
3. **Owner direction (2026-12-07):** metering is real — pay-per-use and/or subscription; it is not advisory; no payment/subscription, no usage at all.
4. **Usage events are durable financial records** (SupraSub/SupraPay). A silently dropped meter row is an untracked financial transaction, P0-critical per `standards.md:247`.

## Decision

**Metering is a precondition, enforced before use. It is never advisory and never best-effort.**

- Pay-per-use and/or subscription: the gate checks coverage (budget, subscription, receipt) in D1 and refuses by name when there is none. No payment or subscription means no usage at all.
- A run, evaluation, paid call, or saga run is metered by a D1 `agent_usage_events` write that must succeed before the work is served.
- A failed meter write refuses the operation or queues to SupraQue for retry/DLQ. It never logs and continues, and never falls through to a DO-only write.
- The meter write is ACID in D1 with the operation's own record where the two must be atomic (single D1 transaction, or idempotent claim plus compensation, per ADR 0044).
- No DO fallback for metering. The DO `usage_events` table is deleted in the same slice that lands this ADR's enforcement (move, never copy). The sweep's backfill role ends with ADR 0044.

## Consequences

- Every meter site becomes gate-or-queue. The meter route and the paid gates already refuse on `posted:false`; the research run/evaluation sites adopt the same rule (today they log and continue on D1-post failure).
- Quota/budget enforcement becomes uniform: one gate (SupraPay/SupraSub coverage check) consumed from one access point by every metered surface — UX, API, MCP, chat, schedule.
- The sweep becomes a SupraTik scheduled D1 job doing retention prune only (365d). Legacy tenant attribution is a one-time close-out, never an ongoing repair.
- suprahub.md §11 and supraway.md gain SW-52 (the metered way) in the same change. #7169 closes on option (a) with this ADR as its authority.

## Alternatives considered

1. **Advisory metering (status quo).** Rejected by the owner: unbilled usage is lost revenue and untracked financial transactions.
2. **Best-effort with a reconcile sweep.** Rejected: the sweep cannot enumerate DO instances, so it cannot be the reliable path; ADR 0044 forbids the backfill.
3. **Queue-first metering (event bus).** Rejected: a meter row must exist before the work is served; async delivery cannot gate.
