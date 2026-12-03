# SupraWay — the ways of working in SupraHub

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraWay owns the catalogue of ways of working in SupraHub: the named
operating patterns by which SupraStack capabilities are combined for a run,
a door, a schedule, a payment, a research loop, or a human approval. A way
names the variation chosen — deterministic or non-deterministic, dispatch
mode, residency, exec-mode axes, attended or unattended, agent-backed or
deterministic stage — so the choice is explicit, recorded, and repeatable.

SupraWay is a pattern catalogue, not an executor. SupraFlo executes the chosen
way; SupraReg registers definitions/steps a way may select; SupraSet resolves
the values a way consumes; SupraWho carries the actor context; SupraRec
records which way actually ran. A way that cannot name its mechanism on main
is proposed, not landed.

## 1. What a way is

A SupraWay entry names:

| Field | Meaning |
|---|---|
| Intent | The work pattern being chosen, in business terms. |
| Determinism | Deterministic, non-deterministic, or mixed with the non-deterministic leg named. |
| Dispatch | Manual, triggered, scheduled, copilot, autopilot, event, or replay/resume kind where applicable. |
| Residency | R1 sync-host, R2 workflow, or R3 in-memory, with R2 the target residency. |
| Exec mode | Concurrency, pacing, delivery, shape, and durability axes for the run/stage. |
| Attendance | Attended (user present/authorizing now) or unattended (timer/copilot/autopilot), where money or approval gates depend on it. |
| Evidence | The SupraRec record fields that prove the way ran: trigger/kind, definition version, stage checkpoints, counts, refs, delivery/payment outcomes. |

A way is valid only when every field it claims resolves through an existing
mechanism or is marked proposed with its issue. A way must never silently
downgrade: a non-deterministic request that cannot run non-deterministically
refuses by name rather than becoming a deterministic run.

## 2. Ways grounded on main

### Deterministic screen way

The default stock/options screen way is deterministic: registered definition,
SupraFlo stages, D1 checkpoints, report generation, SupraPub delivery. The
mesh screen door refuses unknown screen modes and refuses a screen intent on
a deterministic run, because the intent would otherwise be silently ignored.

### Non-deterministic screen way

The non-deterministic screen way is a per-run selection:
`screenMode: "non-deterministic"` plus a required screen intent. It is gated
by deployment configuration; when disabled, the door refuses with
`nd_mode_unavailable` and does not downgrade to deterministic. When enabled,
the interpretation leg proposes criteria from intent while money/screening
deterministic legs remain deterministic services. This way is landed as a
door mode; broader non-deterministic ways are proposed only where a door or
definition names them.

### Dispatch ways

Dispatch mode is one vocabulary: `scheduled`, `manual`, `triggered`,
`copilot`, `autopilot` (`JOB_RUN_TRIGGERS`). Run kind is a second dimension:
original, re-run, resume, replay. Attended dispatch (`manual`, `triggered`)
may mint checkout where money gates allow it; unattended dispatch
(`scheduled`, `copilot`, `autopilot`) is coverage-only for money gates. A way
must state both dimensions when they affect gates or evidence.

### Residency ways

Residency is where a run executes: R1 sync-host, R2 workflow, R3 in-memory.
R2 workflow is the target residency and the preferred default by
configuration. Anything started on R2 computes on R2 and never wanders to a
Durable Object. R3 in-memory is tests/explicit ephemeral execution, not a
production durability claim.

### Exec-mode ways

`JobExecutionMode` varies by axes: concurrency (sequential/parallel), pacing
(batch/online), delivery (sync/async), shape (monolith/sharded), and optional
durability (durable/in-memory). Modes are set at the definition root and may
be overridden per node. A way that claims a combination must respect the
engine guard: online+sync is refused because sync cannot await an unbounded
stream's terminal state. Combinatorial conformance across controls × dispatch
× exec modes remains #6910 (open).

### Agent-backed and HITL ways

A stage may be agent-backed only when the stage itself is an agent stage;
workflow steps must not call agents as hidden helpers (#6699). Human-in-the-
loop waits exist in trade/payment/saga flows through workflow event waits,
but an engine-level HITL stage type for SupraFlo is #6844 (open, filed only).
SupraWay therefore names HITL as landed in specific payment/saga/trade flows
and proposed as a general SupraFlo stage type.

### Paid and saga ways

The paid way composes SupraVia door → SupraPay price/budget/coverage gate →
SupraFlo run → SupraPub delivery, with receipt evidence recorded. The saga
way composes paid screener → journey approval → trade leg with compensation
on failure. Payment/saga stage adoption onto the one SupraFlo engine remains
#3554/#3555 (open), so SupraWay names those ways as current compositions, not
as completed one-engine stage families.

### The replacement way (SW-17)

When a deterministic call lives in a duplicate home, move it to its one
registered home and delete the old path — never copy it. Intent: retire
the duplicate call site by moving it to the one home, so the platform
keeps one implementation of the call. Determinism: deterministic — the
move changes where a deterministic read or call executes, never its
outcome; any listing delta the new home introduces (for example the D1
session listing skipping revoked sessions) is named in the slice note,
not hidden. Evidence: the gate test that forbids the old call
(`tests/unidirectional_do_boundary.test.ts`) plus the slice's §15 note
on the program issue, which records each move. A site that cannot move
is named in the gate test as an exception with its reason and owner —
never silently. Grounded on main by #6935 slices 1–3 and the
unidirectional gate test plus the D1 ports: slice 4 (D18) moved the
admin tenant-queues handler's membership and session reads from the
SessionStore DO to the D1 ports, and the /clear forward stays as a named
exception because the transcript and messages it clears have no D1 home.
The name is a draft for the user to correct.

## 3. Per-capability ways

| Capability | Way it contributes |
|---|---|
| SupraVia | Door ways: explicit API route, mesh door, chat/MCP door, schedule door, event door. |
| SupraWho | Context ways: direct, delegated/narrowed, service, observed vs enforced where staged. |
| SupraTik | Time ways: cron, interval, Run-now triggered, paused schedule. |
| SupraQue | Signal ways: event trigger, stage event, queue/DLQ carriage. |
| SupraFlo | Execution ways: residency, exec-mode axes, lifecycle controls, replay/resume/re-run. |
| SupraSet | Value ways: settings/env/default resolution, named refusal on missing config. |
| SupraReg | Selection ways: catalogue/spec/vocabulary/picker resolution by canonical id. |
| SupraRec | Evidence ways: checkpointed stage record, stamped run detail, malformed-row refusal. |
| SupraPub | Publishing ways: delivered, failed, not-configured, already-delivered, named skip. |
| SupraPay | Money ways: approved-price charge, coverage, budget refusal, replacement credit, saga compensation. |
| SupraExp | Human ways: GUI, Chat, Voice, Notifications rendering/gathering over the same doors. |
| SupraLin | Trace ways: lineage/observability/audit trace over SupraRec records. |

## 4. Proposed vs landed

**Landed mechanisms SupraWay catalogues:** deterministic/non-deterministic
screen door modes, five dispatch modes, run kinds, attended/unattended money
gate distinction, R1/R2/R3 residencies, JobExecutionMode axes, agent-backed
stage guard, paid/saga compositions, the replacement way (SW-17: move a
deterministic call to its one registered home, delete the old path, pin the
move with the gate test), and SupraRec evidence fields.

**Proposed or open:** a general SupraFlo HITL stage type (#6844), exec-mode
combinatorial conformance (#6910), payment/saga one-engine stage adoption
(#3554/#3555), context/dependency-bundle consolidation (#6998), configuration
consolidation (#6899), and catalogue→D1 UX stage editing (#6897). SupraWay
does not claim these as landed ways.

## 5. W answers

SupraWay answers **How**. It is single-W by design: it catalogues the how of
working while SupraFlo executes, SupraTik times, SupraVia admits, SupraWho
carries identity, SupraSet resolves values, SupraReg registers selections, and
SupraRec records the way that ran.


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
| Deterministic screen way | Default deterministic mode; unknown screenMode refusal; screenIntent without ND refusal; registered definition → SupraFlo stages → D1 checkpoints → SupraPub delivery | `src/agents/orchestrator/meshScreenDoor.ts` |
| Non-deterministic screen way | `screenMode: "non-deterministic"`; required non-blank `screenIntent`; deployment gate; `nd_mode_unavailable` refusal; no silent deterministic downgrade | `meshScreenDoor.ts`, chat-screening-doors skill |
| Dispatch ways | Triggers `scheduled`, `manual`, `triggered`, `copilot`, `autopilot`; run kinds `original`, `re-run`, `resume`, `replay`; attended `manual`/`triggered`; unattended `scheduled`/`copilot`/`autopilot` | `JOB_RUN_TRIGGERS`, `isAttendedTrigger` |
| Residency ways | R1 sync-host; R2 workflow target/preferred; R3 in-memory tests/ephemeral; R2-started work stays on R2 | `supraflo.md` §2 |
| Exec-mode ways | Concurrency `sequential`/`parallel`; pacing `batch`/`online`; delivery `sync`/`async`; shape `monolith`/`sharded`; durability `durable`/`in-memory`; online+sync refused; combinatorial conformance open | `JobExecutionMode`, #6910 |
| Stage-family ways | Families `stock`, `options`, `trading`, `payment`, `saga`, `strategy`, `goal`, `jobs`; stage ids validated by family | `STAGE_FAMILIES` |
| Agent-backed/HITL ways | Agent-backed only when stage itself is agent; workflow steps do not call agent stubs; payment/saga/trade event waits landed in specific flows; general HITL stage type proposed/open | #6699, #6844 |
| Paid/saga ways | Paid door → SupraPay gate → SupraFlo run → SupraPub delivery; saga paid screener → journey approval → trade leg → compensation/outcome; one-engine adoption open | #2041, #3554, #3555 |
| Per-capability ways | SupraVia door ways; SupraWho context ways; SupraTik time ways; SupraQue signal ways; SupraFlo execution ways; SupraSet value ways; SupraReg selection ways; SupraRec evidence ways; SupraPub publishing ways; SupraPay money ways; SupraExp human ways; SupraLin trace ways | §3 above |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
