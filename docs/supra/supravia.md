# SupraVia — the one ingress discipline

**Status:** Capability document, updated 2026-12-26 (#8769 Hono middleware gateway build, SupraVia programme #7677). Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Explicit-route programme:**
#6924 (open). **Design:**
[`docs/architecture/solution/supravia-solution.md`](../architecture/solution/supravia-solution.md)
(define-once operation model, one-name naming, rename-in-one-place).
**Ways:** [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraVia owns ingress: the gates through which work, requests, and signals
enter SupraHub. A request enters through a named door — an explicit Worker
route, a mesh door, a chat/MCP/API door, a schedule door, or an event door —
with its origin named and its caller resolved before dispatch. There is no
anonymous catch-all entrance and no door that executes work by itself.

SupraVia answers **Where** a request enters and **Whence** it came. SupraWho
carries who the caller is; SupraFlo executes after dispatch; SupraTik decides
scheduled firing; SupraQue carries signals after ingress; SupraExp renders the
human surface that may call a door.

**Deprecated (owner direction 2026-12-24, #8523):** hand-built doors are
deprecated/archived. Ingress is one Hono middleware gateway built once,
lossless/additive: generated definitions (operation, schema, permission,
service) generate API+MCP, and middleware does validation,
user/tenant/broker checks, limits, rate limit, audit, and error format once.
No new hand-built doors. Copilot reaches MCP only as MCP client -> MCP server
over MCP protocol, never in-process. NLQ is deprecated/archived; Copilot+MCP
through this gateway replaces it, no direct service calls.

### Hono middleware gateway — where we are (#8769, 2026-12-26)

Owner direction 2026-12-24 (#8523): doors deprecated/archived, replaced by
one Hono middleware gateway built once, lossless/additive. #8530/#8575/#8523
closed on the plan, the REST registrar and documentation; the middleware
chain itself was not built. #8769 (sub-issue of #8167, CFO mechanisms lead,
CTO SupraVia owner) builds it by evolving the merged survivor — no parallel
gateway, no second definition.

**Built in #8769 (proving slice):**

- One definition: `defineOperation`
  (`src/supra/supravia/gateway/defineOperation.ts`, evolved from
  `defineDoor`) — operation, field-level Zod schema, permission, named
  service, execution, audit, limits, tenant/broker context requirement.
  Frozen; `api_<slug>_<operation>` / `mcp_<slug>_<operation>` generated with
  identical remainder; no grandfathered names — authored apiName/mcpName rejected by Policy Gate (u), non-canonical refused at load and in generation.
- One gateway: `registerApiOperations`
  (`src/supra/supravia/gateway/registerApiOperations.ts`) generates
  REST/OpenAPI through the modular Hono middleware chain
  (`src/supra/supravia/gateway/middleware.ts`): error format, requestId
  (Hono built-in), audit once, user/tenant/broker check, rate limit,
  input-size limit (Hono built-in bodyLimit), JSON validation, then
  schema validation and dispatch — parameterized from the definition.
  `registerMcpOperations` generates MCP tools from the same definitions
  with the SupraSec gate, audit and trace once. Copilot reaches MCP only
  over MCP protocol.
- Proving families migrated: SupraTik (48 operations) and SupraTap
  (index-list) REST+MCP on the one definition; their hand
  `server.registerTool` loops retired (check (v) census shrinks).
  SupraPub, SupraDoc, SupraExe, SupraRes options-copilot, SupraRSI and
  screener definitions renamed onto `defineOperation` /
  `registerMcpOperations`, names/scopes/HITL/execution unchanged.
- Survivor naming: no door terminology in the gateway framework
  (`src/supra/supravia/gateway/`, `@supra/via/gateway`,
  `@supra/via/define-operation`); callers migrated in the same PR, no
  aliases. Replaced door framework files are archived path-mirrored under
  `archive/src/supra/supravia/doors/` with superseded-by markers after
  successor-consumed + zero-caller proof. Naming conforms to
  `docs/architecture/domains/code/11-coding-and-naming.md` (code naming),
  `09-api-standards.md` / `10-mcp-standards.md` (operation/tool naming);
  platform capability/table/operation naming is CDO's naming-standard
  draft (not yet on main) — coordinated with CDO/CTO, no parallel home.
- SupraReg catalogue entries for migrated families are generated
  projections of the one definition (`operationCatalogueDeclaration`),
  never a parallel declaration. Legacy census shrinks as families migrate
  (generator-pruned, never hand-edited).
- A2A projection (#9100, owner 2026-12-30 generate/optimize, never
  delete a served surface): a definition declares `a2a: { agent,
operation }` once; `registerA2aOperations`
  (`src/supra/supravia/gateway/registerA2aOperations.ts`, narrow
  `@supra/via/a2a-projection`) derives the agent card's operations,
  envelope dispatch (JSON-RPC data-part or bare operation, never
  throws, missing/unknown/invalid refuse by name), error-token
  mapping and the { text, data } outcome. Endpoint and per-surface
  bearer auth stay in `src/a2a/index.ts` ahead of dispatch,
  unchanged. The five hand A2A families (aisearch 1, browser 5,
  orchestrator 14, payments 4, sandbox 4 = 28 operations) consume
  the projection primitives; authoring each family as
  `defineOperation` in its capability home and registering its
  REST/MCP/OpenAPI/catalogue/client surfaces is the per-family
  remainder on #9100/#8721 — hand dispatch retires only when the
  generated successor is consumed, zero callers both ways.

**Family migration order / residue (owners named):**

1. Done in #8769: gateway mechanism, SupraTik, SupraTap, definition
   rename for SupraPub/SupraDoc/SupraExe/SupraRes/SupraRSI/screener.
2. CTO: Application Integration Standard integration, #8578
   definition-schema alignment, catalogue projection for remaining
   families, #8706 Hono built-ins disposition after #8769.
3. CBO: gateway singularity, check (v) registerTool ratchet (approved
   registrar `gateway/registerMcpOperations.ts`, ceiling derived/shrinking).
4. COO: SupraTik/SupraPub consumer verification, remaining door families
   in COO homes. Remaining hand `registerTool` families (SupraLin,
   SupraSet, SupraSec, SupraSoc, SupraRes options/stock, platform
   commands, MCP server catalogue tools) migrate family by family onto
   definitions; each family archives its door files only on
   successor-consumed + zero-callers-both-ways proof.
5. Merged is not live-proven: Scalar/runtime proof owed until exercised
   on Docker.

## 1. Ingress contract

1. **Every API call is explicit.** An API request is served only by an
   explicit method+path Worker route. Unmatched `/api/*` paths fail closed in
   the Worker with 401/404 JSON; they are never forwarded to a Durable Object
   catch-all.
2. **Doors dispatch, they do not execute.** A mesh/chat/MCP/API door validates
   input, resolves caller/context, applies door gates, and dispatches into
   SupraFlo or a registered capability surface. Execution semantics belong to
   the dispatched capability.
3. **Origin is named.** Ingress records the door and dispatch mode that
   admitted the work: manual, triggered, scheduled, copilot, autopilot, MCP,
   chat, webhook, or event origin as applicable. A later reader must be able
   to tell where the work entered and whence it came.
4. **Caller resolution happens at the gate.** The Worker resolves the API
   caller before dispatch and strips client-supplied identity headers it
   replaces with verified caller facts. Client-supplied identifiers are
   requests to be checked, not facts.
5. **Legacy suffix dispatch is retirement surface.** DO `path.endsWith`
   chains are not an API surface under SupraVia. Remaining families are
   route-gap work under #6924 until each method+path is explicit.

## 2. Ingress today

### Explicit Worker routes

`src/server/routes/core.ts` is the Worker ingress sequence. Explicit Worker
route families run before the fail-closed `/api/*` terminus. Examples landed
under #6924:

- pipeline-policy settings: `GET/POST /api/trading/settings/pipeline-policy`
  (#6914);
- broker order routes: exactly `POST /api/broker/order/preview|execute|cancel`
  (#6920), routing-only where drafts remain DO-resident execution state;
- enrichment routes: exactly the six method+path pairs in `ENRICHMENT_ROUTES`
  (#6921), routing-only where the enrichment store remains DO-resident.

`POST /api/chat` is explicitly routed to the OrchestratorAgent conversational
turn after caller resolution, without an `/api/*` catch-all. Unmatched
`/api/*` paths fail closed in the Worker.

### Mesh, chat, and MCP doors

Mesh doors are named entry paths for chat turns and external MCP callers. The
stock screen door, options strategy door, Stock Copilot door, stage-control
door, config door, and PaymentsAgent door each validate their input shape,
carry acting identity, apply door-specific gates, and dispatch into the same
engine/capability surfaces other doors use. A mesh door is a third entry path
into existing machinery, not a parallel implementation of it.

MCP ingress resolves the validated ExecutionContext once at entry where wired
and threads acting login into tool context. Chat ingress uses the same doors
through the chat turn's tool loopback. Door refusals are coded by name —
unknown mode, missing intent, unavailable non-deterministic mode, missing
receipt email, budget refusal — rather than silent downgrade.

### Schedule and event ingress

SupraTik fires schedules into SupraFlo; the schedule door is ingress for
time-based dispatch, while cadence ownership remains SupraTik's. SupraQue
delivers event triggers into SupraFlo; event ingress names the signal origin,
while in-flight carriage remains SupraQue's. A schedule or event that enters
through SupraVia still needs a registered job/definition (SupraReg) and a
SupraWho context where acting identity is required.

### Managed webhook ingress

External webhooks enter through one managed door (#7156):
`POST /api/webhooks/:endpointId`. The endpoint is registered data
(`config/webhook-endpoints.json`, read by `src/supra/suprapub/core/config.ts`):
it names the Worker secret that verifies it, the event types it may carry,
its consumer family, and its body/timestamp/replay/throttle limits. Ingress
verifies the HMAC signature fail-closed before parsing, validates the
registered event type and timestamp window, claims the replay nonce, records
the receipt, and hands a claim-check envelope to SupraQue. Every refusal is
coded by name; an unverified or unregistered event is never queued.

### Designated API surface (one spec, one docs UI)

The platform document is the ONE API specification: generated from the
registered v2 routes (`getPlatformOpenApiDocument()`), served at
`/api/v2/openapi.json` with Scalar at `/api/v2/docs`. Legacy surfaces are
retired outright — `/openapi.json`, `/api/docs`, and
`/api/opportunity-hunt/docs` no longer serve or redirect (no bridges,
no fallbacks, no aliases); consumers use the designated surface. The
REST explorer catalog regenerates from the platform document. The bridge generator that once
produced a second spec from the endpoint catalog is archived
(`archive/src/supra/suprasec/doors/openapiSpec.deprecated.ts`, #7706); no code in
`src/` imports it. The rule is supravia-SW-8 in
[`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), pinned
by `tests/spec_completeness_7706.test.ts` (served spec == registered
routes; every live legacy operation registered). WebSocket surfaces are
not REST operations and stay out of the document by design.

The stock screener is the reference implementation of the
generated-index route model (supravia-SW-3, #7835): one definition
per operation in SupraRes doors generates route, MCP tool schema,
OpenAPI and catalogue — see the way file for the rule and evidence,
not restated here.

Paths follow the resource-path grammar (supravia-SW-10, #7925):
plural noun collections under the capability slug, methods carry
the verb, identity in the path, allowlisted colon custom methods,
declared singletons, format extensions for binary
representations, views as queries — generated from the registry
entry's typed resource declaration, never hand-spelled. The
screener reference conforms with zero violations and zero
grandfathered entries. Full standard:
[`docs/architecture/solution/supravia-solution.md`](../architecture/solution/supravia-solution.md)
"Resource-path grammar"; enforcement is the census pin
`tests/supra/supravia/component/supravia-path-grammar.generated.contract.small.i2.test.ts` (existing slug-mounted
violations grandfathered by name, ratchet only shrinks; screener
reference zero-violation pin).

Screener legacy exit (#7949, merged with the #7838 full-stack
generated screener): the one definition in SupraRes doors carries
persona/audience/scope (PDP enforced at both doors) and generates
REST + all 13 MCP tools + OpenAPI + SupraReg catalogue + typed
client; execution is the SupraRes service
(`core/screenerService.ts`) called directly with typed
`(input, userLogin)` — no legacy dispatch, no platform command,
no fabricated Request. The emptied legacy preset handler and the
superseded door/dispatch modules are archived losslessly, and the
Durable Object chain serves no screener operation. The generated typed client rides CLO's CI generation mechanism
(#8005/#8072, open at this split) — no parallel screener-only
generator is landed here; consumers use the typed platform client
on conforming paths until that mechanism lands. The dispatch pin
proves authenticated handler outcomes for all 13 doors. The
grammar census is generated in CI from the served OpenAPI
document over all mounts (no hand-maintained grandfather list;
zero screener, count generated never hand-counted) with owners
named on #7949 — the platform-wide zero remains open programme
work, not claimed here.

Programme state (#7677): slice 1 (#7706) retires the bridge generator
and registers the live legacy-only operations; slices 2–5 (#7707 path
convention, #7708 schema completeness, #7709 client unification, #7710
catalog spec registration) follow in order.

Phase B (#7388, directed 2026-12-16): handler homes move once into
existing capability doors in ~4 balanced batches by operation count
(530 operations in route modules at census; batch plan recorded on
#7388). Existing capabilities/folders only — anything without an
existing home stops for discussion, never created. Each batch
categorizes operations by owning capability with catalogue counts,
enforces response projection (declared fields only, undeclared
stripped at the door, pin-proven), archives emptied route modules
lossless, and updates docs/ways in the same PR. Batch 1: the
commercial/billing/payments family: all 144 operations live in
SupraSku (27), SupraSub (21), SupraPay (24), SupraSoc (24),
SupraMkt (10), SupraRev (1), SupraSec (37) doors; the non-soc 120
landed in PR #8242 and the SupraSoc 24 were reconformed from
PR #7813 (CLO #8008 covers biz/tenant doors, not the
referral/lifecycle operations). The emptied remainder route module
is archived lossless with zero importers. Rule is
supravia-SW-9 in
[`supraways/supravia-supraway.md`](supraways/supravia-supraway.md),
pinned by `tests/supravia_phase_b_batch1_7388.test.ts`.

## 3. Landed vs open

**Landed on main:**

- Worker `/api/*` fail-closed terminus: unmatched API paths return 401/404 in
  the Worker and never reach a DO catch-all.
- #6914, #6920, and #6921 explicit-route families.
- Mesh/chat/MCP doors for stock/options screens, Stock Copilot, stage
  control, config, and payments budget reads, dispatching into existing
  engine/capability surfaces.
- Managed webhook ingress (#7156): registered endpoints, fail-closed
  verification, receipt records, and SupraQue delivery with DLQ/replay.

**Open:**

- #6924 remains open. Remaining explicit-route families include #6916
  reports/report-dispatch/run details, #6917 job definitions/controls, #6918
  research/screening/adaptation, #6919 options reads, #6922 maintenance,
  #6923 misc/chat-activity/setup-catalog, and #6942 broker order drafts read.
- Routing-only explicit routes do not claim in-Worker execution where the
  underlying store/execution state remains DO-resident; that execution move
  follows the D1 estate programme.
- Legacy DO `path.endsWith` handlers remain in the codebase as retirement
  surface until their families are explicit Worker routes. SupraVia names
  them non-conforming ingress, not a second route discipline.

## 4. Boundaries

- **SupraVia vs SupraWho:** SupraVia resolves the caller at the gate and
  carries SupraWho context inward. The door is where/whence; the context is
  who/by whom/whom/whose.
- **SupraVia vs SupraFlo:** SupraVia admits and dispatches. SupraFlo executes
  and owns lifecycle controls after dispatch.
- **SupraVia vs SupraTik:** SupraTik owns cadence. A scheduled firing enters
  through SupraVia's schedule door with dispatch mode recorded.
- **SupraVia vs SupraQue:** SupraQue carries signals in flight. SupraVia owns
  the entry gate and origin naming for event ingress.
- **SupraVia vs SupraExp:** SupraExp renders GUI/Chat/Voice surfaces. Those
  surfaces call SupraVia doors; rendering is not ingress ownership.
- **SupraVia vs SupraPay:** a paid door may invoke SupraPay gates before
  dispatch. SupraVia owns entry; SupraPay owns whether the paid action may be
  charged/covered.

## 5. W answers

SupraVia answers **Where** and **Whence**. That span is legitimate: an ingress
capability exists to name both the entry gate and the origin admitted through
it, while execution, identity policy, cadence, and signal carriage remain with
their owners.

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

| Product                       | Complete features                                                                                                                                                                                                                                          | Evidence                                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker explicit-route ingress | Explicit method+path routes before fail-closed terminus; unmatched `/api/*` returns 401/404 JSON in Worker; never DO catch-all                                                                                                                             | `src/server/routes/core.ts`                                                                                                                                                |
| Pipeline-policy routes        | `GET /api/trading/settings/pipeline-policy`; `POST /api/trading/settings/pipeline-policy`                                                                                                                                                                  | #6914                                                                                                                                                                      |
| Broker order routes           | `POST /api/broker/order/preview`; `POST /api/broker/order/execute`; `POST /api/broker/order/cancel`; routing-only where drafts remain DO-resident                                                                                                          | #6920                                                                                                                                                                      |
| Enrichment routes             | `GET /api/enrichment/status`; `GET /api/enrichment/runs`; `GET /api/enrichment/runs/:id`; `POST /api/enrichment/run`; `POST /api/enrichment/killswitch`; `GET /api/enrichment/calibration`                                                                 | `ENRICHMENT_ROUTES`, #6921                                                                                                                                                 |
| Chat route                    | `POST /api/chat` explicitly routed to `/chat` after caller resolution; server-set `x-user-login`/`x-principal-kind`; no `/api/*` catch-all                                                                                                                 | `src/server/routes/core.ts`                                                                                                                                                |
| Mesh doors                    | Stock screen door; options strategy door; Stock Copilot door; options stage-control door; research config door; PaymentsAgent budget/overview door; coded refusals for unknown mode, missing intent, ND unavailable, missing receipt email, budget refusal | `src/agents/orchestrator/mesh*Door.ts`, `meshDoors.ts`; door identity + coded refusals in `src/supra/supravia/core/doorIdentity.ts` (@supra/via/door-identity, #8128 6c-1) |
| MCP/API doors                 | MCP entry context resolution; API caller resolution; client identity headers replaced by verified caller facts; door dispatch into existing engine/capability surfaces                                                                                     | `src/mcps/openaimp/*`, `src/server/resolveApiCaller.ts`                                                                                                                    |
| Schedule/event doors          | SupraTik schedule firing enters as scheduled/triggered dispatch; SupraQue event trigger enters with origin named; registered job/definition required                                                                                                       | `supratik.md`, `JOB_RUN_TRIGGERS`                                                                                                                                          |
| Managed webhook ingress       | `POST /api/webhooks/:endpointId`; registered endpoint/event types; fail-closed HMAC verification; timestamp window; replay claim; receipt + outcome records; claim-check SupraQue delivery; coded refusals                                                 | `config/webhook-endpoints.json`, `src/supra/supravia/webhookIngress.ts`, #7156                                                                                             |
| Route-gap retirement surface  | #6916 reports/run details; #6917 job definitions/controls; #6918 research/screening/adaptation; #6919 options reads; #6922 maintenance; #6923 misc; #6942 broker order drafts read — open                                                                  | #6924                                                                                                                                                                      |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

Door identity convergence (#8128 slice 6c-1): `requireActingLogin` and the
`MeshDoorError` coded-refusal type moved verbatim from the Orchestrator folder
into SupraVia core (`src/supra/supravia/core/doorIdentity.ts`), consumed via
the `@supra/via/door-identity` subpath by every mesh/capability door; identity
resolves first, refusals stay coded and fail-closed, no behaviour change.

## SupraPub one-job wiring (#7884)

SupraPub operations registered in the Via door catalogue from the one registry; hand Slack commands deleted in favour of `pub_slack_*` registry operations (#7884).

## Gateway operation mechanism (supravia-SW-11) (#8167, evolved #8769)

One declaration, one wrapper: a capability declares each MCP
operation once with `defineDoor` (`src/supra/supravia/doors/defineDoor.ts`)
and the framework wrapper `registerDoors`
(`src/supra/supravia/doors/registerDoors.ts`) owns direct
`server.registerTool` on the one MCP server, the SupraSec gate
(`authorizeMcpToolCall`; registration refuses when the declared
scope disagrees with SupraSec's static scope), zod parsing, the
OTEL span, audit-once forwarding, and queued-vs-sync dispatch.
Auth is required with no default; a public door needs an explicit
reviewable reason. The declaration's catalogue fields are
field-for-field the SupraReg operation shape, so the generated
catalogue (#8116/#8168) consumes the same declaration — no
parallel registry, no platform commands. PR1 migrates the
SupraRes Options Copilot doors; the remaining hand-rolled door
modules migrate in follow-up slices until `registerTool` outside
the wrapper is zero. Policy Gate check (v) (#8333) mechanically
ratchets that residue: a derived census of hand `.registerTool(`
call sites in `src/**` outside
`src/supra/supravia/doors/registerDoors.ts` (generated-header and
deprecated files exempt, comments/strings not counted) — total
and per-file counts never increase, renames carry their base
count, no hand allowlist/baseline. It extends, never duplicates,
the check (u) manual-surface gate (#8695).

Declaration consumers import the framework via the narrow `@supra/via/doors` entrypoint (#8421), never the whole `@supra/via` barrel: the barrel re-exports `routeDispatch` first and its graph reaches door modules, so top-level `defineDoor` declarations through the barrel can execute against a partially initialized barrel under bundler module conversion (`defineDoor is not a function`). The narrow entry pulls no route-dispatch estate; the barrel re-export remains for catalogue consumers.

SupraTik move slice C (#8303): `routeDispatch` imports the moved
schedule modules from `src/supra/supratik/core/`. Import path only —
SupraVia semantics unchanged.

DO batch extraction (#8143): `/search/ai-agent` dispatch calls the Worker AI Search runner directly; no AI_SEARCH_AGENT DO binding. Route semantics unchanged.

OrchestratorAgent DO-exit, Slack ingress (#8479): production
`/slack/commands|slash`, `/slack|events`, `/slack/interactions` and
`/api/trading/slack/test` are Worker-served via
`handleSlackTradingIngress` over D1 (session identity
`slack_<teamId>` / verified login preserved, NLQ scheduling armed
through the SupraTik stub). No OrchestratorAgent DO dispatch on
Slack ingress; binding remains for chat/mesh/payments (#8480-#8485).

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.
Gateway proving slice (#8575, under #7677): the first generated
family registers through the one Hono gateway registrar.
`registerGatewayOperations`
(`src/supra/supravia/doors/gatewayRegistrar.ts`, exported via the
narrow `@supra/via/doors` entrypoint beside `defineDoor` /
`registerDoors` — evolution of Declared Doors, not a parallel
mechanism) consumes a capability's generated operations registry
(method/path/description/inputSchema/outputSchema/handler) and
owns once: OpenAPI route construction on the existing
`OpenAPIHono` app, caller-presence authentication refusal (401
`unauthenticated`), door-input reading through an injected
transport port, `invalid_json` 400 shaping, zod input parsing,
handler dispatch, and zod output parsing. Duplicate method+path
declarations refuse at registration. SupraTik is the first
consumer: `registerV2SupraTikRoutes` is one registrar call over
`SUPRATIK_DOOR_OPERATIONS`; its hand-repeated auth/parse/error
block is deleted, behavior unchanged (same operations, paths,
methods, OpenAPI shapes, error bodies, parsed handler
input/output). Remaining families migrate onto the same registrar
in follow-up slices sequenced with their owning lanes; no new
hand-built doors, and archive only after zero callers are proven
both ways. Coordination: CTO (SupraVia owner) brief 2026-12-25;
CISO #8116 generation seam preserved (no hand catalogue added);
CFO #8529 plan slice 1.

Gateway second consumer (#8599, under #7677): SupraTap
registers through the same one gateway registrar.
`registerV2SupraTapRoutes` is one `registerGatewayOperations`
call over `SUPRATAP_DOOR_OPERATIONS` (tags `SupraTap`,
`V2ErrorSchema` and `readDoorInput` injected as ports); its
hand-repeated route/auth/parse/error block — identical to the
block SupraTik had before #8575 — is deleted, behavior
unchanged (same operation, path, method, OpenAPI shape, exact
401 `unauthenticated` and 400 `invalid_json` bodies, parsed
handler input/output). The registry handler is typed by its
own input schema, so the consumer adapts it at the gateway
boundary; the registrar has already parsed the input with that
same schema before dispatch. The registrar itself is unchanged
— no new features. Remaining families whose shapes are not
identical (SupraSet params/503/refusal, SupraLin hand routes,
SupraDoc own codes/status) migrate only after the definition
extensions in #8578, sequenced with their owning lanes; no new
hand-built doors, archive zero-caller only.

The one-schema rule (owner direction 2026-12-25, recorded
#8599): the field-level Zod schema in the capability core is
the ONE schema for an operation — never two schemas. Where the
operation touches a table, drizzle-zod CREATES/derives that
schema from the Drizzle table (the table is the single source
of truth), using pick/omit/extend when the operation shape
differs from the DB row; raw row fields never go on the wire.
`@hono/zod-openapi` (hono-zod) CONSUMES that same schema object
at the gateway for request validation and OpenAPI generation,
and the MCP tool derives from the same object, so API and MCP
cannot drift. Non-table operations use a plain strict zod
schema in the capability core, consumed the same way. Honest
current state: drizzle-zod is adopted in only 3 modules today
(#8578 census, CTO-owned one-definition work) and generated
catalogue/census CI (#8116, CISO) is not yet proven — families
migrating onto the registrar consume their existing registry
shape until that generation lands; no parallel definition or
hand catalogue is added in between.

Chat terminus DO-exit (#8480): POST /api/chat, GET
/api/chat/history, WS /api/chat/ws (legacy
/agents/orchestrator-agent/<login> Worker-served), NLQ webhook,
and /clear|/reset are Worker-served over the D1 transcript
(sessionKey = verified login; DO-id-keyed history orphaned, no
migration). The turn is the direct AgentChatTurnRunner drive of
the shared ChatTurnContext hooks extracted from
OrchestratorAgent — durable Think submission is lost (a turn
dying with the isolate does not resume), disclosed. The chat tab
uses history GET + permanent Worker WebSocket, not Agents SDK
useAgent/useAgentChat. orchestrator-agent email is the Worker
no-op (was the DO portOnEmail stub). Binding remains for sibling
caller groups (#8483/#8485; #8481/#8482/#8484 merged).

OrchestratorAgent DO-exit, voice/options (#8483): voice turn/greeting
(`/api/trading/voice/*`), the voice WebSocket per-turn forwarder and
the options blanket (`/api/trading/options/*`, `/trading/options/*`)
are Worker-served over D1 deps composed in
`src/server/routes/workerChannelContext.ts` (getOrm D1, per-login
SupraSet reader, channel scheduling port from the D1 worker schedules
context + `createScreenerDoors`, screener follow-ups bridge). No
OrchestratorAgent dispatch on these paths. Voice/options only: no NLQ
webhook leg is preserved here — NLQ is deprecated/archived (#8523),
Copilot reaches tools over MCP protocol only, and the webhook DO exit
rides the chat terminus (#8480). The binding remains for chat/clear/
reset (#8480), remaining stub callers (#8559) and final deletion
(#8485).

## Residual Orchestrator derefs exit (#8628)

Trading email ingress terminates in the Worker: the Cloudflare
`email()` handler and `POST /api/trading/email/inbound` run the shared
trading-integrations handler over D1 ORM/audit (session key
`inbound-email`), fail-loud on missing AGENT_DB or service identity —
no OrchestratorAgent forward. The orchestrator-migration routes are
retired (DO-to-DO copy; data migration never happens, old DO rows
abandoned) and archived. `run_research_job` gates on AGENT_DB, the
store its D1 workflow dispatch actually reads. Binding/class deletion
stays #8485. Deploy held — merged is not live-proven.

## OrchestratorAgent DO exit — final binding/class deletion (#8485)

The last Durable Object binding is retired: wrangler `bindings: []`,
migration v25 `deleted_classes: ["OrchestratorAgent"]`, Env type and
entrypoint exports removed, registry entry retired, capability
manifest emptied. The composition survives as the plain Worker host
`src/supra/supravia/adapters/orchestratorWorkerHost.ts`
(`OrchestratorWorkerHost`, no PortThink/Think base; D1/R2 state,
SupraTik scheduling, AgentChatTurnRunner turns); the DO class is
archived path-mirrored at
`archive/src/agents/orchestrator.deprecated.ts`. Zero DO bindings
remain. No data migration — DO rows abandoned. Deploy held — merged
is not live-proven.

## One operation definition (#8578 slice 1, 2026-12-25)

`defineOperation` is the one operation definition (evolved from `defineDoor`, #8769): `schema`
(input params/query/body/tool + output + successStatus/binary),
`permission` (SupraSec scope or public-with-reason, HITL,
persona, audience), named `service { name, execute }`, and an
immutable generated `operationId` (`api_<slug>_<operation>`,
`mcp_<slug>_<operation>`; no grandfathered names).
The definition is frozen; catalogue scope/auth/hitl/inputSchema/
handler are derived projections. Retired parallel spellings
(top-level `inputSchema`/`auth`/`handler`/`scope`/`hitl`,
caller-supplied `operationId`) are refused at load. First family:
the 13 screener operations (`SCREENER_DOOR_DEFINITIONS`);
`SCREENER_OPERATIONS` is a derived view. Existing families
(SupraDoc, SupraExe trading, SupraRes options-copilot, SupraRsi
browser) migrated onto the same definition, names/scopes/HITL/
execution unchanged. MCP input derives from schema.input;
`schema.input.tool` only where the MCP envelope genuinely
differs (screener screen_run). Generation CI drift proof remains
CISO #8116 — not claimed here.

SupraPub family migrated onto the one definition (#8741): the 13
`api_pub_*`/`mcp_pub_*` operations are `defineOperation` definitions (canonical names, permission from the one access declaration SupraSec static
scopes derive from), MCP registration through `registerMcpOperations`;
REST/catalogue are derived projections.

## Seeding conformance delta (#7827, #8070 successor)

No seed home in this capability: definitions it consumes are seeded
once from the owning capability's `seeds/` through the SupraReg
seeding engine; no second seeding place. Duplicates removed stay
archived path-mirrored with superseded-by markers (SupraOne);
merged is not delivered — owner Docker proof owed after merge
before #7827 closes.

Touched in this slice: 9 file(s) under `src/supra/supravia/`
(adapters/orchestratorWorkerHost.ts, core/pathGrammar.ts, dispatchCatalogue.ts, dispatchContract.ts, doors/defineDoor.ts, doors/index.ts, doors/pathGrammar.ts, index.ts). No seed home in this capability: definitions it consumes are seeded once from the owning capability's `seeds/` through the SupraReg seeding engine; this slice adds no second seeding place. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

`registerGatewayOperations` passes the verified caller to the handler fail-closed and shapes malformed JSON as the exact `invalid_json` envelope, so caller-needing generated operations keep identical gate/audit/session behaviour on REST and MCP (#7793).

QA masking fix (#8109): research heartbeat constant now resident in SupraTik core; SupraVia import updated, behaviour unchanged.

Orchestrator home exit (#7614): chat turn, Copilot ports, durable turn submission and A2A dispatch reside in SupraVia core behind the one gateway; NLQ ports are Copilot ports (Copilot+MCP through gateway).

Module boundaries (#7614 follow-up): SupraVia core modules are named by
single responsibility — A2A contract/MAS execution/schedule operations/
dispatch/outcome formatting; chat-turn context types/state, tools, intent,
derivation and grounding; Copilot deps, stock-screen and social-brief ports,
screen command/workflow/result assembly, paid-screen budget/runner/outcome
and stored bodies; durable submission and await. Numbered Part modules are
not a permitted decomposition; facades (`a2aDispatch`, `chatTurnContext`,
`chatTurnHelpers`, `copilotPorts`, `durableTurnSubmission`) re-export the
same public surface.


## Gateway operation clients as consumers

A capability consuming another capability invokes the generated
operation by its generated name at its gateway path through this
gateway, carrying validated claims for the middleware to
revalidate and a per-call credential resolved from a reference —
never a stored secret, never an in-process call. SupraTap is the
first such consumer family: its gateway operation client port and
HTTP adapter invoke consumed Flo, Tik, and Sec generated
operations, and served Set and Lin surfaces verbatim, through
this one transport. Middleware validation, limits, audit, and
error format apply once, here, for every such call.
