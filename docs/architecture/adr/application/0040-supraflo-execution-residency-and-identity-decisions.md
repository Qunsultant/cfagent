# ADR 0040 — SupraFlo execution, residency and identity decisions

**Status:** accepted · **Issue:** #9148 · **Supersedes:** none

## Context

The durable decisions governing SupraFlo were previously stated inline in
the capability document (`docs/supra/supraflo.md`), mixed with programme
tracking and design detail. On 2026-12-30 the owner directed that the
capability document carry the capability account only, with decisions
recorded here, programme tracking in
[`../../../plans/supraflo-plan.md`](../../../plans/supraflo-plan.md) and
design detail in
[`../../solution/supraflo-solution.md`](../../solution/supraflo-solution.md).
This record consolidates the decisions already in force; it makes no new
decision. Each decision below was in force before this record and is
stated in the capability document as an invariant, without its history.

## Decisions

1. **Ownership.** SupraFlo owns workflow execution — runs, stages, retry
   and lifecycle. It does not own data adapters, research logic or
   scheduling decisions. SupraFlo is the only executor: ingress admits
   work, scheduling decides when work fires, signals carry events, and
   none of those executes.
2. **Residency first.** Residency is built for one host first — the
   workflow runtime (R2) — fully end-to-end to parity: definition,
   dispatch, execution, journal and checkpoints, lifecycle controls,
   records and ledger, observability, operator surfaces and live proof.
   The sync-host residency (R1) is low priority; no capability counts as
   done on R1 evidence. Any job must be runnable on any residency by
   configuration, with R2 the preferred default. There is no R4.
3. **Residency is sticky.** Anything started on R2 computes on R2 and
   never wanders to a Durable Object. A stage boundary inside a workflow
   step is not compliance if computation runs in a Durable Object behind
   an agent stub. External-service port calls are data access, not
   another compute runtime. Durable Objects are for agent work only;
   deterministic work does not run in them.
4. **Agent stages only.** A workflow step must not call an agent unless
   the stage itself is agent-backed.
5. **Zero configuration in code.** No configuration constant, definition,
   default or parameter lives in executable code; code contains logic
   only and reads every such value from the consolidated configuration,
   seeded and operator-manageable. Missing configuration refuses by
   name; it never falls back to a code default. One canonical definition
   per value, one resolution path, no duplicated defaults.
6. **One definition, generated surfaces.** Job operations are declared
   once — one schema, one permission, one service handler per operation —
   and the API, MCP, OpenAPI, client and registry projections are
   generated from that declaration. Authored name overrides are refused;
   no legacy name is grandfathered and no alias remains.
7. **Recording is a stage.** Every producing stage is followed by a real
   store stage; recording is never a display synthesis. Every stage
   records its own inputs, outputs, counts, artifact references, timing
   and status. Durable records live in the database; report and format
   bodies live in object storage, linked from the record.
8. **One execution tree, one id convention.** There are only two things
   in the flow — a job (a definition) and a run (an execution). One tree
   per run; every generated id is colon-separated segments, the first
   segment is the type, no body contains a colon, and the segment count
   is fixed per type. The short id is the body; the system id is the full
   type-and-body form. Provider instance ids are never a raw
   colon-segment job or run id; every start derives through the one
   derivation, and delivery, status and ownership reads map through the
   same derivation. The terminology collapse remains proposed; the
   uniform id convention is adopted.
9. **Jobs are not transactions.** Execution is at-least-once steps with
   claims, idempotency and compensation, not ACID transactions.
   Generations, transactions and evaluation records are outputs and
   records in their own planes, never stages.
10. **Startup is decoupled from health.** Migration and seeding run once
    as startup jobs before serving, with state and counts recorded;
    liveness is synchronous and never gated, and readiness only reads
    recorded state. Health never triggers a job, and nothing recovers on
    agent wake.
11. **One seeding place.** Seed definitions live with the owning
    capability and register in the generated seed index; the registry
    seeding engine, executed by SupraFlo at startup, is the one seeding
    place — no capability-local seeding, catalogue or configuration copy
    beside it.
12. **Named refusals and skips.** Absent configuration, unbound stores
    and skipped delivery produce named, visible states, never silence
    and never a silent fallback.

## Consequences

- The capability document states these as invariants and links here;
  changing a decision means a new ADR superseding this one, never an
  edit that rewrites history.
- Programme consequences (parity slices, priorities, remainders) are
  tracked in the plan; mechanism consequences (execution model, id
  forms, operational record) are designed in the design document.
- Enforcement is by the generated operations, registry-wide tests and
  the Policy Gate, not by this record alone.
