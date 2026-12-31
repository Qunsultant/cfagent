superseded-by: docs/architecture/solution/suprahub-solution.md

# Full-stack design — one solution composed from all capabilities

Status: complete design, 2026-12-17. Issue #7838 (SupraExp #7672,
Composable #7665). Governing way: **suprahub-SW-22** (direct full-stack
generated way) in [`../../supra/supraway.md`](../../supra/supraway.md)
§2, assembling suprahub-SW-1/3/15/16/17/18, supralab §1,
supravia-SW-2/3/5/7/8, gateway naming #7843, and supraexp-SW-2/5/6 by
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
  -> generated v2 API gateway   /api/v2/<slug>/<operation>   api_<slug>_<operation>
  -> generated MCP gateway      mcp_<slug>_<operation>
  -> OpenAPI spec, typed client (platformApiClient), SupraReg
     registration, generated UX sections
direct consumption: UX via platformApiClient, agents via MCP,
capabilities via each other's gateway, schedules via SupraTik,
execution via SupraFlo workflow, records in SupraRec
```

Rules, without exception in a full-stack solution:

- **DO-free.** No Durable Object binding, class, alarm, or storage
  anywhere in the solution. SupraFlo is a workflow and workflow
  execution is correct and required; DO-free does not mean
  workflow-free. Timing arms in D1 and fires from the Worker cron
  handler; no DO alarm exists in the design.
- **No intermediaries.** Caller -> generated gateway -> service. No hop,
  bridge, dispatch, mesh, proxy, normalization step, or handler layer
  between caller and service. The generated gateway authenticates,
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
  layer, gateway, workflow engine, scheduler, and payment leg named
  below are the platform machinery. A solution composes and
  registers; it builds no parallel machinery.
- **Hubs own and compose only.** No hub sits in a call path.
- **Deterministic first, thin agent.** Every capability is a
  deterministic core with gateway; an agent manages it over the same
  gateway and owns no logic, data, schema, or state
  (suprahub-SW-15/16/17/18). Anything an agent can do is doable
  without the agent through its deterministic gateway.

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
| SupraSec | SecHub | `sec` | Identity resolution, membership, policy decision (PDP), gateway audit, secrets. The one security boundary: who -> allowed is decided here. |
| SupraReg | TekHub | `reg` | Registration and canonical pickers: every operation, universe, broker, route, product, and manifest has one registered identity, one validating reader, one resolution path. |
| SupraSet | TekHub | `set` | Configuration: one canonical definition per configurable value, one resolution path, and the one PlatformContext resolver (stable identity/environment/selections, resolved once, cached and versioned). |
| SupraRec | WisHub | `rec` | Records: the single run-ledger contract — run records, stage records, results, delivery and payment evidence, latest/history reads. |
| SupraWho | SecHub | `who` | Identity context only, via port: who is executing, initiated or delegated by whom, for whom, under which tenant/workspace/account scope. SupraSec decides allowed; SupraAud audits. |

### Shared — consumed through ports and gateway by every solution

| Capability | Owner | Slug | Responsibility |
|---|---|---|---|
| SupraPub | TekHub | `pub` | The one delivery/publishing path for completed outputs: channel resolution, send, delivery evidence to SupraRec. |
| SupraPay | FinHub | `pay` | The one payments path: gate, charge or cover, verify, receipt, compensate, reconcile. The deterministic gate computes in D1; arithmetic and authorization are never agent-decided. |
| SupraVia | TekHub | `via` | Gateway generation and consumption: define once, generate API gateway + MCP gateway + catalogue + OpenAPI + typed client; named gateway, explicit routes, fail-closed unmatched paths. |
| SupraSku | BizHub | `sku` | Product master: products as managed items, product codes, lifecycle (propose -> build -> optimize -> retire), product <-> capability mapping. ExpHub consumes and renders; it never owns SupraSku. |
| SupraDoc | TekHub | `doc` | The one report-generation path: parameterized generation of every run's report outputs in every format; SupraPub delivers what SupraDoc generates. |
| SupraSub | FinHub | `sub` | Subscriptions and entitlements: what a consumer's plan includes, checked the same way for every capability; invoices and refunds as financial records, money moved by SupraPay. |
| SupraExp | ExpHub | `exp` | Experience: the one shell every surface renders through; persona-composed, schema-generated UX; Fluent through the one seam (sole `@fluentui` importer, pin-enforced; the seam passes through, Fluent renders). |
| SupraSrv | OpsHub | `srv` | The one serve (pull) path: documents and artifacts are pulled through serve gateway by every hub; no hub builds its own pull path. |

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
| SupraAud | SecHub | `aud` | Judgement: performance evaluation, alpha-decay auditing, coded failures, verdicts over ledger evidence, gateway audit events. |
| SupraIVV | SecHub | `ivv` | Independent verification and validation: selective capability suites, pins and censuses, preflight, nightly verdicts (suprahub-SW-21). |
| SupraPre | GRCHub | `pre` | Deterministic pre-execution and real-time risk: limits, circuit breakers, kill switches. Its product is the refusal, by name. |
| SupraExe | OpsHub | `exe` | Broker order execution: orders and fills as an authorized step inside a SupraFlo run, never a second engine. InvHub requests; OpsHub performs; SupraPre gates; SupraCap sizes. |
| SupraSyn | RSIHub | `syn` | Tool and code synthesis: agents writing, testing, and registering new tools, parsers, and indicators through the same gateway and registry. |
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
| `workflows` | SupraFlo workflow definitions the solution submits: stage list, each stage an operation or capability gateway, retry/cancel policy. |
| `records` | SupraRec record kinds the solution writes and reads (run, stage, result, delivery, payment evidence). |
| `reports` | SupraDoc report declarations: format set, source record kind, serve path (SupraSrv), delivery channels (SupraPub). |
| `payment` | Priced operations with their SupraSku product reference and entitlement; unpriced operations declare `free` explicitly. Every operation declares one or the other. |
| `data` | Drizzle tables the solution owns, each owned by exactly one capability; non-owners read and write through that capability's gateway only. |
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
| `apiName` / `mcpName` | Generated: `api_<slug>_<operation>` / `mcp_<slug>_<operation>`; path `/api/v2/<slug>/<operation>` (gateway naming #7843). |
| `method` | `get` for reads, `post` for writes and submissions, `delete` for removals. |
| `audience` | Exactly one of `consumer`, `tenant`, `platform`, `admin` (see Identity and persona enforcement). |
| `scope` | `read` or `write`; declared on the operation, enforced at the gateway, and declared to the MCP permission ports for the MCP gateway. |
| `input` / `output` | One field-level Zod schema each (params, query, body as applicable). No `looseObject`, no untyped row, no document-only schema: schemas enforce at the gateway, and the response is projected to the declared output schema with undeclared fields stripped. Binary outputs declare `binary` and pass through unprojected. |
| `successStatus` | `200` default; `201` create; `202` accepted for workflow submission. |
| `execution` | `sync` (answered by the service at the gateway) or `workflow` (submitted to SupraFlo, answered `202` with the run reference). |
| `payment` | SupraSku product reference, or `free` (see Payment). |
| `record` | SupraRec record kind written, or `none` for pure reads of registered data. |

Generation from the one definition: API gateway, MCP gateway, catalogue
entry, OpenAPI document, typed client surface, SupraReg registration,
and generated UX sections. Registration is mechanical, part of the
definition, never a separate hand step. Consumption is direct: UX
through `platformApiClient` to the API gateway, agents through the MCP
gateway, capabilities through each other's gateway, schedules and events
through their declared operation references. The browser never speaks
MCP; UX never hand-`fetch`es; identity never comes from a caller
header.

**PDP at the gateway.** Every generated gateway, API and MCP alike, runs
the same policy decision sequence before the service executes:

1. Resolve the caller (SupraSec): session first, then a tenant-bound
   service token; MCP callers resolve at the MCP boundary and the
   resolved caller is carried to the gateway. No caller resolves ->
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
   (SupraFlo); audit at the gateway (SupraAud event with principal,
   operation, audience, scope, decision, record reference); project
   the response to the declared output schema.

The decision is separated from enforcement: SupraSec decides, the
generated gateway enforces, SupraAud records. A denied caller is
indistinguishable from an absent one where the design requires it
(service tokens), and an audit-store failure never converts a deny
into an allow. Secrets are never logged or audited.

## Identity and persona enforcement

Audiences classify every surface, section, and operation:
`consumer`, `tenant`, `platform`, `admin`. A consumer sees research
and execution only — never schedules, workflows, jobs, or worker
runs. Machinery surfaces are `platform`/`admin` composition. The UX
composition filters by audience so a persona is offered only its own
surfaces, and the gateway enforces the same classification server-side:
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
scope-checked at every gateway, and audited like any caller:

| Principal | Resolution | Audience and scope |
|---|---|---|
| Session principal | Wired session validation (`requireAuth`); identity from the session record. | The member's mapped audience; scopes from membership. |
| Service-token principal | Tenant-bound service token, verified against its store; usable only when the server-resolved tenant equals the token's tenant; never administers the service identity. | The token's declared audience (at most `tenant`) and scopes, inside its tenant only. |
| MCP principal | API key or bearer JWT resolved at the MCP boundary; the resolved caller is carried to the operation gateway; kinds with no HTTP-equivalent resolution stay unauthenticated for route operations. | The credential's declared audience and scopes; tool scope declared per operation. |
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
SupraRes registry (`src/supra/suprares/gateway/screenerRoutes.ts`) and
generate `/api/v2/screener/<operation>`, `api_screener_*`,
`mcp_screener_*`, catalogue, OpenAPI, client types, SupraReg
registration, and the generated Fluent form and tables (RJSF + Fluent
theme behind the SupraExp seam). Every operation is audience
`consumer`; the page consumes screener, SupraTik schedule, and broker
position gateway directly via `platformApiClient`; the agent consumes
`mcp_screener_*` directly. Field-level typed rows are the schema
throughout; the universe picker reads the SupraReg catalogue of gateway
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
an operation or capability gateway call under the workflow principal,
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
  (`api_tik_*` / `mcp_tik_*`, one-schema gateway) create, update,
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
history read from records through the capability's gateway, in the one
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
gateway — no shared writable tables, no duplicated tables, no
projections or read-models as a second home. Tenancy is enforced
below the application: every record and table row carries its tenant,
and every gateway query is tenant-scoped by the resolved context.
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

## Payment — one gateway-seam

Payment enters a solution at exactly one seam: the generated gateway.
An operation declares its SupraSku product or `free` in its
definition and the manifest; the gateway's PDP sequence evaluates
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

Every gateway answers failures in one envelope, declared as the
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
2. **Caller migration.** Every caller moves to the generated gateway or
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
generated from routes and tools, and no gateway layer between caller and
service.

## StockHub -> EquityHub replacement

EquityHub is the composed equity surface; StockHub is the legacy
surface it replaces. Replacement is section-for-section and
capability-complete: the manifest classifies all 114 inventoried
sections (82 generated, 32 custom) by kind and audience, every
section renders on EquityHub over the generated gateway, and the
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
the deployed gateway, the manifest version, the schedule arm, and the
record path, and compares expected with actual counts where counts
apply. A change is reported deployed only on that evidence.

## Control — gates and verification

The control is in the build, not in review. Each pin ships a planted
violation proving it bites; a gate that has never failed is not
evidence.

1. **Registry census pin** — every operation is registered in
   SupraReg with its schema, audience, and scope; an unregistered
   operation, a gateway without registration, or a registration without
   a generated gateway fails. The manifest census proves every manifest
   reference resolves and every composed capability's operations are
   classified.
2. **Generation parity pin** — API gateway, MCP gateway, catalogue,
   OpenAPI, client types, and UX sections regenerate from the one
   schema and diff clean; hand-edited generated output and any name
   breaking `api_<slug>_<operation>` / `mcp_<slug>_<operation>`
   fail.
3. **Typed-schema pin** — no `looseObject`, no untyped row, no
   document-only schema; schemas enforce at the gateway and responses
   project to the declared shape.
4. **Direct-consumption pin** — the solution's import graph and
   runtime config fail on a DO binding, class, alarm, or storage
   reference; a legacy `/api/` path outside `/api/v2/`; a
   platform-command import or registration; hand `fetch` in UX; an
   MCP client in the browser; or an intermediary bridge, dispatch,
   hop, or normalization module. SupraFlo workflow submission and
   the Worker cron fire handler pass — they are the execution and
   timing machinery. First instance:
   `tests/screener_direct_gateway_7838.test.ts`.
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
   `free`; the gate evaluates at the gateway for API, MCP, scheduled,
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
    operations, the generated gateway, the manifest version, and what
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
catalogue pickers via `src/supra/suprares/gateway/researchPlatformContext.ts`;
execution stays SupraFlo/job-pipeline, deterministic only,
no agent/Durable Object surface added.

# Consolidated baseline — one full-stack standard

Three overlapping documents consolidated here (user 2026-12-26): development process, full-stack generation standard, application integration standard. Overlapping sources archived proof-based after references updated; no duplicate homes. Standards remain standards; naming standard separate and linked, defining exactly what can be generated. Generated layers: UI, security/HITL/audit, API/OpenAPI, MCP, data/DB/Zod, catalogue, typed client, tests, docs, jobs/events, services.

## Foundational work

Mechanisms and processes are built first. The foundation — one
operation definition, the generation pipeline, the gateway
middleware chain, the gates and derived censuses, and this single
baseline document — is completed and proven before capability or
family migration expands on top of it. A proving slice exists only
as mechanism proof: it demonstrates the foundation end to end on a
real consumer, it does not substitute for the foundation, and its
residue is named separately from foundation completeness. No new
capability work starts on an unproven mechanism; no mechanism is
claimed done from documentation, registration, or a first consumer
alone. Foundation work is judged by mechanical proof: gates reject
the bypass, generated surfaces derive from the one definition,
censuses shrink by derivation, and the merged result is exercised
live before it is called proven.

## Problem

Manual work duplicated every surface: hand registries, hand gateway,
hand MCP registration, hand clients/forms/tests, manual pins and
censuses. A lane could build non-conforming work and pass the gates
(proven 2026-12-25: hand registry with retired fields and fake
"generated" projection). Standards existed in many documents; nobody
could assemble the whole process from them, so each lane improvised.

## End state

One capability definition authored once in its capability home. One
generation pipeline generates every surface: REST/OpenAPI, MCP,
catalogue, typed client, UI, DB/Zod, tests, docs stubs. One Hono
middleware gateway applies validation, user/tenant/broker checks,
limits, rate limit, audit and error format once. No manual work:
previous manual surfaces deprecated/archived on proof. Agents are
thin think wrappers; deterministic work runs in capability services
behind generated API/MCP, never in an agent or Durable Object.
Copilot reaches MCP over MCP protocol only.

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
   responsibility it touches. Libraries/frameworks before custom code.
   Agents are thin think wrappers over deterministic APIs/MCPs and own
   no data, logic, config, or surfaces.
3. **Define once.** Every operation is declared once with one
   `defineOperation` definition (below): field-level Zod schema,
   permission, named service, execution, audit, limits, immutable
   operation ID. The capability definition also
   carries identity/owner/hub, data, UI surfaces, and test invariants
   per the Application Integration Standard.
4. **Never hand-build what generation owns.** No hand-built registries,
   catalogues, gateway, routes, MCP registration (`server.registerTool`),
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
   `registerApiOperations` / `registerMcpOperations` through the one
   Hono middleware gateway (`src/supra/supravia/gateway/`). Validation,
   identity, tenant/broker checks, limits, rate limit, audit, and
   error format happen once there. Copilot uses MCP client to MCP
   server over MCP protocol only, never in-process.
7. **Data and config.** Drizzle schema is the single source of truth;
   deterministic state lives in D1/R2, never in a Durable Object or an
   agent. Every variable/default is externalized, configurable, and
   manageable through UX in the same slice that adds it. Everything is
   multi-tenant. No fixed dates anywhere.
8. **Generated tests, manual retirement, census shrink.** Tests are
   generated, classified, and capability-mirrored
   (`tests/supra/<capability>/<level>/`). Every PR retires manual
   equivalents title-preserved and shrinks a named derived census;
   manual surfaces/tests/hand gateway/NLQ/DO counts never increase. No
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

Authored once per operation with `defineOperation`
(`src/supra/supravia/gateway/defineOperation.ts`, evolved from
`defineGateway` #8769; normative detail:
[`suprahub-development-process.md`](suprahub-development-process.md)):

- Identity: capability, slug, operation; generated immutable
  `operationId`, `api_<slug>_<operation>`, `mcp_<slug>_<operation>`
  (identical remainder; grandfathered names recorded once).
- Schema: one field-level Zod writing per direction
  (params/query/body/tool input, output); MCP input derives from it.
- Permission: SupraSec scope or public-with-reason, HITL mode,
  persona/audience — declared once, enforced once, never widened by
  generation.
- Service: named `{ name, execute }`, never an anonymous handler.
- Execution (sync/queued), audit event, limits (rate limit,
  input size), tenant/broker context requirement, source traceability.
- Capability definition around it: identity/owner/hub/product,
  data ownership, UI surfaces, test invariants.
- Retired parallel spellings (`scope`/`inputSchema`/`outputSchema`/
  `handler` at top level, caller-supplied operationId) refused at load.
  SupraReg catalogue entries are generated projections of the
  definition, never a parallel declaration.

## Naming

- Operation/API/MCP: `api_<slug>_<operation>` /
  `mcp_<slug>_<operation>`, identical remainder, path grammar
  `/api/v2/<slug>/...` (supravia-SW-10). Grandfathered names recorded
  once in the definition; renaming a live tool is its own slice.
- Framework survivor naming: `defineOperation`,
  `registerApiOperations`, `registerMcpOperations`,
  `src/supra/supravia/gateway/`, `@supra/via/gateway`. No gateway
  terminology in new framework code; no aliases for renamed symbols.
- Code file/type/function/test naming:
  [`11-coding-and-naming.md`](../domains/code/11-coding-and-naming.md);
  API naming [`09-api-standards.md`](../domains/code/09-api-standards.md);
  MCP naming [`10-mcp-standards.md`](../domains/code/10-mcp-standards.md).
- Platform capability/table/operation/API/MCP/UI/service/job/event
  naming: CDO naming-standard draft (PR #8772, not yet on main) —
  coordinate with CDO/CTO, conform or record the exact conflict for
  ruling; do not create a parallel naming home.

## Data

Drizzle schema is the single source of truth; `drizzle-kit generate`
derives schema files (never hand-written DDL, never call them
migrations). Full drizzle-zod derivation is enabled (owner
2026-12-26): table-backed Zod schemas derive from the Drizzle table,
generated drift/conformance gates prove it, hand validation
deprecated/archived on proof. One owner per table, no projections,
at least 3NF, DML/DDL externalized, each capability owns its
adapters/ports in its folder, cross-capability access only through
generated API/MCP. Deterministic state in D1/R2, never DO/agent.
Broker/provider neutrality: `brokerId` and `dataProviderId` are
independent tenant selections; no silent provider fallback.

## Generation pipeline and surfaces

One pipeline (CTO owns, CDO builds, lanes plug components in — no
parallel generator) generates from the definition: REST routes +
OpenAPI/Scalar, MCP tools, SupraReg catalogue, typed client, UI
nav/Ctrl+K/forms, DB/Zod, generated contract/property tests, docs
stubs. Drift between definition and generated output fails CI
(regenerate-and-diff). Generated output is never hand-edited; a
surface with no definition source or gate is a named gap with
owner/issue, never conforming.

## Hono middleware gateway

One gateway (`src/supra/supravia/gateway/`, status in
[`supravia.md`](../../supra/supravia.md): modular middleware chain —
error format, requestId (Hono built-in), audit once,
user/tenant/broker check, rate limit, input-size limit (Hono
built-in bodyLimit), JSON validation, schema validation, dispatch —
parameterized from the definition. Hono built-ins adopted where
they fit (#8706 disposition); custom links only where no built-in
covers the check, named with the reason. MCP generated from the
same definitions with SupraSec gate/audit/trace once. Gateways and
NLQ deprecated/archived; no new hand-built gateway; Copilot+MCP
through the gateway replaces NLQ.

## Security, HITL, audit

Permission declared in the definition, enforced once in gateway
middleware / MCP registrar; registration refuses scope disagreement
with SupraSec. Default-deny, HITL mode preserved verbatim by
generation, proposer is never approver, audit exactly once per
operation (allow/deny/error), credentials are SupraSec references
only — definitions name scopes, never secrets. Tenant/broker come
from verified caller resolution, never client-supplied values.

## UI

Generated from the definition: audience/persona, route/deep-link
(`?tab=<id>`), Ctrl+K entry, generated-vs-custom declaration,
forms/client from the same schema. Hand client/form/schema seams
retire family by family on generated equivalence (CPO #8720 after
CTO #8157 reference). Client bundle never imports server internals.

## Tests

Generated, not manual: generated contract/property tests from
definitions (fast-check), mirrored capability suites, Stryker
verifies generated tests catch wrong code, SupraIVV independent
verdict. Planted bypass/guard cases red-to-green for every gate.
Manual tests retire title-preserved on generated equivalence;
manual-tests census only shrinks. No manual pins/lists/baselines —
derived censuses and ratchets only.

## Gates and censuses

Policy Gate (one file, serial touches): (u) manual
catalogue/registry/gateway surfaces rejected, content-scanned;
(q) generation declaration with residue issue; (r) generated
mirrored test deltas; (v) hand `registerTool` ratchet outside the
approved registrar, derived ceiling only shrinking; (n) no manual
pins/censuses; (o) doc-sync; (i)/(j) residency/deprecation;
(p) client bundle boundary. Every slice names its census shrink
(gateway files/symbols, hand registerTool sites, manual surfaces,
manual tests) measured in the PR, never claimed ahead. Fix gate
findings in touched code, never by weakening the gate.

## Migration, deprecate, archive

Refactor/move/split on touch. Legacy surfaces migrate callers in
the same PR; deprecated code is never deleted — successor proven
better-or-equivalent and consumed, zero callers both ways,
evidence record, `.deprecated.ts` superseded-by marker, then
repo-root `archive/` path-mirrored
([`../../agents/deprecation-process.md`](../../agents/deprecation-process.md),
[`08-deprecation-changelog-docs.md`](../domains/code/08-deprecation-changelog-docs.md).
No legacy handlers/routes/schemas/fallbacks/aliases/bridges/
command layer/dual paths survive a touched slice.

## Delivery and merge

GitHub is the record; issue problem-first, branch
`feat/<issue>-<short>`, lane label on every PR, draft early,
rebase locally onto latest main before PR and when main moves,
docs same PR (capability/design/SupraWays three-document sync +
doc-sync map), changelog fragment, required checks green by name,
serial Merge Queue on green, never over red, no bypass, fix in
place (superseding PR only when snapshot history is unmergeable).
Slack start/finish naming issue/PR. Detail:
[`../../agents/gitops.md`](../../agents/gitops.md).

## Live proof

Merged is not deployed is not live-proven. Post-merge: Docker
parity, Scalar for APIs, MCP Explorer for MCP, customer journeys.
Name exactly what was exercised and what remains owed.

## Current status and gaps (2026-12-26)

- Gateway mechanism + SupraTik/SupraTap proving slice: #8769.
- Definition schema/catalogue projection/standard integration:
  CTO #8578/#8116. Generation pipeline: CDO #8163/#8718.
  Catalogue/security proof: CISO #8152-#8155. Residency ratchet:
  COO #8716. registerTool ratchet: CBO #8333 (merged), singularity
  coordination. UI consumption census: CPO #8720. Agent dispatch
  registry retirement: CAIO #8721. Conformance evidence: CEO
  #8450. Hono built-ins disposition: CTO #8706 after #8769.
  Naming standard draft: CDO PR #8772.
- Remaining hand registerTool families and gateway folders migrate
  family by family; full generation of every surface is not done
  until the pipeline slices land. Report against this whole bar;
  residue filing never substitutes for completing a slice.

## Optimization loop

SupraOne operating model: create on reuse proof, survivor on
evidence, deprecate on proof better-or-equivalent, archive on
evidence. Every day: mechanically generated proof (gate results,
census deltas, dispositions), improvement sub-issues only for
verified gaps under the owning programme, failures named by class
with RCA + mechanism fix same day. Every slice updates this
baseline and its governing documents in the same PR when it
changes the process — this document is optimized continuously,
never forked.



## Enforcement

- Generated catalogue and client with drift checks in continuous integration.
- Policy Gate rejects hand-edits to generated files and unclassified operations; check (u) rejects new/expanded manual catalogue/registry/gateway surfaces by filename and content scan and any increase in the derived manual-surface census (#8695/#8743); check (q) rejects `Generation: behavior`/`not-applicable` on `src/supra/**` without a named residue issue and why (#8743). Guard proof: `tests/supra/supraops/component/policy-gate-guards.generated.contract.medium.i2.test.ts` planted bypasses fail, conforming cases pass.
- Contract tests for every cross-capability operation, API and MCP as consumers of the one definition.

## Evidence

- Operation catalogue with operation identity, auth scope, and successor listing for renames.
- Runtime pin evidence: every registered route answers.
- Contract verdicts recorded per release.

## Conformance and named gaps

Runtime registration still hand-wires some gateway and documented operations have been found unreachable; generation completion is tracked under the generator program. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
