# SupraFlo — SupraWays

Ways owned by SupraFlo. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraflo-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraflo.md`](../supraflo.md). Catalogue index: [`../supraway.md`](../supraway.md).

### Dispatch ways (supraflo-SW-1)


Dispatch mode is one vocabulary: `scheduled`, `manual`, `triggered`,
`copilot`, `autopilot` (`JOB_RUN_TRIGGERS`). Run kind is a second dimension:
original, re-run, resume, replay. Attended dispatch (`manual`, `triggered`)
may mint checkout where money gates allow it; unattended dispatch
(`scheduled`, `copilot`, `autopilot`) is coverage-only for money gates. A way
must state both dimensions when they affect gates or evidence.


### Residency ways (supraflo-SW-2)


Residency is where a run executes: R1 sync-host, R2 workflow, R3 in-memory.
R2 workflow is the target residency and the preferred default by
configuration. Anything started on R2 computes on R2 and never wanders to a
Durable Object. R3 in-memory is tests/explicit ephemeral execution, not a
production durability claim.


### Exec-mode ways (supraflo-SW-3)


`JobExecutionMode` varies by axes: concurrency (sequential/parallel), pacing
(batch/online), delivery (sync/async), shape (monolith/sharded), and optional
durability (durable/in-memory). Modes are set at the definition root and may
be overridden per node. A way that claims a combination must respect the
engine guard: online+sync is refused because sync cannot await an unbounded
stream's terminal state. Combinatorial conformance across controls × dispatch
× exec modes remains #6910 (open).


### The replacement way (supraflo-SW-4)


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


### The compose way (supraflo-SW-5)


Intent: workflow-of-workflows on SupraFlo. Value: one engine, one scheduler, one ledger; no parallel orchestrators. Determinism: as the composed job's. Dispatch: any gateway to the one engine. Residency: R2. Exec mode: as the composed job's. Attendance: as the composed job's. Evidence: the one run record naming the composed workflow. Generalizes the landed one-workflow way (screener) to every job family. **Enforcement:** every job definition registers in SupraReg against the one engine (JobPipelineWorkflow / DiscreteJobWorkflow on SupraFlo); a pin test fails on a second orchestrator, scheduler, or ledger implementation, and the run record names the one engine that ran the job.


### The reside way (supraflo-SW-6)


Intent: R2 workflow residency by default. Value: deterministic work, no DOs. Determinism: as the job's. Dispatch: any. Residency: R2. Exec mode: as the job's. Attendance: as the job's. Evidence: the run record's residency field naming R2. Sharpens the landed residency ways (R2 already the target and preferred default) with the no-DO rule: nothing executes in a DO except agent code. **Enforcement:** the DO boundary gate tests (`tests/unidirectional_do_boundary.test.ts`, `tests/mcp_zero_do_boundary.test.ts` pattern) fail CI on deterministic execution or data residency in a Durable Object; the run record's residency field is the evidence.


### The deterministic way (supraflo-SW-7)


D1 is authoritative for deterministic work; no DO-to-D1 migration or backfill, ever. Deterministic logic runs on Workers; deterministic data lives in D1; all sync and async deterministic work runs on SupraFlo R2. Sync and async are delivery modes over the one dispatch, never separate residencies; R1 sync-host is not a deterministic-work residency. A write that cannot land in D1 refuses by name or queues to SupraQue for retry/DLQ — never a silent log, never a DO fallback. D1 data is ACID through D1 transactions, batch writes, and versioned conditional writes. Grounded on main by ADR 0044 and the D1 run ledger.

**Intent:** one store, one engine, one record for every deterministic job. **Determinism:** deterministic — the same input always produces the same outcome and the same D1 record. **Dispatch:** scheduled, manual, triggered, copilot, autopilot, event, replay/resume. **Residency:** R2 workflow. All sync and async deterministic work runs on SupraFlo R2; R1 sync-host is not a deterministic-work residency. R3 in-memory is tests only. **Exec mode:** concurrency, pacing, delivery, and shape per definition; durability durable. Delivery sync or async are modes over the one dispatch — the mode changes only the run-time, never behaviour or outcome. **Attendance:** as the job's. **Evidence:** the D1 run record naming R2 + the boundary gate test (`tests/unidirectional_do_boundary.test.ts`).

The way is defined by ADR 0044. **Enforcement:** the DO boundary gate test plus the D1 run record naming R2 residency. Implementation state: remaining DO reads/writes on deterministic paths are removed by the DO-independence programme (#7378). Added 2026-12-08 by #7378.

### Screener execution way (supraflo-SW-8)

Screener execution runs on SupraFlo and nowhere else: pipeline jobs,
sharding, run dispatch, and queue consumption move out of
ScreenerAgent into `src/supra/supraflo/` in the #5828 deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
The stage services SupraRes provides execute as SupraFlo stages; no
stage runs inside a Durable Object, and no second executor appears for
screens. **Intent:** one engine executes every screen.
**Determinism:** as the job definition's. **Dispatch:** scheduled,
manual, triggered, event — all through the one dispatch.
**Residency:** R2 workflow; D1 records, R2 artifact bodies.
**Evidence:** the D1 run record naming R2 for every screen run.
**Enforcement:** the DO boundary gate test
(`tests/unidirectional_do_boundary.test.ts`) plus the #5828 compiler
proof that no caller reaches the agent. Added 2026-12-12 by #5828.

### Build, consume, optimize way (supraflo-SW-9)

SupraFlo is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/supraflo/{ports,adapters,gateway,config,
index.ts}`; one class, one capability — larger files are removed or
refactored on touch, each responsibility its own small module
(suprahub-SW-1, suprahub-SW-7 split-on-touch, suprahub-SW-8 move-on-touch); Drizzle schema single source of
truth, drizzle-kit generated migrations only, drizzle-zod gateway
schemas, one schema generating the V2 API and MCP tool
(suprarec-SW-3, supravia-SW-2). Variations encountered — raw D1
prepare, schemaComponent DML entries, DO SQLite, hand-written
migrations or schemas — are converted, never carried. **Consume:**
through registered ports and gateway only, resolved in SupraReg,
identity and context enforced at the gateway (SupraSec, SupraWho);
no consumer imports internals or reaches a host object.
**Optimize:** measures recorded in SupraRec, SupraAud verdict over
the evidence, improvement candidates evaluated independently and
promoted only on verified net benefit; each improvement lands in
this way file with pattern and enforcement (suprahub-SW-9). This
way governs execution in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one way to build, consume, and improve SupraFlo.
**Determinism:** deterministic core; generation determinism for
gateway and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
gateway-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.
### The permanent-job way (supraflo-SW-10)

There are no one-time jobs. A job that must run once is a permanent job with a trigger: the deploy step, the SupraTik schedule, or the on-demand trigger dispatches the same permanent definition every time. A migration is DDL, never a job; a bootstrap seeder is a seeding job, never a one-off script; a manual fix is a run of the permanent job, never a throwaway invocation. Deleting a job's definition is a retirement with a named successor, never a silent removal.

**Intent:** every execution is repeatable, observable, and recorded — nothing runs outside the ledger. **Determinism:** deterministic — the same definition and inputs always produce the same run record. **Dispatch:** as the permanent job's triggers. **Residency:** as the job's. **Exec mode:** as the job's. **Attendance:** as the job's. **Evidence:** the SupraRec ledger row for every run, including the first; the absence of one-time job definitions in the catalogue.

The way is defined by ADR 0047; its mechanism lands with #7523. Added 2026-12-10 by #7523.

**Enforcement:** every job definition registers in SupraReg against the one engine; a pin test fails on a one-time/bootstrap job definition outside the permanent catalogue; every run, including the first, carries a SupraRec ledger row. Added 2026-12-10 by #7523; renumbered from the former global SW-60 under the per-capability catalogue (owner direction 2026-12-11).

## Startup gate way (#7857)

Never gate liveness on migration/seeding. Gate readiness only,
answer named 503s, bound every wait with an externalized timeout,
and never kill the process to report a gate failure — stay up,
log by name, retry with backoff.

## Per-hub image way

One parameterized `Dockerfile.hub` for every hub — the hub is build
args (`HUB_CONFIG`, `HUB_PORT`), never a forked Dockerfile. The
runtime image carries only the bundled entry and its generated
config; copying the platform tree into a hub image is a pin failure
(`tests/supra/supraops/component/docker-workerd-optional.generated.contract.small.i2.test.ts`), and each hub's bundle budget
is externalized in `config/hub-image.json`.

### Recovery rides the schedule, never the wake (#7893)

Queued/stale async-job recovery is dispatched by the stored
schedule through the sweep, one implementation for every host —
never by an agent lifecycle hook. Enforcement:
`tests/agent_onstart_empty_7893.test.ts` (agent onStart no-op pin,
allowlist #7894/#7895 only).

## Direct generated gateway (#7838, 2026-12-17)

Caller -> generated gateway -> service, per suprahub-SW-22. The screener
registry (`src/supra/suprares/gateway/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam (#7960): no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.

### The DO-exit adapter way (supraflo-SW-DOEXIT)

SupraFlo persistence adapters live in `src/supra/supraflo/adapters/`, speak portable ANSI/ISO SQL only (no `INSERT OR IGNORE`/`REPLACE`, no SQLite functions, no `PRAGMA`, no runtime DDL — schema is pre-deploy), and store nothing in Durable Objects. Landed under #7530: `src/supra/supraflo/adapters/d1CancelPreviewAdapter.ts`.

**Enforcement:** #7533 pin (zero DO data/logic, zero SQLite-specific SQL); consumer async-ification moves callers, #7531 retires the DO adapters.

### Remaining MOVE + seeds/config shape (#7948/#8208)

SupraFlo mechanism lives only under {core,ports,adapters,gateway,seeds};
seed definitions live in `seeds/` with a registered `SEED_SET` consumed by
the generated SupraReg index; no `config/` parallel home. Enforcement:
`tests/supraflo_home_rest_7948.test.ts` + seed-index pin.

SupraWay (#8143): extract deterministic ownership to D1/services first,
cut every caller over, prove zero callers both ways, then remove
binding/Env/exports/registry and append `deleted_classes`; archive the
class path-mirrored with the structured SupraOne evidence record.

Legacy remainder way (#8371): tests-as-live legacy archives only after coverage migrates to the named successor; zero callers both ways, superseded-by marker, §10 record, pin ratchet down in the same PR.

SupraWay (#8143 batch): batch stateless-shell extractions in one PR
when every caller cuts over to the existing service in the same
change; classes with DO-resident state, alarm planes or chat hosts
stay bound with named blockers — never fake removal, never claim
zero while a remainder stands.
Legacy batch way (#8142): batch cutover of live-but-deprecated-named files to canonical homes in one PR on owner direction; zero refs to deprecated paths, archive copies as record, pin to zero.

SupraWay (#8389 DO4): a duplicate DO KV copy of a D1 record is
retired by cutting reads to the D1 store with the tenant predicate
in the query, never by keeping both homes; bound-class census is
pinned exactly (4, v21) until every class has a live successor —
the pin ratchets to 0 only in the batch that proves zero callers
both ways and appends v22 deleted_classes.

SupraWay (#8470 DO exit): exit a DO only when drafts/audit/approval
already live in D1/workflow and every caller cuts to the Worker
executor in the same PR; name transport non-equivalence (SDK
origin/tracking/retry) as a tracked remainder, never fake it.
Capture blobs belong in R2, tenant reads take explicit login, and
a route RPC to a nonexistent class method is a regression fixed
first by rewiring to the D1 service that already owns the data.

SupraWay (#8484 pipeline gateway): when a DO stub RPC already has
an env-only D1/R2 successor running in another residency, cut
the remaining callers to that one service in the same PR and
delete the stub wiring — never build a second gateway or gateway
beside it; name any binding that stays (Think chat) separately.

SupraWay (#8482 payments leg): when a handler already runs in the
Worker over D1, stub clients cut over to in-process dispatch of that
same handler — never a parallel gateway or hand gateway; preserve the
gate by presenting the same identity header, fail loud on unbound
D1, and keep blocking audit blocking through the one audit gateway.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 49 file(s) under `src/supra/supraflo/`
(adapters/chainPipelineJobs.ts, adapters/inMemoryWorkflowAdapter.ts, adapters/optionsChainPipelineJobs.ts, adapters/optionsPipelineJobs.ts, adapters/optionsWorkflowHost.ts, adapters/researchPipelineJobs.ts, adapters/researchWorkflowHost.ts, adapters/screenerPipelineJobs.ts). Seed definitions live in `src/supra/supraflo/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

SupraSoc tenant administration is synchronous as `mcp_soc_manage_tenants` (#7793); the legacy `manage_tenants` name is retired from the synchronous classification.

Way (#8141): generate-not-delete — reuse the catalogue service and schema, generate the surface, archive the hand route with superseded-by marker.
