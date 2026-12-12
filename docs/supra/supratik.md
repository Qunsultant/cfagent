# SupraTik — the scheduling capability

**Status:** Capability document, 2026-11-30. Issue: #6963.
**Capability map:** [`supralab.md`](supralab.md). **Decision record:**
[`../architecture/adr/0042-supratik-one-scheduler.md`](../architecture/adr/0042-supratik-one-scheduler.md)
(ADR 0042, accepted 2026-11-28 — the ADR decides; this document describes the
capability and links the ADR, never duplicates it). **Parameter scheme:**
[`../architecture/design/supratik-d1-parameter-scheme.md`](../architecture/design/supratik-d1-parameter-scheme.md).
**Epic:** #3121. **Design record:**
[`../architecture/design/supratik-design.md`](../architecture/design/supratik-design.md)
(the living record; every slice PR updates its status table). **SupraWays:**
[`supraways/supratik-supraway.md`](supraways/supratik-supraway.md)
(supratik-SW-1…supratik-SW-5).

## 1. What SupraTik is

SupraTik is temporal scheduling: cron triggers, schedule ticks, cadence. It
owns **when work starts** and nothing else (`supralab.md` §2). It is a
dispatcher/door into SupraFlo — it executes nothing. SupraFlo
([`supraflo.md`](supraflo.md)) is the only executor; SupraQue carries signals.

- SupraTik → dispatch → SupraFlo. A schedule firing causes a run; the run's
  execution, journal, and records are SupraFlo's.
- Failure looks like a missed or late tick, visible in schedule state — never
  silent.

## 2. Decision: one scheduler (ADR 0042)

ADR 0042 was approved as-is by the owner on 2026-11-28. It decides the target
state — one scheduler for the platform — and authorized phase 1 (the
OrchestratorAgent as-is move), which merged as #6754 on 2026-11-29. It does
not decide D4 or D6, which remain open in the ADR.

D1 (the goal-operations parameter scheme) was decided separately by the owner
on 2026-11-28: **Option A — reuse the formula-registry parameter schema**. The
decision paper is
[`supratik-d1-parameter-scheme.md`](../architecture/design/supratik-d1-parameter-scheme.md);
its implementation issue is #6743 (sub-issue of #3121).

## 3. How scheduling works today (verified 2026-11-30)

- Schedules are created through the define-and-schedule UX / `POST
  /api/schedules` with a pipeline-job callback; schedule state lives in D1.
- The ScheduledAgent fires due schedules and dispatches the job to
  `JobPipelineWorkflow` — R2 (workflow) residency is the default, and residency
  is configuration, not code (`supraflo.md` §2).
- Per-stage cadences exist; a stage cadence on a newly defined job takes effect
  at the host's next task declaration.
- Schedule firing is one dispatch door among several (UX manual, chat/MCP, API,
  A2A); every door converges on the same engine and spec.

## 4. Target state and open work

- **One scheduler:** config-file schedules, joints, and migration jobs converge
  onto the one SupraTik scheduler per ADR 0042's build order (the ADR carries
  the verified inventory and phases).
- **Control plane off the DO:** the ScheduledAgent-as-control-plane design is
  superseded (owner directive 2026-11-29: no DO dependency for this work; DOs
  are for agent work only). Moving the control plane off the DO is part of the
  R2 parity programme, [`supraflo-r2-parity.md`](supraflo-r2-parity.md) (#6783),
  whose scope includes enabling all SupraTik jobs on SupraFlo R2.
- **Parameter scheme:** #6743 implements D1 Option A (formula-registry
  parameter schema reuse) for goal operations.
- **Open decisions:** ADR 0042's D4 and D6 remain undecided; this document
  does not settle them.

## 5. Boundaries

- SupraTik never executes jobs, never journals steps, never owns run records.
- SupraTik never decides allocation (SupraCap) or risk (SupraPre); it decides
  only when a dispatch fires.
- Residency, exec modes, and lifecycle controls are SupraFlo's; a schedule
  selects a job and a cadence, not an execution semantics.
