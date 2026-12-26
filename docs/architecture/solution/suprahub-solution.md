# SupraHub solution — one solution composed from all capabilities

Status: complete design, 2026-12-17. Issue #7838 (SupraExp #7672,
Composable #7665). Governing way: **suprahub-SW-22** (direct full-stack
generated way) in [`../../supra/supraway.md`](../../supra/supraway.md)
§2, assembling suprahub-SW-1/3/15/16/17/18, supralab §1,
supravia-SW-2/3/5/7/8, door naming #7843, and supraexp-SW-2/5/6 by
reference. This document is the complete composition design those ways
govern: every capability, the composition manifest, the operation
model, identity and persona enforcement, execution, timing, records,
data, reports, payment, errors, migration, surface replacement,
deployment, and control are each specified here in full. Capability
definitions live in [`../../supra/`](../../supra), ownership in
[`../../supra/suprahub.md`](../../supra/suprahub.md), the base platform
in [`../../supra/suprapod.md`](../../supra/suprapod.md). This document
restates none of their text; it specifies how they compose into one
solution.

## The one path

```
composition manifest (data, SupraReg-registered, SupraSet-configured)
  -> operations defined once (one Zod schema in, one out, field-level,
     in the owning capability's home)
  -> generated v2 API door   /api/v2/<slug>/<operation>   api_<slug>_<operation>
  -> generated MCP door      mcp_<slug>_<operation>
  -> OpenAPI spec, typed client (platformApiClient), SupraReg
     registration, generated UX sections
direct consumption: UX via platformApiClient, agents via MCP,
capabilities via each other's doors, schedules via SupraTik,
execution via SupraFlo workflow, records in SupraRec
```

Rules, without exception in a full-stack solution:

- **DO-free.** No Durable Object binding, class, alarm, or storage
  anywhere in the solution. SupraFlo is a workflow and workflow
  execution is correct and required; DO-free does not mean
  workflow-free. Timing arms in D1 and fires from the Worker cron
  handler; no DO alarm exists in the design.
- **No intermediaries.** Caller -> generated door -> service. No hop,
  bridge, dispatch, mesh, proxy, normalization step, or handler layer
  between caller and service. The generated door authenticates,
  authorizes, audits, validates, executes the operation service
  directly, and projects the response to the declared schema.
- **No legacy.** No legacy route, handler, endpoint, or command;
  retired surfaces deprecate -> archive with zero-caller proof in the
  same PR (see Migration and legacy exit).
- **No platform commands.** Agents consume `mcp_<slug>_<operation>`
  directly through the MCP client; there is no command registry in
  the path.
- **No fallbacks.** No alias, redirect, or silent downgrade; what is
  not registered refuses by name.
- **Machinery is used, not rebuilt.** The generators, registries, data
  layer, doors, workflow engine, scheduler, and payment leg named
  below are the platform machinery. A solution composes and
  registers; it builds no parallel machinery.
- **Hubs own and compose only.** No hub sits in a call path.
- **Deterministic first, thin agent.** Every capability is a
  deterministic core with doors; an agent manages it over the same
  doors and owns no logic, data, schema, or state
  (suprahub-SW-15/16/17/18). Anything an agent can do is doable
  without the agent through its deterministic door.

## Composition — all 32 ownable capabilities, and SupraPod

Every responsibility in a solution belongs to exactly one capability.
A solution composes the capabilities its manifest names; a
responsibility it needs is always the owning capability's, never a
local copy (suprahub-SW-1). The 32 ownable capabilities
(suprahub.md §3B) group as substrate, shared, runtime, and domain.
Grouping is the composition role; ownership is suprahub.md §1/§3B;
SupraPod membership is stated after the tables. Each capability's
operations register under its slug in SupraReg; a domain slug (for
example `screener` under SupraRes, `broker` under SupraTap) is an
operation namespace whose home capability is named in the manifest.

### Substrate — every solution consumes all five; none rebuilds them

| Capability | Owner | Slug | Responsibility in a full-stack solution |
|---|---|---|---|
| SupraSec | SecHub | `sec` | Identity resolution, membership, policy decision (PDP), door audit, secrets. The one security boundary: who -> allowed is decided here. |
| SupraReg | TekHub | `reg` | Registration and canonical pickers: every operation, universe, broker, route, product, and manifest has one registered identity, one validating reader, one resolution path. |
| SupraSet | TekHub | `set` | Configuration: one canonical definition per configurable value, one resolution path, and the one PlatformContext resolver (stable identity/environment/selections, resolved once, cached and versioned). |
| SupraRec | WisHub | `rec` | Records: the single run-ledger contract — run records, stage records, results, delivery and payment evidence, latest/history reads. |
| SupraWho | SecHub | `who` | Identity context only, via port: who is executing, initiated or delegated by whom, for whom, under which tenant/workspace/account scope. SupraSec decides allowed; SupraAud audits. |

### Shared — consumed through ports and doors by every solution

| Capability | Owner | Slug | Responsibility |
|---|---|---|---|
| SupraPub | TekHub | `pub` | The one delivery/publishing path for completed outputs: channel resolution, send, delivery evidence to SupraRec. |
| SupraPay | FinHub | `pay` | The one payments path: gate, charge or cover, verify, receipt, compensate, reconcile. The deterministic gate computes in D1; arithmetic and authorization are never agent-decided. |
| SupraVia | TekHub | `via` | Door generation and consumption: define once, generate API door + MCP door + catalogue + OpenAPI + typed client; named doors, explicit routes, fail-closed unmatched paths. |
| SupraSku | BizHub | `sku` | Product master: products as managed items, product codes, lifecycle (propose -> build -> optimize -> retire), product <-> capability mapping. ExpHub consumes and renders; it never owns SupraSku. |
| SupraDoc | TekHub | `doc` | The one report-generation path: parameterized generation of every run's report outputs in every format; SupraPub delivers what SupraDoc generates. |
| SupraSub | FinHub | `sub` | Subscriptions and entitlements: what a consumer's plan includes, checked the same way for every capability; invoices and refunds as financial records, money moved by SupraPay. |
| SupraExp | ExpHub | `exp` | Experience: the one shell every surface renders through; persona-composed, schema-generated UX; Fluent through the one seam (sole `@fluentui` importer, pin-enforced; the seam passes through, Fluent renders). |
| SupraSrv | OpsHub | `srv` | The one serve (pull) path: documents and artifacts are pulled through serve doors by every hub; no hub builds its own pull path. |

### Runtime — execution, timing, transport

| Capability | Owner | Slug | Responsibility |
|---|---|---|---|
| SupraFlo | TekHub | `flo` | Execution — the only executor. Work runs as workflow runs: durable, controllable (pause/resume/cancel/retry/replay), one ledger in SupraRec. Background work is submitted, never run inline. |
| SupraTik | OpsHub | `tik` | Timing: schedules, triggers, cadence — when work starts and nothing else. Arms in D1, fires from the Worker cron handler into SupraFlo; executes nothing itself. TekHub stewards the runtime. |
| SupraQue | TekHub | `que` | Event-driven transport: queues, stage events, triggers into SupraFlo, delivery events out, retry and dead-letter handling. Carries signals; executes nothing. |

### Domain — the work itself, composed per solution

| Capability | Owner | Slug | Responsibility |
|---|---|---|---|
| SupraTap | WisHub | `tap` | Data ingestion and normalization: providers, feeds, universes/index lists, feature inputs, stored copies; the broker-spelled operations (for example `/api/v2/broker/positions`). The one data-ingestion path. |
| SupraRes | InvHub | `res` (`screener` namespace) | Research and screening definitions: what a screen looks for, universe, criteria, signals, hypotheses, discovery runs. Defines screens; SupraFlo executes runs; SupraRec records them. |
| SupraCap | InvHub | `cap` | Capital and position allocation: how much, how many positions, whether to allocate within mandate. Sizes; never places an order. |
| SupraSim | InvHub | `sim` | Strategy evaluation and simulation before capital is risked. |
| SupraBox | InvHub | `box` | Isolated sandbox compute: bounded execution for research, evaluation, and agent work, separate from production runs. |
| SupraKno | WisHub | `kno` | Institutional memory: reports, search, stored knowledge. SupraRec records the runs that produced them. |
| SupraLin | WisHub | `lin` | Lineage, observability, and audit trace over SupraRec records. Traces and observes; never owns the ledger, never executes. |
| SupraAud | SecHub | `aud` | Judgement: performance evaluation, alpha-decay auditing, coded failures, verdicts over ledger evidence, door audit events. |
| SupraIVV | SecHub | `ivv` | Independent verification and validation: selective capability suites, pins and censuses, preflight, nightly verdicts (suprahub-SW-21). |
| SupraPre | GRCHub | `pre` | Deterministic pre-execution and real-time risk: limits, circuit breakers, kill switches. Its product is the refusal, by name. |
| SupraExe | OpsHub | `exe` | Broker order execution: orders and fills as an authorized step inside a SupraFlo run, never a second engine. InvHub requests; OpsHub performs; SupraPre gates; SupraCap sizes. |
| SupraSyn | RSIHub | `syn` | Tool and code synthesis: agents writing, testing, and registering new tools, parsers, and indicators through the same doors and registry. |
| SupraRSI | RSIHub | `rsi` | The agentic capability: agent lifecycle, architecture, tools, runtime, channels, MCP client, and agent skills over the deterministic capabilities. Agents stay thin. |
| SupraRev | FinHub | `rev` | Revenue reporting: what the platform earned, from which channels, in which amounts. Reports; does not collect (SupraPay), allocate (SupraCap), or judge (SupraAud). |
| SupraSoc | BizHub | `soc` | Referrals and social: the referral program and the social pipeline; ExpHub renders its surfaces. |
| SupraMkt | BizHub | `mkt` | Marketing: ads, the curated partner marketplace, developer sponsorships, the deal feed; ExpHub renders its surfaces. |

Count: 5 substrate + 8 shared + 3 runtime + 16 domain = 32 ownable
capabilities, all assigned, none unassigned. SupraWay is the pattern
catalogue (OrgHub stewardship), not a capability, and is not counted.
SupraHub itself is the composition, not a capability.

### SupraPod — the base platform

SupraPod is the base platform a consumer uses as-is: a layer and
product definition, not a hub and not a capability
([`../../supra/suprapod.md`](../../supra/suprapod.md)). The base is
17 capabilities: the 5 substrate, 7 shared (SupraPub, SupraPay,
SupraVia, SupraSku, SupraDoc, SupraSub, SupraExp), and the shared
runtime core (SupraFlo, SupraTik, SupraQue, SupraTap, SupraRes). The
remaining 15 ownable capabilities are extensions that stand on the
base and compose through ports over portable contracts (HTTP, MCP,
events, resolved in SupraReg): SupraSrv with the shared group above,
and the 14 domain extensions (SupraCap, SupraSim, SupraBox, SupraKno,
SupraLin, SupraAud, SupraIVV, SupraPre, SupraExe, SupraSyn, SupraRSI,
SupraRev, SupraSoc, SupraMkt). 17 base + 15 extensions = 32. No
extension imports base internals; no base capability depends on an
extension; the base is versioned and update-safe. Extension
onboarding is conformance to the base contracts: registration in
SupraReg, identity and policy through SupraSec/SupraWho, configuration
through SupraSet, records in SupraRec, execution on SupraFlo, report
generation through SupraDoc, serve through SupraSrv, delivery through
SupraPub. A second ledger, registry, config path, identity store,
delivery path, payment leg, routing discipline, catalogue,
report-generation path, serve path, subscription/entitlement path,
experience shell, data-ingestion path, screening path, engine,
scheduler, or queue is drift, in the base and in every extension.
Commercial terms are catalogue data: SupraSku owns the listing,
SupraPay owns the payment leg, SupraSub owns the entitlement.

## Composition manifest — format

A solution is declared as one composition manifest: data, registered
in SupraReg, configured through SupraSet, validated by one Zod schema
at registration and at load. The manifest is the complete declaration
of the solution; code holds the operation services and the custom
sections, the manifest holds the composition. Adding, removing, or
recomposing a surface, operation, schedule, or section is a manifest
change validated by the census pins, never a code branch per tenant:
per-tenant and per-persona variation is data, metadata, or config.

Manifest fields (all required unless marked optional):

| Field | Content |
|---|---|
| `id` | Stable solution identity, registered in SupraReg (for example `equityhub.stock-screener`). |
| `version` | Manifest version; a composition change increments it; the deployed version is recorded with every run record. |
| `hub` | Owning hub that composes the solution (composition only; the hub is never in a call path). |
| `capabilities` | The capabilities composed, each with its role in this solution; every responsibility in the solution maps to exactly one entry. |
| `operations` | Operation references (`<capability>:op:<operation>`) the solution exposes, each with its audience; the operation definition itself lives once in the capability home. |
| `surfaces` | UX surfaces: route (distinct URL per view, no exceptions), audience classification, navigation placement (menu/sub-menu/tab/sub-tab, externalized and configurable), and the section list. |
| `sections` | Ordered section ids per surface, each classified `generated` or `custom` and by audience, each naming the operation(s) it renders. Generated sections derive from the operation schema; custom sections are digest/chart/KPI-class presentation only. |
| `schedules` | SupraTik schedule declarations: operation reference, cron/cadence, timezone, principal, enabled state. Armed in D1 from this declaration. |
| `workflows` | SupraFlo workflow definitions the solution submits: stage list, each stage an operation or capability door, retry/cancel policy. |
| `records` | SupraRec record kinds the solution writes and reads (run, stage, result, delivery, payment evidence). |
| `reports` | SupraDoc report declarations: format set, source record kind, serve path (SupraSrv), delivery channels (SupraPub). |
| `payment` | Priced operations with their SupraSku product reference and entitlement; unpriced operations declare `free` explicitly. Every operation declares one or the other. |
| `data` | Drizzle tables the solution owns, each owned by exactly one capability; non-owners read and write through that capability's doors only. |
| `migration` (optional) | Legacy surfaces this composition replaces, with their retirement proof reference (see Migration and legacy exit). |

Manifest rules: the manifest validates against the registry — an
operation, section, schedule, workflow, product, or table named in
the manifest and not registered fails registration by name. The
manifest census pin proves the converse: every registered operation
of the composed capabilities is either in the manifest or explicitly
classified to another composition. Audience classification is total:
every surface, section, and operation carries exactly one audience.

## Operation model — slug, audience, scope, PDP

An operation is defined once in its capability home:

| Field | Rule |
|---|---|
| `id` | `<capability>:op:<operation>` (for example `suprares:op:screen_run`). |
| `slug` | The registered namespace (capability slug, or a domain namespace registered to its home capability). |
| `operation` | Snake-case operation name, stable once registered. |
| `apiName` / `mcpName` | Generated: `api_<slug>_<operation>` / `mcp_<slug>_<operation>`; path `/api/v2/<slug>/<operation>` (door naming #7843). |
| `method` | `get` for reads, `post` for writes and submissions, `delete` for removals. |
| `audience` | Exactly one of `consumer`, `tenant`, `platform`, `admin` (see Identity and persona enforcement). |
| `scope` | `read` or `write`; declared on the operation, enforced at the door, and declared to the MCP permission ports for the MCP door. |
| `input` / `output` | One field-level Zod schema each (params, query, body as applicable). No `looseObject`, no untyped row, no document-only schema: schemas enforce at the door, and the response is projected to the declared output schema with undeclared fields stripped. Binary outputs declare `binary` and pass through unprojected. |
| `successStatus` | `200` default; `201` create; `202` accepted for workflow submission. |
| `execution` | `sync` (answered by the service at the door) or `workflow` (submitted to SupraFlo, answered `202` with the run reference). |
| `payment` | SupraSku product reference, or `free` (see Payment). |
| `record` | SupraRec record kind written, or `none` for pure reads of registered data. |

Generation from the one definition: API door, MCP door, catalogue
entry, OpenAPI document, typed client surface, SupraReg registration,
and generated UX sections. Registration is mechanical, part of the
definition, never a separate hand step. Consumption is direct: UX
through `platformApiClient` to the API door, agents through the MCP
door, capabilities through each other's doors, schedules and events
through their declared operation references. The browser never speaks
MCP; UX never hand-`fetch`es; identity never comes from a caller
header.

**PDP at the door.** Every generated door, API and MCP alike, runs
the same policy decision sequence before the service executes:

1. Resolve the caller (SupraSec): session first, then a tenant-bound
   service token; MCP callers resolve at the MCP boundary and the
   resolved caller is carried to the door. No caller resolves ->
   `401` refusal envelope.
2. Build the identity context (SupraWho port): principal, initiator/
   delegator, beneficiary, tenant/workspace/account scope.
3. Audience check: the principal's mapped audience must include the
   operation's declared audience (mapping below) -> otherwise `403`
   refusal by name.
4. Scope check: the principal's granted scope must cover the
   operation's `read`/`write` scope -> otherwise `403`.
5. Tenant check: the operation executes only inside the resolved
   tenant scope; tenant identity comes from the resolved session or
   token, never from a request header or body field.
6. Entitlement and payment gate: SupraSub entitlement for the
   operation's product, then the SupraPay gate for priced operations
   (see Payment) -> refusal by name when uncovered.
7. Domain refusal gates declared in the manifest (for example
   SupraPre risk limits on execution operations) -> refusal by name.
8. Validate input against the declared schema -> `400` with the
   coded envelope on failure.
9. Execute the service directly (sync) or submit the workflow
   (SupraFlo); audit at the door (SupraAud event with principal,
   operation, audience, scope, decision, record reference); project
   the response to the declared output schema.

The decision is separated from enforcement: SupraSec decides, the
generated door enforces, SupraAud records. A denied caller is
indistinguishable from an absent one where the design requires it
(service tokens), and an audit-store failure never converts a deny
into an allow. Secrets are never logged or audited.

## Identity and persona enforcement

Audiences classify every surface, section, and operation:
`consumer`, `tenant`, `platform`, `admin`. A consumer sees research
and execution only — never schedules, workflows, jobs, or worker
runs. Machinery surfaces are `platform`/`admin` composition. The UX
composition filters by audience so a persona is offered only its own
surfaces, and the door enforces the same classification server-side:
composition filtering is presentation, the PDP is authority. Add or
remove is a manifest change; enforcement does not move.

Identity roles map to audiences exactly:

| Identity | Audience | Meaning |
|---|---|---|
| `platform-admin` | `admin` | Platform administration: every audience, including machinery and cross-tenant administration. |
| `tenant-admin` | `tenant` | Administers one tenant: tenant surfaces (schedules, members, settings, billing servicing) inside that tenant only, plus consumer surfaces. |
| Paid member | `consumer` | Consumer surfaces with the entitlements their SupraSub plan includes. |
| Non-paid member | `consumer` | Consumer surfaces with free-tier entitlements; priced operations refuse at the entitlement gate by name, with the product named. |
| `platform` (operator role) | `platform` | The operator role: fleet and runtime operation — machinery surfaces, workflow and schedule operation, diagnostics. It is an operations role, not a customer persona, and carries no consumer entitlement. |

Paid and non-paid are the same audience; the difference is
entitlement, decided by SupraSub and gated by SupraPay, never by
audience. `platform` is likewise a role, not a persona class: it
operates the platform the other audiences consume.

**Service principals** are first-class identities, each resolved by
SupraSec, carried in the SupraWho context, audience- and
scope-checked at every door, and audited like any caller:

| Principal | Resolution | Audience and scope |
|---|---|---|
| Session principal | Wired session validation (`requireAuth`); identity from the session record. | The member's mapped audience; scopes from membership. |
| Service-token principal | Tenant-bound service token, verified against its store; usable only when the server-resolved tenant equals the token's tenant; never administers the service identity. | The token's declared audience (at most `tenant`) and scopes, inside its tenant only. |
| MCP principal | API key or bearer JWT resolved at the MCP boundary; the resolved caller is carried to the operation door; kinds with no HTTP-equivalent resolution stay unauthenticated for route operations. | The credential's declared audience and scopes; tool scope declared per operation. |
| Agent principal | A SupraRSI agent acting under delegation: the context names the agent, the delegating principal, and the beneficiary; the agent's authority is the delegator's, narrowed by the delegation. | At most the delegator's audience and scopes. |
| Workflow principal | A SupraFlo run executing its stages: the context names the run, the submitting principal, and the manifest version. | The submitting principal's audience and scopes, for the run's declared operations only. |
| Cron principal | A SupraTik firing: the context names the schedule, its declared principal, and the fire instant. | The schedule's declared principal's audience and scopes, for the scheduled operation only. |

No principal is implicit: background, scheduled, and agent work all
execute under a named principal with a resolved context, or refuse.

## First application: EquityHub Stock Screener (#7838)

The Stock Screener composition (`equityhub.stock-screener`) composes
SupraRes (screen definitions), SupraTap (universes, provider data,
broker positions), SupraFlo (run execution), SupraTik (schedules),
SupraRec (run records), SupraDoc (reports), SupraSrv (report serve),
SupraPub (delivery), SupraExp (EquityHub surface), and the substrate
and shared capabilities. Its 13 operations are defined once in the
SupraRes registry (`src/supra/suprares/doors/screenerRoutes.ts`) and
generate `/api/v2/screener/<operation>`, `api_screener_*`,
`mcp_screener_*`, catalogue, OpenAPI, client types, SupraReg
registration, and the generated Fluent form and tables (RJSF + Fluent
theme behind the SupraExp seam). Every operation is audience
`consumer`; the page consumes screener, SupraTik schedule, and broker
position doors directly via `platformApiClient`; the agent consumes
`mcp_screener_*` directly. Field-level typed rows are the schema
throughout; the universe picker reads the SupraReg catalogue of door
universes. Universe membership resolves through the one listings path
(SupraTap ingestion): bounded retry with backoff per listings page,
then a labeled last-good universe, then the labeled curated
index-membership catalogue — every row carries provenance
(source + as-of + failure reason) and the run summary names it, so a
listings-feed timeout never hard-fails the generated screen and
substitution is never silent (owner report 2026-12-18, superseding
#1554's fail-explicit rule whose premise was the missing provenance
field).

| Operation | Method and path | Scope | Execution | Record / report |
|---|---|---|---|---|
| `screen_run` | `POST /api/v2/screener/screens` (`202`) | write | SupraFlo workflow run | Run record opened at submission; result and report on completion |
| `screen_read` | `GET /api/v2/screener/screens` | read | Sync read of the latest completed run for the criteria, submitting a run when none is current | Reads run records |
| `presets_list` | `GET /api/v2/screener/presets` | read | Sync | Reads preset records |
| `presets_create` | `POST /api/v2/screener/presets` (`201`) | write | Sync | Preset record |
| `presets_delete` | `DELETE /api/v2/screener/presets/{id}` | write | Sync | Preset record removed, audit event kept |
| `report_regenerate` | `POST /api/v2/screener/report:regenerate` | write | Sync generation over the latest run record through SupraDoc | Report artifact recorded; served via SupraSrv |
| `report_pdf` | `GET /api/v2/screener/reports.pdf` | read | Sync, binary | Serves the recorded PDF artifact |
| `report_xlsx` | `GET /api/v2/screener/reports.xlsx` | read | Sync, binary | Serves the recorded XLSX artifact |
| `report_csv` | `GET /api/v2/screener/reports.csv` | read | Sync, binary | Serves the recorded CSV artifact |
| `latest` | `GET /api/v2/screener/runs?view=latest` | read | Sync | Latest run record, the one envelope |
| `history` | `GET /api/v2/screener/runs` | read | Sync | Run records, newest first, the one envelope |
| `tasks` | `GET /api/v2/screener/tasks` | read | Sync | Task ledger records for screener runs |

All 114 inventoried screener sections (82 generated, 32 custom) are
classified in the manifest by kind and audience and composed on the
EquityHub surface; the composition census (routes, sub-menus,
deep links, per-audience compositions) is pin-enforced. Schedules
for screens are SupraTik schedules whose operation reference is
`suprares:op:screen_run`; positions read through
`/api/v2/broker/positions` (SupraTap).

## Execution — SupraFlo workflow

Execution is SupraFlo workflow, consumed directly. A `workflow`
operation submission validates, passes the PDP and payment gate,
opens the SupraRec run record, submits the workflow run with the
run reference and idempotency key, and answers `202` with the run
reference. The workflow executes its declared stages; each stage is
an operation or capability door call under the workflow principal,
and each stage writes its stage record (inputs by reference, outcome,
timing, evidence) to SupraRec. Stage events travel through SupraQue;
completion publishes through SupraPub and generates reports through
SupraDoc. Status, pause, resume, cancel, retry, and replay are
SupraFlo operations on the run reference; replay re-executes from
recorded inputs under a new run record linked to the original. A
stage failure is a coded failure in the stage record and the run
record; retry policy is declared in the manifest workflow definition.
Deterministic stage bodies never call an agent; an agent-backed stage
is declared as such, runs under the agent principal, and its output
enters the record as evidence, never as an unrecorded decision. The
workflow host carries no solution state: run state is the SupraRec
record, so any host instance can report, cancel, or replay any run.

## Timing — SupraTik D1 arm, Worker cron fire

Timing is SupraTik, and the mechanism is exactly two parts:

- **Arm in D1.** A schedule is a D1 row in `unified_schedules`:
  schedule id, tenant, operation reference, input by reference, cron
  expression or cadence, timezone, next fire instant, declared
  principal, enabled state, manifest version. Schedule operations
  (`api_tik_*` / `mcp_tik_*`, one-schema doors) create, update,
  enable, disable, and list schedules; arming computes and stores
  the next fire instant deterministically. The D1 row is the arm;
  there is no DO alarm, no in-memory timer, and no per-schedule
  process.
- **Fire from the Worker cron handler.** The Worker's `scheduled`
  handler, driven by the cron triggers declared in `wrangler.jsonc`,
  scans `unified_schedules` for due enabled rows, claims each due
  firing atomically (compare-and-advance of the next fire instant in
  the same D1 write, so a firing is claimed exactly once), submits
  the declared operation to SupraFlo under the cron principal, and
  records the firing in SupraRec. Misfire policy is declared per
  schedule: fire once for the missed instant and advance to the next
  future instant (default), or skip to the next future instant; a
  schedule never bursts catch-up runs. A firing that refuses at the
  PDP or payment gate records the refusal by name and advances; it
  does not retry silently.

Run-now is the same path with the fire instant set to now: the
operation submits to SupraFlo under the requesting principal.
SupraTik owns when work starts and nothing else; execution, records,
and delivery belong to SupraFlo, SupraRec, and SupraPub.

## Records and data

SupraRec is the one ledger: run records, stage records, result
records, delivery evidence, and payment evidence, each with tenant,
principal, operation, manifest version, and timestamps. Latest and
history read from records through the capability's doors, in the one
envelope: the same field-level shape for the latest run and for each
history entry, so a consumer parses one shape. Stored payloads are
projected to the declared schema on read; an undeclared field never
passes through.

Data discipline, without exception: the Drizzle schema is the
persistence SSOT; records and application data live in D1 through the
Drizzle layer; migrations are produced by drizzle-kit generate only,
never hand-written; no direct D1 access outside the data layer; no
DO storage. One owner per table: the owning capability writes its
tables, every other capability reads and writes through the owner's
doors — no shared writable tables, no duplicated tables, no
projections or read-models as a second home. Tenancy is enforced
below the application: every record and table row carries its tenant,
and every door query is tenant-scoped by the resolved context.
Configuration values resolve through SupraSet; selectable things
resolve through SupraReg; neither is hardcoded in a solution.

## Reports — generate, serve, deliver

Report generation is SupraDoc, serve is SupraSrv, delivery is
SupraPub, evidence is SupraRec. A completed run's report set is
declared in the manifest (formats, source record kind); generation
renders from the run record deterministically, stores the artifact,
and records it. `report_regenerate` regenerates the declared set
from the latest run record through the same SupraDoc path.
Downloads (`report_pdf`, `report_xlsx`, `report_csv`) serve the
recorded artifact binary through the serve path; a format with no
recorded artifact refuses by name in the error envelope, it does not
generate inline or substitute another format. Delivery of a
completed output to configured channels is SupraPub resolving the
channel set, sending, and recording the outcome as evidence. The
online run-report view is the composed surface over the same record:
section-for-section the report the consumer reads is the record the
run wrote.

## Payment — one door-seam

Payment enters a solution at exactly one seam: the generated door.
An operation declares its SupraSku product or `free` in its
definition and the manifest; the door's PDP sequence evaluates
entitlement (SupraSub) and the payment gate (SupraPay) before
execution, identically for API, MCP, scheduled, and agent callers.
The gate is deterministic: coverage is checked in D1, a priced action
is charged or covered, verified, and receipted before work is
served; when paid work cannot start, compensation runs through the
same path; reconciliation is against the payments ledger, with the
receipt and outcome recorded in SupraRec. No capability charges
outside the seam, no surface collects payment itself, and no agent
decides arithmetic or authorization. A refusal at the seam names the
product and the reason (not entitled, uncovered, payment failed) in
the error envelope. Free operations pass the seam by declaration:
the evaluation is uniform, the price is zero.

## Error and refusal envelope

Every door answers failures in one envelope, declared as the
operation's error schema:

```json
{ "error": "<stable machine name>", "code": "<coded failure>",
  "message": "<human sentence, composed by the service>",
  "success": false }
```

`error` is the stable name, `code` the coded failure (SupraAud
vocabulary), `message` the service-composed sentence the UX renders
verbatim (outcome messages are composed by the service, never
authored by UX), `success` always `false` on failure. Status mapping
is uniform: `400` schema validation, `401` no caller resolves, `403`
audience, scope, tenant, entitlement, or domain refusal, `404`
unregistered operation or absent record, `409` state conflict (for
example a duplicate claim or a run already terminal), `422`
semantically refused input, `429` quota, `500` coded internal
failure. Refusals are by name: an unregistered operation, an
audience the principal does not hold, a product the plan does not
include, a risk limit, a kill switch, and a missing artifact each
refuse naming the thing refused. There is no silent downgrade, no
empty-state answer for a failed load, and no success-shaped failure:
a failure is the envelope, a success is the declared output schema.

## Migration and legacy exit

Migration is replacement, not coexistence. For each legacy surface a
composition replaces — route, handler, command, page, schedule host,
storage — the same PR carries the complete sequence:

1. **Census.** Every caller of the legacy surface is enumerated by
   grep over the whole tree (code, tests, config, docs), both
   directions: who calls it, and what it calls.
2. **Caller migration.** Every caller moves to the generated door or
   composed surface in the same change. No caller is left on the
   legacy surface, and no alias, redirect, or compatibility shim is
   introduced.
3. **Zero-caller proof.** The census re-runs and proves zero callers
   of the legacy surface and zero references from it to live code.
4. **Deprecate and archive.** The retired code renames to
   `.deprecated.ts` with a superseded-by marker naming its
   replacement, then moves in the same PR to repo-root `archive/`
   with its path mirrored. Zero deletions; the archive move is a
   pure rename.
5. **Ledger.** The retirement is recorded in the deprecations ledger
   (`docs/architecture/planning/transition/deprecations.md`) with its proof.
6. **Pin.** The direct-consumption and census pins fail if the legacy
   path, command, or storage reappears in the solution's import graph
   or runtime config.

Legacy routes outside `/api/v2/`, platform commands, DO bindings and
storage, hand-written catalogues, and per-surface registries all exit
by this sequence. The end state has one registry SSOT, indexes
generated from routes and tools, and no door layer between caller and
service.

## StockHub -> EquityHub replacement

EquityHub is the composed equity surface; StockHub is the legacy
surface it replaces. Replacement is section-for-section and
capability-complete: the manifest classifies all 114 inventoried
sections (82 generated, 32 custom) by kind and audience, every
section renders on EquityHub over the generated doors, and the
census counts (routes, sub-menus, deep links, per-audience
compositions) are pin-enforced so a section cannot drop silently.
Routes are distinct URLs per view; navigation (menus, sub-menus,
tabs, sub-tabs) is externalized configuration in the manifest;
consumer composition carries research and execution sections only,
tenant composition carries schedules and settings, platform/admin
composition carries machinery. Equivalence is proved by the section
census, the generated/custom classification, and rendered-surface
verification; on equivalence StockHub exits by the migration
sequence above — callers move, zero-caller proof, deprecate, archive
path-mirrored, ledger entry, pin. The name in the tree, the routes,
and the navigation is EquityHub; `StockHub` remains only in the
archive and the ledger.

## Deployment — merged is not deployed

Merge and deployment are separate states, stated separately in every
report. A merged PR is in main; it is live only when the deploy
pipeline has run and post-deploy verification has read the deployed
surface. Under a deploy freeze, merged work is merged-and-held and is
reported as such. Deployment of a full-stack solution carries, in one
change set: the Worker bundle, D1 migrations (drizzle-kit generated,
applied by the deploy pipeline), SupraReg registrations and manifest
version, SupraSet configuration seeds, and the cron triggers in
`wrangler.jsonc` that drive the SupraTik fire handler. Cron triggers
are configuration: enabling, disabling, or changing a trigger is a
declared config change reviewed with the code it drives, and the
schedule arm in D1 is unaffected by trigger state — a disabled
trigger holds firings, it does not lose schedules, and re-enabling
fires by the declared misfire policy. Post-deploy verification reads
the deployed doors, the manifest version, the schedule arm, and the
record path, and compares expected with actual counts where counts
apply. A change is reported deployed only on that evidence.

## Control — gates and verification

The control is in the build, not in review. Each pin ships a planted
violation proving it bites; a gate that has never failed is not
evidence.

1. **Registry census pin** — every operation is registered in
   SupraReg with its schema, audience, and scope; an unregistered
   operation, a door without registration, or a registration without
   a generated door fails. The manifest census proves every manifest
   reference resolves and every composed capability's operations are
   classified.
2. **Generation parity pin** — API door, MCP door, catalogue,
   OpenAPI, client types, and UX sections regenerate from the one
   schema and diff clean; hand-edited generated output and any name
   breaking `api_<slug>_<operation>` / `mcp_<slug>_<operation>`
   fail.
3. **Typed-schema pin** — no `looseObject`, no untyped row, no
   document-only schema; schemas enforce at the door and responses
   project to the declared shape.
4. **Direct-consumption pin** — the solution's import graph and
   runtime config fail on a DO binding, class, alarm, or storage
   reference; a legacy `/api/` path outside `/api/v2/`; a
   platform-command import or registration; hand `fetch` in UX; an
   MCP client in the browser; or an intermediary bridge, dispatch,
   hop, or normalization module. SupraFlo workflow submission and
   the Worker cron fire handler pass — they are the execution and
   timing machinery. First instance:
   `tests/screener_direct_doors_7838.test.ts`.
5. **Persona pin** — every surface, section, and operation carries
   exactly one audience; consumer composition contains no machinery
   section; the role-to-audience mapping and the PDP sequence are
   test-proved per principal kind, including service, agent,
   workflow, and cron principals.
6. **Timing pin** — schedules arm only as D1 rows, fire only from
   the Worker cron handler, claim exactly once, and advance by the
   declared misfire policy; a DO alarm reference in the timing path
   fails.
7. **Payment seam pin** — every operation declares a product or
   `free`; the gate evaluates at the door for API, MCP, scheduled,
   and agent callers alike; a charge path outside the seam fails.
8. **Envelope pin** — every failure answer matches the one envelope
   and status mapping; latest and history share the one record
   shape; a success-shaped failure fails.
9. **Zero-caller proof** — legacy retirement in the same PR only
   with grep-proved zero callers, both directions; a remaining
   caller fails.
10. **Preflight, Policy Gate, CI** — the pins run in
    `npm run preflight` before push and in CI required checks
    (suprahub-SW-21); Tier 1 is the full Policy Gate on the exact PR
    body, title, and labels; a change that breaks the way cannot
    merge. Affected-test selection runs the tests the change
    touches; the nightly full suite and SupraIVV verdicts cover the
    whole.
11. **Rendered verification** — surfaces are verified rendered
    (geometry and screenshots tracked across the platform, recorded
    for review), in the non-cloud browser where a live surface
    exists, with expected-versus-actual counts where counts apply.
    Tests alone never certify a page.
12. **Completion report (§15)** — names the one home, the registered
    operations, the generated doors, the manifest version, and what
    was retired, verified on fresh main, with merged stated split
    from deployed.

## Three-document sync

Every capability slice updates its capability doc
(`docs/supra/<capability>.md`), design doc
(`docs/architecture/solution/<capability>-design.md`), and SupraWays
(`docs/supra/supraways/<capability>-supraway.md`) in the same PR, and
points at this composition design where the slice composes into a
solution. Documentation rides the code PR that implements it; there
are no documentation-only PRs.

OODA + Opportunity Hunt composition (#7743, 2026-12-20): both
research consumers compose identity/environment/selections
through the one SupraSet PlatformContext resolver and SupraReg
catalogue pickers via `src/supra/suprares/doors/researchPlatformContext.ts`;
execution stays SupraFlo/job-pipeline, deterministic only,
no agent/Durable Object surface added.

## Consolidated baseline: development process and generation

This solution document is the one consolidated baseline. Exactly three
overlapping documents consolidate here: the SupraHub Development
Process (moved from `docs/agents/`), the full-stack generation
standard substance, and the Application Integration Standard
process/generation substance. Standards remain standards, linked and
applicable below; the Application Integration Standard remains the
normative standard home. Naming standards are not consolidated.
Document promotion is still required. Capability and SupraVia/SupraVe
documents with outdated content are updated in place, not
consolidated.

## Problem

- One capability was hand-written many times: table schema, validation
  schema, API route, MCP tool, catalogue entry, client, UI form,
  tests, docs, permissions. Each copy drifts, renames land in one
  surface and not the others, and aliases accumulate to paper over it.
- A lane could build manual work — hand registries, fake "generated"
  projections, hand `server.registerTool` — and still pass the gates.
  That is how hand doors bypassed the one definition.
- The process was spread across AGENTS.md, the process index, the
  Application Integration Standard, SupraVia, SupraOne, gitops, the QA
  standard and CI/CD docs, with no one document stating the baseline.

## End state

A builder writes **one definition plus the business service** in the
owning capability home. Every other surface — API, MCP, OpenAPI/Scalar,
catalogue, typed client, UI, tests, documentation entries — is
generated from that definition by the one pipeline, served through the
one Hono middleware gateway, and mechanically checked. Anything
hand-written beside the definition fails CI. A surface with no
definition source or no gate rejecting its manual form is a named gap
with an owner and an issue, never a silent manual build.

## Mechanisms and processes first

Mechanisms and processes are built first, before capability expansion.
The sequence for every programme is: (1) this baseline and its gates,
censuses and generation pipeline land and prove red-on-bypass /
green-on-conformance; (2) existing manual families migrate under those
mechanisms, family by family, census strictly down; (3) only then new
capability build expands, scaffolded from the definition through the
mechanisms. No capability slice expands ahead of the mechanism that
governs it, and no lane invents a parallel mechanism while waiting:
it claims the unbuilt mechanism, posts in #agentic-org, and builds it
in serial Merge Queue order coordinated with the mechanism owners.

## Foundational work

A gate alone only rejects. A change conforms only when the right path
is easier than the wrong path, so the foundations below are built
first, serially, in this order. Each mechanism is proven before
capabilities expand on it; proving slices exist only as proof of the
mechanism, and capability migration follows mechanism proof, never
the reverse. Every change then shrinks a named derived census, or it
does not merge.

1. **One definition.** A single `defineOperation` definition per
   operation in its capability home, carrying identity, schema,
   permission, service, execution, audit, UI and test invariants.
   The definition exists in partial form today; identity, data, UI
   and test generation from it are the missing foundation. Every
   surface derives from it; no second authored shape exists.
2. **One generator in continuous integration.** A single registry
   and runner generate every surface from the definition. A drift
   gate exists; generated outputs are still committed by slices and
   the merge queue does not regenerate them, so queue-time
   regeneration is the missing foundation. No private generator, no
   hand-edited generated output.
3. **One gateway registrar.** A single modular Hono middleware chain
   owns validation, identity, tenant and broker checks, limits,
   rate limiting, audit and error format, parameterized from the
   definition, registering both surfaces through
   `registerApiOperations` and `registerMcpOperations`. MCP
   registration exists today; the REST registrar and full middleware
   chain are the missing foundation.
4. **Capability homes and residency census.** Deterministic
   capability code lives in its home behind its barrel, agents as
   thin wrappers, no deterministic work in an agent or Durable
   Object. Homes exist today; the derived residency census ratchet,
   computed differentially against the base, is the missing
   foundation.
5. **Data single source of truth.** Capability-owned tables and
   adapters, schema in Drizzle as the single source of truth,
   validation derived through full drizzle-zod derivation,
   externalized DML/DDL, one owner per table, generated API/MCP as
   the only cross-capability data path. Derivation is enabled;
   complete integration across owned tables is the missing
   foundation.
6. **Configuration externalized and UX-managed.** Every variable,
   default and setting is externalized, configurable and manageable
   through UX in the same slice that adds it, under one configuration
   capability. Configuration is scattered today; the effective-value
   view is the missing foundation.
7. **Generated classified mirrored tests.** Contract, property and
   mirrored suites generated from authored invariants, classified
   and capability-mirrored, with independent verification of
   equivalence when manual tests retire. The gate requiring
   generated mirrored tests exists; configurable verification
   selection is the missing foundation.
8. **Catalogue generation.** The platform catalogue is generated
   from definitions: one registry, one identity per selectable
   thing, one validating reader, one resolution path. Registration
   is marker-only in places today; real registration and consumption
   are the missing foundation.
9. **Naming mechanism.** Names are derived mechanically from slug,
   entity and operation under the naming standard; hand-carried
   names, aliases and duplicate spellings are rejected.
10. **Security foundation.** Permission, human approval and audit
    declared in the definition and enforced once at the gateway,
    default-deny, identical semantics on every surface.
11. **UI generation.** Navigation, routes, forms and sections
    generated from the definition and consumed through the generated
    client; custom presentation only where it earns its place.
12. **Deprecation and archive proof.** Every replaced manual or
    legacy surface exits by proof: successor generated and consumed,
    zero callers in both directions, evidence record, deprecation
    marker, path-mirrored archive. The process exists today;
    automated proof and closure are the missing foundation. Nothing
    is deleted outright; nothing legacy is kept alive by alias or
    bridge.
13. **Documentation synchronization and this baseline.** Code and
    its documents change in the same change, mechanically checked,
    and this solution document is the one baseline every programme
    follows and optimizes.

### Foundations assessment — gaps blocking conformance

| Gap | Owner | Serial position | Census shrink |
|---|---|---|---|
| Gate alone rejects; right path not yet easier than wrong path — scaffolding from the definition is the next mechanism | CFO | First, with the gate | Manual-surface census down |
| One definition partial; identity, data, UI and test generation missing | CTO | After scaffolding | Hand-definition census down |
| Generator drift gate exists; merge queue does not regenerate generated outputs | CTO, CDO, CISO | After definition | Manual generated-edit census down |
| Gateway MCP registration exists; REST registrar and full middleware incomplete | CFO, CBO, CTO | After generator | Hand-door census down |
| Capability homes exist; residency census ratchet differential | COO, after the gate | After gateway | Manual-outside-home census down |
| Drizzle single source of truth and drizzle-zod derivation enabled; integration incomplete | CTO | With data foundation | Hand-validation census down |
| Configuration scattered; effective-value view missing; configuration owner to be named, COO as consumer | Owner unnamed, COO consumer | With configuration foundation | Scattered-config census down |
| Generated mirrored tests gate exists; configurable verification selection missing | CISO, CTO | With generated tests | Manual-test census down |
| Catalogue registration marker-only in places; real registration and consumption incomplete | CTO, CDO | With catalogue generation | Marker-only census down |
| Deprecation and archive process exists; automated proof and closure incomplete | CFO, CLO | With legacy exit | Unproven-archive census down |
| Documentation synchronization and this baseline | COO, CFO | Continuous, every change | Stale-document census down |

COO foundation slices in sequence: residency census ratchet,
gateway consumer verification and remaining COO-home door families
after the gateway mechanism, and this foundations section.
Conformance accelerates when each owner lands their mechanism in
serial order and every following change shrinks the named census.

Proof per mechanism is uniform: generated output committed with the
definition, planted bypass or drift failing continuous integration,
derived census delta named and strictly shrinking, required checks
green by name, serial Merge Queue, and Docker, Scalar and MCP
Explorer live proof after merge. Merged is not live-proven, and
deployed state is always named separately.

## The sequence

1. **Regression, fleet, existing mechanism first.** Check whether
   code/data/config has regressed; document RCA/fix as first priority.
   Read the fleet channel and live GitHub record. Search existing
   issues, PRs, and documents by capability, product, file area, and
   mechanism concept. Name the one existing home and owning lane for
   every reusable mechanism before writing code. Claim the slice in
   #agentic-org before starting; publish the issue/PR on GitHub at the
   first real boundary. Authorization to fix a gap is not authorization
   to invent the mechanism that fills it.
2. **Capability home, one responsibility, frameworks first.** Code lives
   once in its capability home (`core/`, `ports/`, `adapters/` behind
   one barrel), consumed through ports only. One single responsibility
   per class/file; a slice touching an oversized file extracts the
   responsibility it touches. Gang of Four, SOLID and GRASP patterns
   name the structure; libraries/frameworks before custom code. Agents
   are thin think wrappers over deterministic APIs/MCPs and own no
   data, logic, config, or surfaces. Fully off Durable Objects:
   nothing calls a DO; DO code exits by deprecation proof.
3. **Define once.** Every operation is declared once with one
   `defineOperation` definition in the owning capability (section
   below). No second authored shape: the SupraReg catalogue entry is a
   generated projection of the definition, never a parallel
   declaration.
4. **Never hand-build what generation owns.** No hand-built registries,
   catalogues, doors, routes, MCP registration (`server.registerTool`),
   clients, forms, or tests that generation owns. No fake "generated"
   projections, no retired `scope`/`inputSchema`/`outputSchema`/
   `handler` shapes, no renaming a hand registry to `operations.ts` to
   look generated. A name is not generation; only the one pipeline's
   output is.
5. **CI generates every surface.** The one generation pipeline generates
   REST, MCP, OpenAPI/Scalar, catalogue, typed client, UI, and tests
   from the definition. Drift between definition and generated output
   fails the build. Generated output is never hand-edited.
6. **One gateway.** Generated definitions register through
   `registerApiOperations` / `registerMcpOperations` and the one Hono
   middleware gateway. Validation, identity, tenant/broker checks,
   limits, rate limit, audit, and error format happen once there,
   parameterized from the definition. Copilot uses MCP client to MCP
   server over MCP protocol only, never in-process. Hand-built doors
   (`defineDoor`, `registerDoors`) are deprecated names: the survivor
   mechanism is the gateway operation definition.
7. **Data and config.** Drizzle schema is the single source of truth;
   deterministic state lives in D1/R2, never in a Durable Object or an
   agent. Every variable/default is externalized, configurable, and
   manageable through UX in the same slice that adds it. Everything is
   multi-tenant. No fixed dates anywhere.
8. **Generated tests, manual retirement, census shrink.** Tests are
   generated, classified, and capability-mirrored
   (`tests/supra/<capability>/<level>/`). Every PR retires manual
   equivalents title-preserved and shrinks a named derived census;
   manual surfaces/tests/hand doors/NLQ/DO counts never increase. No
   manual pins, no hand-maintained lists.
9. **Documentation minimum plus relevant.** Capability doc, SupraWay
   doc, plan, and solution doc are the minimum for a capability slice,
   never a cap; every other relevant document is identified and
   updated in the same PR. Documents ride the code PR; no standalone
   docs PR, no documentation for work that never landed.
10. **Proof before merge, live proof after.** Impacted tests and
    preflight locally first; adversarial bypass cases must fail the
    Policy Gate; required CI green by name; serial merge queue only,
    no merge windows. After merge: Docker live proof through Scalar,
    MCP Explorer, and customer journeys. Merged is not live; production
    deploy state is named separately, never assumed.

## The one definition

One `defineOperation` per operation, in the owning capability folder,
carrying everything generation and the gateway need:

- **Identity:** immutable operation identity (consumers bind by it, so
  a rename has no consumer effect), capability slug, entity, operation
  verb, owner lane, hub, SupraOne identification.
- **Schema:** one field-level Zod input/output schema per operation —
  no JSON schema work, no second validation shape.
- **Permission:** scope, HITL requirement with proposer ≠ approver,
  default-deny, exact operation identity on allow and deny.
- **Service:** named service behind its port; the definition declares,
  the service executes; deterministic code never calls agentic code.
- **Execution:** sync or queued, limits, rate limit, idempotency,
  pagination, error format — enforced once by gateway middleware.
- **Audit:** SupraAud record on allow and deny, identical API/MCP
  semantics.
- **UI:** field labels, form/section fields and route identity for the
  generated SupraExp surface; custom components only where
  presentation earns it.
- **Test invariants:** authored invariants only; contract, property
  and mirrored suites are generated from them.

## Naming

Naming follows the one naming standard — CDO draft
`docs/architecture/standards/naming-standard.md` in PR #8772, fleet
feedback via the document — covering capability, table, operation,
API, MCP, UI, service, job and event, mapped as slug + entity +
operation generating every surface name. Settled today and not
reopened by the draft:

- API and MCP names derive from the one definition:
  `api_<slug>_<operation>` / `mcp_<slug>_<operation>`, identical
  remainder, underscore separator, short capability slug (for example
  `api_tik_*` / `mcp_tik_*`, `api_tap_*` / `mcp_tap_*`).
- Grandfathered live names (for example SupraPub `pub_*`) are recorded
  once in the definition, never renamed casually and never aliased.
- Resource paths follow the SupraVia resource-path grammar
  (supravia-SW-10): generated from the typed resource declaration
  under `/api/v2/<slug>/...`, method carries the verb.
- Code file/type/function/test naming follows
  `docs/architecture/domains/code/11-coding-and-naming.md`; branch,
  issue and PR naming follows gitops/deliver rules
  (`feat/<issue>-<short-description>`).

Recorded conflicts for CDO/CTO ruling in PR #8772, not silently
adopted: the draft's full-slug examples (`api_supratap_list_datasets`)
against settled short slugs (`api_tap_*`); its branch example
(`feat/supratap-dataset-list`) against the delivery branch rule; its
kebab file naming against the code naming standard
(`camelCase.ts` / `PascalCase.tsx`). Until ruled, settled naming
above governs new work.

## Data

- Drizzle table definition in the owning capability folder is the
  table truth; one owner per table, no projections or copies, 3NF
  minimum, DML/DDL externalized, nothing DML/DDL in code.
- Full drizzle-zod derivation (owner enabled 2026-12-26): validation
  schemas derive from the canonical table, pick/omit/extend inside
  the one definition, never the raw stored row; table-less operations
  use plain Zod. Implemented once in the SupraOps generation pipeline
  (#8163); capabilities do not import drizzle-zod directly. Generated
  drift/conformance gate; hand validation exits by deprecation proof.
- Schema files are generated by drizzle-kit into
  `src/data/migrations/` — call them schema files, not migrations; no
  hand-written DDL, no rows copied on a move.
- Each capability owns its data adapters/ports in its folder; other
  capabilities consume generated API/MCP through the gateway only.
  SupraTap is the one data ingress; no direct providers.
- Broker/provider neutrality: `brokerId` and `dataProviderId` are
  independent tenant selections; no silent provider fallback.

## Generation pipeline and generated surfaces

One pipeline, one registry/runner (`gen:all` / `gen:check`), owned by
CTO (#8116 single owner), built by CDO (#8163), catalogue/census/
barrels module by CISO (#8152–#8155), consumed by every lane. No
parallel generator, definition, gateway or gate. From the one
definition it generates:

| Surface   | Generated artifact                                   |
| --------- | ---------------------------------------------------- |
| API       | Hono route + OpenAPI operation, Scalar docs page     |
| MCP       | MCP tool registration through the gateway registrar  |
| Catalogue | SupraReg entry derived from the definition           |
| Client    | Typed client consumed by UI, Copilot, capabilities   |
| UI        | SupraExp form/section fields from the field schema   |
| Tests     | Contract, property and capability-mirrored suites    |
| Docs      | Document index entries; capability/SupraWay sync     |
| Data      | Schema files and drizzle-zod validation derivation   |

`gen:check` in CI fails on drift, stale generated output, or a
hand-edited generated file. Planted drift must fail before the
pipeline is claimed proven.

## One Hono middleware gateway

Doors and NLQ are deprecated/archived, replaced by one Hono middleware
gateway built once, lossless and additive (#8769, under #8167).
Modular, externalized, parameterized — Gang of Four / SOLID / GRASP,
never a monolithic register. Middleware owns once, parameterized from
the definition: validation, user/tenant/broker checks, limits, rate
limit, audit, error format. Hono built-ins are adopted where they fit
(CTO #8706 disposition after the mechanism lands); custom middleware
names why a built-in does not fit. Copilot reaches MCP over protocol
only. SupraTik and SupraTap are the proving slice; family migration
order and status live in `docs/supra/supravia.md`.

## Security, UI, tests

- **Security:** permission, scope and HITL are declared in the
  definition and enforced by SupraSec/SupraAud through the gateway —
  default-deny, exact identity, audit allow and deny, credentials as
  references only, no generated bypass.
- **UI:** third generated surface. SupraExp renderer consumes the
  generated client and field schema; surfaces registered once,
  identity from SupraWho, enforcement by SupraSec, audit by SupraAud.
  UX URLs are `?tab=<id>` on the app; never API URLs to the user.
- **Tests:** generated contract/property/mirrored suites (#8714 →
  #8715), fast-check, Vitest, Playwright, Stryker mutation strength,
  SupraIVV independent verdict. Manual tests retire title-preserved;
  the manual-test census only shrinks.

## Gates and censuses

Mechanisms first: a standard without a gate is a named gap. The one
Policy Gate rejects hand registries/catalogues/doors, fake generated
definitions, hand `registerTool`, manual pins/lists/baselines, and
Generation-declaration abuse; derived censuses — manual surfaces,
manual tests, hand doors, NLQ files/callers, DO bindings/classes/
callers — are computed base-versus-head, never increase, and shrink
on touch or the PR names mechanically-none with a verified Ratchet
declaration. Adversarial bypass fixtures must fail red before the
gate is claimed green. Waivers require owner, reason, compensating
control and expiry; expired waivers block.

## Entire generation process and pipeline

The entire generation process is documented here, end to end, in one
place. The naming standard remains a separate standard and is the
source that helps define exactly what can be generated: every named
thing in its categories is a generated layer below, derived from the
one definition, never hand-carried.

Pipeline stages, in order, for every capability and every change:

1. **Author.** Edit only the definition, the business service behind
   its port, and capability data adapters. Nothing else is authored.
2. **Validate definition.** Schema, identity, naming, permission,
   service, execution, audit, UI and test invariants are checked as
   one definition; an incomplete definition fails before generation.
3. **Generate.** The one pipeline registry/runner generates every
   layer in the table below from the definition and the naming
   standard categories, in dependency order: identity and catalogue,
   data and validation, API and MCP, client and UI, tests, docs,
   observability and operations artifacts.
4. **Drift check.** Regeneration in continuous integration must
   reproduce the committed generated output exactly; drift, stale
   output or a hand-edited generated file fails.
5. **Gate.** Policy Gate and censuses reject every manual form in the
   table; touched manual census shrinks strictly or proves
   mechanically none.
6. **Register and serve.** Generated API/MCP operations register
   through the one Hono middleware gateway; catalogue, client and UI
   consume the same generated identity.
7. **Prove.** Generated tests, planted bypass/drift failure, required
   checks green by name, serial Merge Queue, then Docker, Scalar and
   MCP Explorer live proof. Merged is not live-proven.
8. **Retire.** Replaced manual forms exit by deprecation proof and
   path-mirrored archive; censuses record the shrink.

### Generated layers

| Layer | Definition source | Generated artifact | Naming rule | Gate / census | Manual form retired | Owner / gap |
| ----- | ----------------- | ------------------ | ----------- | ------------- | ------------------- | ----------- |
| Capability, hub | Capability definition identity | Registry entry, placement, barrel | Naming standard: capability/hub | Residency census, catalogue gate | Hand placement lists | CEO/CTO |
| Table, column | Data definition | Schema files, validation derivation | Naming: table/column | Drift check, hand-schema census | Hand DDL, hand Zod | CDO/CIO |
| Operation | Operation definition | API + MCP + catalogue + client | Naming: operation, slug+entity+operation | Manual-surface census | Hand registry | CTO/CFO |
| File, folder, document | Capability/definition identity | Homes, document indexes, docs stubs | Naming: file/folder/document; code naming standard | Generated index stale check, doc-sync | Hand indexes | CEO/COO |
| Config, setting, env | Definition/config declaration | Externalized config, UX setting | Naming: config/setting/env | No-hardcoding gate | Hardcoded defaults | Capability owner |
| Permission, role, identity | Definition permission | Scope, role, principal registry | Naming: permission/role/identity | Security proof, default-deny | Hand scope lists | CISO |
| API, endpoint | Operation definition | Hono route, OpenAPI, Scalar | Naming: API/endpoint, identical remainder | Hand-door census | Hand routes | CFO/CTO |
| MCP | Operation definition | MCP tool via gateway registrar | Naming: MCP, identical remainder | registerTool ratchet | Hand registration | CFO/CBO |
| Client | Operation definition | Typed client | Naming: generated client | Bundle boundary, drift | Hand client/types | CTO/CPO |
| Test | Test invariants | Contract/property/mirrored suites | Naming: generated test | Manual-test census strictly down | Hand tests/pins | CTO/CISO |
| Issue, PR, branch | Delivery declaration | Issue/PR/branch identity | Naming: planning/delivery; delivery rule governs branch form | Delivery gates | Ad-hoc naming | Owning lane |
| Migration, seed | Data definition | Schema files, seed artifacts | Naming: migration/seed | Drift check | Hand schema files | CDO |
| UI route/component | UI fields in definition | Nav, route, form, section | Naming: UI route/component | Manual UI seam census | Hand forms/nav lists | CPO |
| Service, job, schedule, workflow | Service/execution declaration | Service binding, job/schedule/workflow registration | Naming: service/job/schedule/workflow | Dispatch registry census | Hand dispatch registries | CAIO/COO |
| Queue, topic, event | Event declaration | Queue/topic binding, event schema | Naming: queue/topic/event | Schema validation gate | Hand event shapes | CTO |
| Exception, error, message | Outcome declaration | Error/message catalogue entries | Naming: exception/error/message | Outcome catalogue gate | Raw throws/messages | CISO/CTO |
| Metric, log, trace, cache | Observability declaration | Metric/log/trace/cache identity | Naming: metric/log/trace/cache | Observability census | Hand observability names | CISO/COO |
| Catalogue, report, export | Definition identity | Catalogue entry, report/export artifact | Naming: catalogue/report/export | Manual catalogue census | Hand catalogue/report lists | CISO/CDO |
| Deployment, infrastructure | Deployment declaration | Environment/release/workflow artifacts | Naming: deployment/infrastructure | Deployment gate, Docker proof | Hand deployment config | COO/CDO |
| Performance | Budget declaration | Budget checks, load artifacts | Naming: performance | Performance gate/census | Unbudgeted surfaces | CDO/COO |
| Observability, operations | Operations declaration | Alerts, runbooks, incident identity | Naming: observability/operations | Operations census | Hand runbook/alert lists | COO/CISO |
| Registry | Definition identity | One-Way registry entry, generated index | Naming: identity/registry | Catalogue/registry gate | Hand registries | CTO/CISO |
| Security | Permission/HITL/audit declaration | Gateway enforcement, audit records | Naming: permission/role | Security proof consumer | Per-surface auth wrappers | CISO |
| Data | Data definition | Tables, adapters consumed via generated API/MCP | Naming: table/column | Residency/data census | Cross-capability table reads | CDO/CIO |

### Applicable standards in the generation process

Standards remain separate, applicable and part of the process, linked
not consolidated. Each applies at the pipeline stage named:

| Standard | Layer generated | Pipeline stage | Gate / census | Owner |
| -------- | --------------- | -------------- | ------------- | ----- |
| Naming | Every named layer above | Author, generate | Naming conformance, hand-name census | CDO |
| Organization/layout | Capability/folder/file homes | Author | Residency census | CDO/COO |
| Generation | All generated surfaces | Generate, drift check | Drift gate, manual-surface census | CDO/CTO |
| Performance | Budgets, load artifacts | Validate, prove | Performance gate | CDO |
| Deployment/infrastructure | Deployment artifacts | Register, prove | Docker proof | CDO/COO |
| Data | Tables, validation, seeds | Generate | Drift, hand-schema census | CDO |
| Identity/security | Permission, role, audit | Validate, serve | Security proof | CISO |
| UX/accessibility | UI route/component/form | Generate | UI seam census | CPO |
| Quality assurance | Generated tests | Generate, prove | Manual-test census | CISO |
| Observability | Metric/log/trace/alert | Generate, serve | Observability census | CISO |
| Operations/release | Runbook, release, incident | Prove, retire | Operations census | COO |
| Documentation | Docs, indexes | Generate, gate | Doc-sync, index stale check | CISO/CEO |
| Enterprise architecture | Hub/capability placement | Author | Placement census | CEO |
| Agentic AI | Agent dispatch surfaces | Generate, serve | Dispatch registry census | CAIO |
| Business/requirements | Capability/product identity | Author | Definition completeness | Owning lane |
| Privacy/regulatory | Data classification, retention | Validate, serve | Privacy gate | CLO |
| Supply chain | Dependency artifacts | Generate, gate | Dependency review | COO |
| Portable SQL | Data access dialect seam | Generate | Dialect-seam rules | CDO |
| Technology-agnostic | Definition vs technology binding | Author, generate | Standard conformance | CTO |
| Code standards | File/type/function/test naming, API/MCP/design/structure rules | Author, generate | Code census, architecture rules | CTO |

## Mechanical enforcement, surface by surface

Previously manual work is not retired by instruction; it is retired by
a generated successor, a derived census that only shrinks, and a gate
that rejects the manual form. A new capability is scaffolded from its
definition only — the generator creates the surfaces below, and a
hand-written surface fails the named check. Every PR touching a manual
surface shrinks its derived census strictly, or proves mechanically
none with a verified Ratchet declaration. No manual pin, list or
baseline anywhere: every census is derived from the tree base-versus-
head. Waivers require owner, reason, compensating control and expiry;
an expired waiver blocks the change.

| Surface | Manual form (rejected) | Generated successor | Derived census | Gate rejecting manual form | Deprecate/archive proof | Owner / issue |
| ------- | ---------------------- | ------------------- | -------------- | --------------------------- | ----------------------- | ------------- |
| Catalogue / registry | Hand `*_OPERATIONS` registry, fake `*_GENERATED_DEFINITIONS` | SupraReg projection of `defineOperation` | Manual-surface census, content scan `src/**` | Policy Gate (u); (q) generation declaration | Successor consumed, zero callers both ways, `.deprecated.ts`, `archive/` path-mirrored | CTO #8116, CISO #8152–#8153 |
| API route | Hand route/handler, hand OpenAPI | Gateway `registerApiOperations` from definition | Hand-door census | (u), (q), gen:check drift | Same proof; consumers migrate same PR | CFO #8769, CTO #8578 |
| MCP tool | Hand `server.registerTool`, `registerDoors` families | Gateway `registerMcpOperations` from definition | registerTool census, shrinking ceiling | (v) approved-registrar ratchet, (u) | Same proof; no aliases | CFO #8769, CBO #8333 |
| Client | Hand client/types copied from schema | Typed client generated from definition | Hand client seam census | (p) client bundle boundary, gen:check | Same proof | CTO #8157, CEO #8450 |
| UI | Hand form/fields duplicating schema | SupraExp generated form/section | Manual UI seam census | (u), (q), doc-sync | Same proof | CPO #8720 |
| Data / validation | Hand Zod duplicating table, hand DDL | Drizzle table + full drizzle-zod derivation, generated schema files | Hand-schema census | gen:check drift, (q) | Same proof; no rows copied | CDO #8163, CIO slices |
| Tests | Hand tests, manual pins/lists | Generated contract/property/mirrored suites | Manual-test census strictly down | (r) generated delta, (n) no manual pins | Title-preserved retirement on generated equivalence | CTO #8714 → #8715, CISO SupraIVV |
| Docs | Hand index, stale restatement | Generated document indexes, doc-sync map | Unindexed/stale document census | doc-sync check (o), generated index stale check | Move with references updated; old home removed | CEO index, COO process |
| Residency | Deterministic code in agent/DO, wrong folder | Capability home behind barrel, gateway consumption | Residency census | Residency ratchet | Zero DO callers both ways, archive proof | COO #8716 |
| NLQ / command layer | NLQ routes, legacy command handlers | Copilot + MCP through gateway, generated operations | NLQ/command census | (u), dependency-cruiser no-nlq/no-legacy-command | Same proof | CPO #7793, CFO #8769 |
| Security | Hand scope lists, per-door auth wrappers | Definition permission enforced by gateway/SupraSec | Hand security surface census | (u), SupraSec proof consumer | Same proof; audit allow+deny proven | CISO #8154–#8155 |

Honest gaps where the gate does not yet cover the surface, named not
hidden: MCP generation platform-wide and the full gateway middleware
chain are building in #8769; catalogue generation and drift proof in
#8116/#8152; generated client/UI consumption in #8157/#8720; residency
ratchet in #8716; conformance evidence in #8450; naming-standard
conflicts in PR #8772. Until each lands, that surface is a named gap
with the owner above — new manual work there still shrinks on touch
and never increases the census.

## Migration, deprecation, archive

Family by family, consumers migrate in the same PR as the rename or
migration. Deprecated code is never deleted: successor proven
better-or-equivalent and consumed, zero callers both ways, evidence
record, rename to `*.deprecated.ts` with a superseded-by marker, then
repo-root `archive/` path-mirrored. No aliases, bridges, fallbacks or
legacy routes kept alive. Refactor, move and split on touch; Policy
Gate findings in touched code are fixed in the code, not in the gate.

## Delivery and live proof

Existing work merged and closed before new work. One issue, one
branch `feat/<issue>-<short-description>`, draft PR early, lane label
on every PR, local rebase onto latest main before opening and whenever
main moves, preflight with the repo Node version, required checks
green by name, serial Merge Queue only — no merge windows, no parallel
enqueue, never over red, never direct to main. Slack start/finish in
#agentic-org naming issue/PR. After merge: Docker parity, Scalar for
APIs, MCP Explorer for tools, customer journeys. Merged is not
deployed and not live-proven; deploy state is named separately.

## Ownership, status, gaps

| Slice                                         | Owner / issue                                |
| --------------------------------------------- | -------------------------------------------- |
| Generation platform, definition, standard     | CTO — #8116, #8578, #8157, #8714 → #8715     |
| Hono middleware gateway mechanism             | CFO — #8769 under #8167; CTO review, CBO     |
| Generation pipeline, naming standard          | CDO — #8163, #8718, PR #8772                 |
| Catalogue/census/security proof               | CISO — #8152 → #8153 → #8154 → #8155        |
| Residency ratchet, consumer/Docker proof      | COO — #8716; SupraTik/SupraPub consumers     |
| Generated UI consumption                      | CPO — #8720 after #8157                      |
| Manual dispatch registry retirement           | CAIO — #8721                                 |
| Generated census, registerTool ratchet        | CBO — #8719, #8333                           |
| Conformance evidence mechanism                | CEO — #8450; standards index owner           |
| Proof-close, deprecation evidence             | CLO                                          |
| Owned-table/schema slices                     | CIO with CDO                                 |

Status is verified live on GitHub, never repeated from this document:
a draft, a filed issue or a merged docs change is not implemented.
Named gaps today include the gateway middleware chain and MCP
generation (#8769), definition-schema alignment (#8578), catalogue
generation (#8152), naming-standard conflicts (PR #8772), and stale
door terminology in capability documents, each with the owner above.

## Optimization loop

SupraOne is the operating model: Create on reuse proof, Survivor on
evidence, Deprecate on proof better-or-equivalent, Archive on
evidence. The daily duty proves SupraOne with mechanically generated
proof — gate results, census deltas, dispositions — and files
improvement sub-issues only for verified gaps, discussed before
working. Every optimization that changes this baseline updates this
document in the same PR as the proving code/gate, with doc-sync
owning documents checked against `config/doc-sync-map.json`.
Documentation is promoted to GitHub the same day; a local-only
document older than a day is a failure. This document is the baseline
everybody uses, and the record of how it keeps getting better.

## Consolidation: exactly three documents into one

Exactly three overlapping documents consolidate into this one
full-stack standard for building a generated application:

| Consolidated document | Disposition |
| --------------------- | ----------- |
| `docs/agents/suprahub-development-process.md` | Moved here and expanded; old path removed in #8773 |
| PR #8774 `docs/architecture/standards/full-stack-generation-standard.md` | Substance folded here; does not land as a separate document |
| `docs/architecture/standards/application-integration-standard.md` | Normative requirements, capability definition, technology matrix, process/gate, enforcement and gaps folded here; source becomes pointer-only, then proof-based deprecated/archive after successor consumed and references updated (CTO owner) |

Naming documents are **not** consolidated: naming standards remain
standards in their own home, linked from Naming above. Document
promotion is still required: documentation created is promoted to
GitHub the same day, riding the code PR. Every capability document
and every SupraVia/SupraVe document with outdated content is updated
in place, not consolidated; capability/design/SupraWays documents
keep capability-specific facts and link here for the process.

Folded normative requirements from the Application Integration
Standard: one field-level schema per operation is the single
definition, exact same operation string after `api_`/`mcp_` prefix,
consumers bind by immutable identity; consumption across boundaries
through generated API/MCP/client/catalogue only, no deep imports, no
reading another capability's tables, no aliases; auth scope, errors,
pagination, idempotency, versioning, audit, quota and tool annotations
are in the definition; mutating receivers idempotent, bounded backoff
with jitter, circuit breakers and rate limits on external connectors;
events structured, correlation-identified, schema-validated, additive
change tolerated, unknown critical fields rejected by name; advertised
surfaces are implemented surfaces, runtime-pinned. Standards adopted:
DDD, hexagonal ports/adapters, Enterprise Integration Patterns,
OpenAPI 3.1, MCP, RFC 9110 resource paths. Patterns: Facade, Adapter,
Strategy, Decorator, Chain of Responsibility; SOLID and GRASP as in
the sequence. Technology matrix: identity → SupraReg catalogue,
operations → Hono/`@hono/zod-openapi`/Scalar and `@hono/mcp`, data →
Drizzle/drizzle-kit/drizzle-zod/D1, UI → SupraExp, tests →
fast-check/Vitest/Playwright/Stryker/SupraIVV, generation → SupraOps
modular scripts with ts-morph, ast-grep, Knip, dependency-cruiser,
Prettier; gates and residue per Mechanical enforcement above.

## Governing documents

Detail lives in these homes; they link back here for the process and
do not restate it.

| Document                                                                                                  | Owns                                                                                                     |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [`AGENTS.md`](../../../AGENTS.md)                                                                         | Entry point and mandatory orientation; points here and to the master index                               |
| [`process-index.md`](../../agents/process-index.md)                                                       | Master index of agent process documentation; which document owns each process                            |
| [`application-integration-standard.md`](../standards/application-integration-standard.md)                              | One capability/operation definition, generated surfaces, gateway, ports/adapters, definition conformance |
| [`supravia.md`](../../supra/supravia.md)                                                                  | Gateway/generation model; hand doors and NLQ deprecated                                                  |
| [`supraone.md`](../../supra/supraone.md)                                                                  | One implementation: reuse proof, survivor, deprecate/archive on evidence, fleet coordination             |
| [`gitops.md`](../../agents/gitops.md)                                                                     | GitHub delivery only: issues, branches, PRs, CI, Policy Gate, merge queue, superseded proof              |
| [`quality-assurance-standard.md`](../standards/quality-assurance-standard.md)                                          | Test levels/types, classification grammar, generated/mirrored tests                                      |
| [`supraivv-solution.md`](supraivv-solution.md)                                                | Surface testing map and live proof (API, MCP, UX, Copilot, autopilot, scheduler, webhooks, journeys)     |
| [`documentation-promotion.md`](../../agents/documentation-promotion.md)                                   | Same-day promotion; capability + SupraWay + plan + solution minimum plus every relevant document         |
| [`cicd.md`](../domains/infrastructure/cicd.md)                                                            | Generation drift, gates, CI machinery, Docker proof                                                      |
| [`engineering-process.md`](../../agents/engineering-process.md)                                           | TDD, reuse, derived invariants and generated census over hand-maintained lists                           |
| [`deprecation-process.md`](../../agents/deprecation-process.md)                                           | Deprecate/archive only on proven better-or-equivalent successor, zero callers, evidence record           |
| [`regression-discipline.md`](../../agents/regression-discipline.md)                                       | Regression check first, RCA/fix as first priority                                                        |
| [`repository-reconnaissance.md`](../../agents/repository-reconnaissance.md)                               | Verify repo/issue/PR/document state across refs before claiming absence or completion                    |
| [`skills.md`](../../agents/skills.md)                                                                     | Skill router: for each task, the document that owns it                                                   |
| [`document-index.md`](../../agents/document-index.md)                                                     | Generated document indexes; an unindexed document is a governance failure                                |
| [`anti-work-loss.md`](../../agents/anti-work-loss.md)                                                     | Superseded work closes only on successor proof, never force-close                                        |
| [`suprahub.md`](../../supra/suprahub.md)                                                                  | Hubs, ownable capabilities and owners, composition, placement                                            |
| [`suprapod.md`](../../supra/suprapod.md)                                                                  | Base platform every capability builds on                                                                 |
| [`supraway.md`](../../supra/supraway.md) + [`supraways/`](../../supra/supraways/)                          | SupraWays catalogue and per-capability ways of building/consuming                                        |
| [`standards.md`](../standards/standards.md)                                                                            | Aspect standards catalogue; enforceable rules per aspect                                                 |
| [`documentation/index.md`](../../documentation/index.md) + [`templates/`](../../documentation/templates/) | Documentation home, lifecycle, and capability/SupraWay/plan/solution/test-plan templates                 |

Per-capability documents follow the minimum in step 9:
`docs/supra/<capability>.md`,
`docs/supra/supraways/<capability>-supraway.md`, the capability plan
under `docs/plans/`, and
`docs/architecture/solution/<capability>-solution.md`, created from
the templates above and updated in the slice that touches the
capability.
