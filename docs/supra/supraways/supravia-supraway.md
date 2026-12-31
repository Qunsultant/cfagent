# SupraVia — SupraWays

Ways owned by SupraVia. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supravia-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supravia.md`](../supravia.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The service way (supravia-SW-1)


When logic or config lives in a Durable Object — any DO, including an agent's
isolate — move it into a Worker service backed by D1, and put API and MCP
layers over that service. The DO keeps only what cannot move: the agent object
itself, a think wrapper that calls the service over MCP and holds no logic or
config. Intent: one implementation of every capability, defined once, stored
once in D1, exposed once through the API and MCP layers; no logic or config
duplicated between a DO and a service. Determinism: deterministic — the move
changes where deterministic work executes, never its outcome; the service is
the one implementation the route and the agent both call. Evidence: the gate
test that forbids the old call (`tests/unidirectional_do_boundary.test.ts`)
plus the slice's §15 note on the program issue, which records each move. A
site that cannot move is named in the gate test as an exception with its
reason and owner — never silently. Grounded on main by #7167 (the D7
synthesized-records source home: `saveSynthesized` dual-writes the full
record set into the D1 `agent_synthesized_source` table while the DO KV stays
authoritative) and by the #6935 slices, each moving a deterministic site to
its one D1-backed home.

### API and MCP generation way (supravia-SW-2)


The one way to build an API operation and an MCP tool (G1, #7055, programme #6439): write the operation once, as one zod schema. Everything after that is generated — the MCP `inputSchema` is derived from the zod schema at catalogue build (`buildMcpCatalog()` via `zodSchemaToJsonSchema`, which wraps zod v4's native `z.toJSONSchema`), the OpenAPI document is generated from the route zod schemas by chanfana (`huntOpenApiDocument()` is the worked example), the same zod schemas validate requests, and the docs render from the generated spec. No hand-written schema literal exists anywhere in the tool definitions: `IMcpToolCommand` carries `zodSchema` only, and a pin test fails the build if any tool carries a hand-written `jsonSchema` or if an advertised `inputSchema` differs from its zod-derived schema (`tests/mcp_inputschema_derived_7055.test.ts`). Descriptions and constraints live in the zod schema (`.describe()`, enums, bounds) — that is where a model, a client, and the catalogue all read them from. A field the handler reads but the zod schema omits is a gap, not a second schema: it is added to the zod schema.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same zod schema produces the same generated outputs on every build. Evidence is the pin test, the generated `/openapi.json`, and the served MCP catalogue (`GET /api/mcp/catalog`).


### Route-building way (supravia-SW-3)


The one way to build an API route (G2, #7056, programme #6439;
generated-index model, #7835): an operation is defined once, in
its owning capability's `gateway/` home, as one strict zod schema
per operation (drizzle-zod pick/omit/extend where the operation
touches a table — never the raw row — plain zod otherwise).
Everything else is generated from that one definition: the REST
route registration, the MCP tool schema, the OpenAPI document
(`getPlatformOpenApiDocument()`, supravia-SW-8) and the
catalogue, which is a generated index of the definitions, never
a hand-kept list. The REST explorer catalogue likewise generates
from the platform document joined with its presentation overlay
(`src/client/restCatalogGenerator.ts`); the overlay curates
presentation only and names no operation the document does not
carry. No hand-written route schema or catalogue entry exists
for a generated operation: pin tests fail the build if a second
schema or catalogue entry appears for it, if a generated output
drifts from its definition, or if a response carries a field
the declared schema does not (response projection strips
undeclared fields at the gateway). Identity and audit live at the
gateway: the verified caller is resolved once, never read from a
caller header; schemas document, handlers enforce (auth-first).
No bridge, wrapper, prefix/suffix dispatch, fallback, alias or
redirect serves a generated operation; retired definitions move
to their one home or archive lossless to repo-root `archive/`,
never deleted. A route the Worker does not serve cannot be
defined and cannot appear in any generated index.

**Operation naming (one convention, owner-approved 2026-12-16;
programme #7843):** every generated operation is named
`api_<slug>_<operation>` / `mcp_<slug>_<operation>` — identical
remainder, underscore separator (underscores, not dots: dots
break Claude/OpenAI function names at consumption; e.g.
`api_tik_schedule_create` / `mcp_tik_schedule_create`,
`api_screener_screen_run` / `mcp_screener_screen_run`). Each
capability has ONE registry SSOT in its `gateway/` home where the
remainder (`<slug>_<operation>`) is defined once with its one
strict zod input/output schema, handler and scope; both gateway,
the catalogue, client types and the parity pin are generated
from that entry, and no gateway name is ever hand-carried. The API
operation id and catalogue id are `api_` + remainder; the MCP
tool name is `mcp_` + remainder; the route path is `/api/` plus
the slug/resource segments joined by "/" (`/api/v2/screener/screen`),
a trailing pdf/xlsx/csv resource segment renders as a format
extension (`/api/v2/screener/report.pdf`), and a declared path
param appends `/{param}` (`/api/v2/screener/presets/{id}`).
Consumers (agent, MCP client, UX, Copilot, Autopilot) consume
the gateway directly under the same remainder and import the
derived constants; renaming an operation is a one-place
registry change that regenerates every gateway, with no legacy
name, alias or redirect for the retired spelling. The parity
pin fails the build when the api_/mcp_ remainders differ, on a
hand-carried gateway name, or on a retired spelling in `src/`
(screener: `src/supra/suprares/gateway/screenerNames.ts`,
`tests/screener_reference_7835.test.ts`).

**Reference implementation:** the stock screener (#7835) — its
12 operations (screen run/read, presets list/create/delete,
report regenerate + pdf/xlsx/csv downloads, latest/history/
tasks) are defined once in
`src/supra/suprares/gateway/screenerRoutes.ts` from the strict
schemas in `src/supra/suprares/gateway/screenerSchemas.ts`
(preset shapes are drizzle-zod projections of
`mas_screener_presets`); route, MCP `mcp_screener_screen_run` schema,
OpenAPI and `screenerCatalogue()` all derive from that
definition, responses are projected at the gateway, and the
domainBridge wrapper, `wrapBrokerScreener` prefix dispatch,
split schema homes and hand MCP schema are gone for the
screener. Evidence: `tests/screener_reference_7835.test.ts`
(one definition, generated outputs match, projection strips,
no hand schema/catalogue entry, no header identity), the
generated `/api/v2/openapi.json`, and the served MCP catalogue.
The broker-spelled screen operation is a distinct SupraTap
operation, not a duplicate of the screener definition.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same definition produces the same route, tool, spec and catalogue on every build. Evidence is the pin tests and the generated outputs named above.


### API adapter way (supravia-SW-4)


The one way to serve an API route (P2, #1024, programme #6439): the route is a framework-free contract handler (`src/api/handlers/` — `ApiRequest` in, `ApiResponse` out, `ApiError` for failures) plus one definition in the contract route table (`src/api/contractRoutes.ts` — method, path, family tags, summary, description, request/response zod schemas, response-schema registry key, auth mode). The one Hono adapter (`src/api/honoAdapter.ts`) mounts the table on one chanfana app: it resolves the auth context once per request (session first, service token second — `resolveApiCaller`, whose caller carries the wired session so no handler re-resolves auth), validates the JSON body against the definition's zod schema before the handler runs, maps errors to the one coded shape (`{ ok: false, code, error }`), and passes `env` through untouched (Durable Object bindings are `env` properties the adapter never touches — no DOs in the adapter path). The served spec gains the mounted routes from the adapter's chanfana document (`contractPaths()` in `src/security/openapiSpec.ts`, the hunt pattern); components are never merged from that document — the zod registry stays the one source for component schemas, and a pin test fails the build if a definition's response schema is not the registry's schema for its name (`tests/api_adapter_contract_1024.test.ts`). No handler imports the framework (same pin); no route runs behind both the adapter and the old router — a family cuts over cleanly, and the old router retires when the last family moves.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same definition and zod schema produce the same mounted route and spec entry on every build. Evidence is the pin tests, the generated `/openapi.json`, and the adapter-served route (`GET /api/me`, the proof route).

### Screener operation way (supravia-SW-5)

Every screener operation is a SupraVia gateway built the v2 way
(supravia-SW-2): one strict per-field Zod schema per operation,
generated from the Drizzle schema with drizzle-zod where the
operation touches a table; REST, MCP `inputSchema`, and OpenAPI all
generated from that schema. The A2A screener surface is preserved as
Worker service dispatch over the same gateway, and the product
catalogue listing never reads the A2A card — listing is registry
data, decoupled from the agentic surface. This is the gateway contract
of the #5828 ScreenerAgent deprecation (design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one schema, every gateway generated. **Determinism:**
generation determinism — same schema, same gateway, every build.
**Dispatch:** API, MCP, chat, schedule, event, A2A — named gateway
only. **Residency:** Worker. **Evidence:** the generated OpenAPI
document, the served MCP catalogue, A2A answering with no DO bound.
**Enforcement:** the supravia-SW-2 pin tests plus the #5828 compiler
proof. Added 2026-12-12 by #5828.

### Build, consume, optimize way (supravia-SW-6)

SupraVia is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/supravia/{ports,adapters,gateway,config,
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
way governs gateway in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one way to build, consume, and improve SupraVia.
**Determinism:** deterministic core; generation determinism for
gateway and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
gateway-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.

### The API, MCP, and service consumption way (supravia-SW-7)

The one way to consume an API, an MCP tool, or a service. An API is consumed only through the one typed client — `createPlatformApiClient()` (`src/client/v2/apiClient.ts`), openapi-fetch typed over the generated spec (`src/generated/openapi/platformV2.ts`, regenerated by `npm run gen:openapi`); the singleton is `platformApiClient`, and `createV2ApiClient()` is the narrower hand-maintained client for core v2 routes only. `apiFetch` is deprecated (#7390) and no new untyped call site is allowed: the migration pin fails the build on any new one, and `apiFetch` itself is deleted once nothing references it. An MCP tool is consumed only from the one served catalogue — external clients connect over Streamable HTTP at `/mcp/v2` (@hono/mcp) and discover tools from `GET /api/v2/mcp/catalog` (`buildMcpCatalog()`), the same catalogue the in-app MCP Explorer reads; agent turns consume the platform's own MCP server directly through its generated tools (`api_<slug>_<operation>` / `mcp_<slug>_<operation>`, #7843) — no platform command layer, no intermediary (owner rulings 2026-12-15…17, #7838); the legacy `PlatformCommandRegistry` turn-tool path (#6771) is deprecated shrink-only and no new operation may register there. A service is consumed only through its gateway — its API route or its MCP tool, the same operation on every gateway (supravia-SW-2) — never by importing its internals (suprahub-SW-3) and never by reading its storage directly; background work is submitted to SupraFlo, not run inline. Identity is resolved once per call — session first, then the tenant-bound service token (`cfk_`, `resolveApiCaller`); MCP calls at the edge require the session or API key and answer 401 without one, and agent turns stamp identity per call (`actingLogin`, fail-closed). Every failure answers the one envelope (`{ ok: false, code, error }` plus HTTP status) and the coded-failure way (supraaud-SW-1) governs the code itself; a consumer never parses a raw upstream body. The spec is the source a consumer reads — Scalar at `/api/v2/docs`, the raw spec at `/api/v2/openapi.json` — never a second hand-written list. No hand-rolled fetch against an API path, no second typed client (`hc` is not the direction), no custom MCP exoskeleton, no hand-merged tool set.

**Intent:** one client, one catalogue, one gateway per service, so every consumer reads the same contract the builder wrote and a change to the contract reaches every consumer at once. **Determinism:** as the consumed capability's. **Dispatch:** through the gateway the consumer uses — REST, MCP, chat, schedule, event. **Residency:** as the consumed capability's. **Exec mode:** as the consumed capability's. **Attendance:** as the consuming surface's. **Evidence:** the migration pin failing the build on any new untyped call site (`tests/typed_client_migration_7390.test.ts`), the generated `/openapi.json`, the served MCP catalogue (`GET /api/v2/mcp/catalog`), and the turn-tool surface carrying the `tool_openaimp_<name>` keys.

The way is defined by #7388/#7390; its mechanism is on main (typed client, generated spec, served catalogue, platform turn tools). Added 2026-12-11 by #7388/#7390; claimed in this capability file under the capability-scoped numbering ruling (2026-12-11).

### Resource-path grammar way (supravia-SW-10)

Every gateway path is generated from its registry entry's typed
resource declaration per the resource-path grammar
(Qunsultant/cfagent#7925; full standard in
`docs/architecture/solution/supravia-solution.md` "Resource-path
grammar"): `/api/v2/<slug>/<plural-resource>[/{id}]`, nouns only,
methods carry the verb, identity in the path never the body,
colon custom methods allowlisted, singletons declared singular,
views as queries, no audience segments, max two resource levels.
The path is never hand-spelled: `resourcePath()` generates it from
the one definition, so a rename regenerates route, spec,
catalogue, and typed client together and missed consumers break
at typecheck. Reference implementation: the stock screener
(#7835) — `POST /api/v2/screener/screens`,
`DELETE /api/v2/screener/presets/{id}`,
`POST /api/v2/screener/report:regenerate`,
`GET /api/v2/screener/runs/latest`.

**Intent:** predictable paths a consumer can guess and a machine
can generate; one definition, every spelling derived.
**Determinism:** deterministic generation + census pin.
**Evidence:** `tests/supravia_path_grammar_7925.test.ts` — screener
paths conform and equal their resource generation; platform
violations on slug-mounted paths are grandfathered by name as a
ratchet that may only shrink. Added 2026-12-17 by #7835/#7925
(SupraVia #7677).

Implements: REQ-5, REQ-4.

Combines: SupraReg, SupraVia, SupraExp, SupraWho.

Owned by: TekHub (SupraReg, SupraVia, SupraWho), ExpHub (SupraExp).

### The one spec surface way (supravia-SW-8)

Exactly one OpenAPI document describes the platform:
`getPlatformOpenApiDocument()` (`src/api/v2/platformApp.ts`), served
canonical at `/api/v2/openapi.json` with Scalar at `/api/v2/docs`.
Legacy surfaces are retired
outright — `/openapi.json`, `/api/docs`, and family docs pages
(e.g. `/api/opportunity-hunt/docs`) neither serve nor redirect; no
bridges, no fallbacks, no aliases, never a second generator.
Consumers migrate to the designated surface in the same slice that
retires the old one. Every live REST operation is registered
in a v2 route module with strict per-field schemas
(supravia-SW-2/3); wildcards and dead spellings are retired by name;
WebSocket and static surfaces are documented non-REST and stay out
of the spec. The REST explorer catalogue generates from the same
document joined with its presentation overlay. A retired generator
archives to repo-root `archive/` lossless (gitops §22), never
deleted outright.

**Intent:** one contract truth — builder, consumer, explorer, and
docs read the same document, so disagreement is impossible by
construction. **Determinism:** generation determinism.
**Evidence:** the spec-completeness pin
(`tests/spec_completeness_7706.test.ts` — legacy surfaces retired,
census operations registered, no bridge generator
in `src/`), the codegen drift pin, and the explorer catalogue pin.
Added 2026-12-15 by #7706 (SupraVia #7677).

### Docs ride with code (supravia-SW-12)

Capability documents, SupraWays, and design documents ride WITH
the code they describe, in the same PR — never in a separate
documentation PR. The code conforms to the design: when a slice
changes a gateway, a name, a schema, or a contract, the same PR
updates the capability doc (`docs/supra/<capability>.md`), the
SupraWay (`docs/supra/supraways/<capability>-supraway.md`), and
the design doc (`docs/architecture/solution/<capability>-design.md`)
so the three never disagree with the shipped code or with each
other (three-document sync, `docs/agents/documentation-promotion.md`
§6). A design-only change waits for — or is folded into — the code
slice it governs; a code slice that leaves its documents stale is
incomplete. Owner directive 2026-12-16; first applied by folding
the SupraVia design document (Qunsultant/cfagent#7844) into the
stock screener reference PR (Qunsultant/cfagent#7835) instead of
merging it separately.

**Intent:** one reviewable truth per slice — code, capability doc,
way, and design land together, so no document can describe a
system that does not exist or lag one that does.
**Determinism:** process determinism.
**Evidence:** this PR carries the screener gateway, the SupraVia
design document, the capability-doc pointers, and this way
together; Policy Gate documentation checks run on the same PR.
Added 2026-12-16 by #7835/#7844 (SupraVia #7677). Renumbered
SW-9 → SW-12 on 2026-12-23 (#8316): two distinct ways carried
SW-9; every external reference to supravia-SW-9 names the
capability gateway home way (response projection, Phase B batch 1),
so that way is the SW-9 survivor and this way, with no external
references, takes the next free number. The three identical
Resource-path grammar (supravia-SW-10) entries collapsed to one
survivor in the same change, keeping the union of their
Combines/Owned-by lines (SupraWho included).

- **#7949 screener completion:** handler logic in the capability
  home behind direct binding + store port (legacy preset handler
  archived, DO chain serves no screener operation); callable
  generated client from the one definition, drift-pinned,
  consumers migrated; dispatch pin proves authenticated outcomes
  for every gateway; census is generated in CI from the served
  OpenAPI document over all mounts, no hand-maintained
  grandfather list (owners on #7949).

### The capability operation home way (supravia-SW-9)

Every API operation lives in its owning capability's existing gateway
home (`src/supra/<capability>/gateway/`, behind the one barrel),
categorized by owning capability in the catalogue with counts
pin-enforced. Existing capabilities and folders only: an operation
with no existing capability home stops for discussion — a new
folder is never created to receive it. The gateway enforces response
projection: only fields the operation's complete schema declares
leave the gateway; undeclared fields are stripped at the gateway
(table-backed schemas derive via drizzle-zod pick/omit/extend,
never a raw row), and a pin test proves the strip. Emptied route
modules archive lossless to repo-root `archive/`; no bridges,
fallbacks, or aliases are kept. Moves land in balanced batches by
operation count, each batch green before the next.

**Intent:** one home per operation, one contract per gateway — the
catalogue reader sees the owning capability and exactly the fields
the operation promises. **Determinism:** generation determinism;
projection is a pure function of schema + payload. **Evidence:**
the batch pin tests (e.g. `tests/supravia_phase_b_batch1_7388.test.ts`
— archive, barrels, catalogue counts, projection strip), the
generated OpenAPI document. Added 2026-12-16 by #7388 Phase B
batch 1 (programme #7677).

Implements: REQ-5, REQ-4.

Combines: SupraVia, SupraReg, and each owning capability.

Owned by: TekHub (SupraVia, SupraReg).


Gateway-identity way (#8128 slice 6c-1): resolve acting identity through the
one SupraVia gate before any stub/dispatch; refuse missing, blank, or retired
synthetic identities with the coded `MeshGatewayError`; never default an identity.

### Gateway operations — one definition per operation (supravia-SW-11)

Every API operation and every MCP tool is declared once, in its
owning capability's gateway home, in one standard format; everything
downstream of the declaration is generated or mechanically wired,
and CI/CD proves no endpoint exists outside the declaration.
**Status: proposed for fleet ratification (2026-12-23, owner
direction)** — lanes ratify or amend by review on the PR that
lands this way; the standard refines as feedback lands, and the
ratified text is the one that merges. Ratified so far: CDO
(2026-12-23); CISO ratify-with-amendments (2026-12-23) —
operationId, SupraAud sink with allow/deny, proposer ≠ approver,
direct service handler, credential references only, runtime
proof — folded into this text.

**Problem (verified 2026-12-23).** Twelve files in `src/supra`
call `registerTool` directly, each hand-writing its registration
loop and metadata list. Per-tool authorization
(`authorizeMcpToolCall`, SupraSec) exists in only three gateway
modules; the other gateway register with caller authentication only,
so any authenticated caller can invoke them. Audit on the live v2
path is a no-op (`audit: () => {}` in `src/mcps/v2/server.ts`):
handlers call it and nothing is recorded. Hand metadata/catalogue
lists per gateway drift from what is actually registered — a tool can
be callable, invisible, and ungated at once. This is a security
defect first and a duplication defect second.

**The declaration.** One declaration per endpoint: one typed object
per operation/tool, in the owning capability's `gateway/` home
beside its service and schemas. SupraVia owns the way; it applies
platform-wide to every API and MCP endpoint, no exceptions by hand.

```ts
export const stockEvaluateGateway = defineOperation({
  operationId: 'stock.evaluate',       // immutable; consumers bind by this
  name: 'stock_copilot_evaluate',
  description: 'Evaluate a stock symbol',
  input: stockEvaluateSchema,          // zod, service core
  output: stockEvaluateResultSchema,   // zod, service core
  scope: 'stock:evaluate',             // SupraSec gate
  hitl: false,                         // human approval required?
  audit: 'stock.evaluate',             // audit event name
  handler: (input, ctx) => stockService.evaluate(input, ctx),
});
```

Fields: `operationId` (immutable identity; consumers bind by
it, never by the mutable name — API and MCP gateway carry the exact
same operation string after the `api_<slug>_` / `mcp_<slug>_` prefix
per the gateway naming convention, so a rename has no consumer
effect), `name`, `description`, `input`/`output` zod schemas
(field-level, service core; types already generate from zod —
the declaration never repeats them), `scope`, `hitl`, `audit`,
`handler`. A public operation declares `scope: 'public'` with a
named reason; there is no default scope and no silent widening —
registration refuses when the declared scope disagrees with
SupraSec's resolved scope for the tool. Auth is exact and
default-deny. `hitl` is not a bare boolean for security or money
operations: approval is bound to the operationId and the proposer
is never the approver. The handler calls the shared service
directly — an MCP gateway never wraps an HTTP call to its own REST
gateway. Declarations and the generated catalogue carry credential
references only, never secret values.

**Homes.** The declaration belongs to the capability that owns
the tool (Stock's in SupraRes, beside its service). The mechanism
— `defineOperation` plus the one registration loop (`registerMcpOperations`) —
belongs to SupraVia. The catalogue belongs to SupraReg and is
generated from the declarations, carrying only what MCP
`tools/list` cannot say (owning capability, scope, HITL, the
matching REST operation); it is never a second hand-kept list of
names, and if it merely repeats `tools/list` it is a duplicate
and retires under SupraOne. Declaration consumers import
`defineOperation`/`registerMcpOperations` via the narrow `@supra/via/gateway`
entrypoint, never the whole `@supra/via` barrel (#8421): the
barrel re-exports route dispatch first, whose graph reaches gateway
modules, and top-level declarations must not depend on barrel
initialization order.

**Generation vs judgment.** Generated/mechanical from the
declaration: MCP registration (direct `server.registerTool`),
REST route registration, OpenAPI document, catalogue entry,
SupraSec gate wiring, audit forwarding to the SupraAud sink
(recording allow and deny, with actor and decision), child
OTEL span under the existing pipeline, SDK zod validation (no
handler re-parse). Judgment that cannot generate, and therefore
is the declaration itself: which scope protects the operation,
whether a human must approve, and what the handler does.

**Leverage, never rebuild.** Transport and HTTP middleware are
already framework: Hono chain in `src/api/v2/app.ts`
(secureHeaders, cors, csrf once at ingress, identity via
`attachV2CallerMiddleware`), `@hono/mcp` StreamableHTTPTransport
behind one bridge, `@hono/zod-openapi` + Scalar, `@hono/otel`
HTTP instrumentation. This way adds no middleware and no
transport; Hono sees one POST to the MCP endpoint and cannot see
which tool is called — the declaration layer is exactly the
per-tool layer below Hono. Gateway boundary: rate limiting, IP
restriction, bot management, and edge schema validation are API
gateway configuration (Cloudflare API Shield), configured, never
built; auth stays SupraSec-only, one security model.

**CI/CD integration.** Policy Gate rejects: a hand-written
`registerTool` outside the one registration loop; an API or MCP
endpoint with no declaration; a declaration missing scope, HITL,
or audit fields. A generated census proves every endpoint is
declared, gated, and audited, and fails on drift in either
direction (declared-not-registered, registered-not-declared).
Static census is not enough: runtime enumeration proof shows
declared = registered = gated = audited at runtime, and that the
SupraAud sink actually records — an audit field existing is not
evidence, and a declared gateway is not working until it answers.
No new pin/census hand lists: the census generates from the
declarations themselves (legacy pins retiring, Qunsultant/cfagent#8168).

**Migration order.** Mechanism first with one gateway family
migrated as proof (Options, Qunsultant/cfagent#8167), parity pins
on tool name/scope/HITL, hand wrapper deleted in the same PR.
Then gateway families one per PR, each deleting its hand-rolled
registration/metadata/gate copies; BizCopilot adopts inside its
rehome (Qunsultant/cfagent#8130), never before. The legacy
platform-command registration path retires as gateway migrate; no
new operation registers there. A migrated gateway's audit reaching a
real sink is a named behavior tightening in its PR body, never
silent.

**Intent:** every endpoint gated and audited by construction,
declared once by its owner, proven by CI — no tool ships
ungated, unaudited, or uncatalogued again. **Determinism:**
generation determinism — same declaration, same registration,
catalogue, and gate wiring on every build. **Dispatch:** REST,
MCP, chat, schedule, event — named gateway only. **Residency:**
Worker. **Evidence:** the generated census (declared = registered
= gated = audited), Policy Gate rejections, parity pins per
migrated family. **Enforcement:** Policy Gate + generated census
as above; mechanism build tracked in Qunsultant/cfagent#8167
under SupraVia Qunsultant/cfagent#7677. Added 2026-12-23 by
owner direction, proposed for fleet ratification.

### The gateway framework way (supravia-SW-11, #8167)

Declare once with `defineOperation`, register through `registerMcpOperations`:
no gateway hand-rolls its register/parse/gate/audit/trace wrapper.
Auth declared fail-closed (no default; public needs a reason),
HITL and execution mode copied verbatim, credentials stay
SupraSec, audit forwarded exactly once, one OTEL span per call.
The same declaration feeds the SupraReg generated catalogue.
Enforcement: `tests/supra/supravia/component/framework-gateway-middleware.generated.contract.small.i2.test.ts`
(derived invariant — `registerTool` outside the wrapper only
shrinks; end state zero) and Policy Gate check (v) (#8333,
derived total + per-file census, rename-carried, no allowlist).

Implements: #8167 under SupraVia #7677.
Combines: SupraVia, SupraSec, SupraReg, each owning capability.
Owned by: TekHub (SupraVia); CBO builds the wrapper slice.

Slack ingress way (#8479): signature gate (SupraSec) at the Worker
route, then the one shared channel handler Worker-side over D1 —
never a DO forwarder hop for deterministic ingress.

**Deprecated gateway (#8523):** do not build hand-built gateway. Define the operation once (schema, permission, service); the Hono middleware gateway generates API+MCP and applies validation, user/tenant/broker checks, limits, rate limit, audit, and error format. Copilot uses MCP client -> MCP server over MCP protocol only, never in-process.

Gateway registrar way (#8575): a generated operations registry
registers its REST/OpenAPI surface through the one SupraVia
gateway registrar (`registerApiOperations`, `@supra/via/gateway`)
— never a hand-repeated route/auth/parse/error block per family.
The registrar owns OpenAPI construction, caller-presence refusal,
gateway-input reading (injected transport port), error shaping, and
zod input/output parsing once, lossless; the capability module
keeps only its registry plus ports. Duplicate method+path
refuses at registration. SupraTik is the proving consumer;
remaining families migrate in sequenced follow-up slices, archive
zero-caller only. Enforcement:
`tests/supra/supravia/component/gateway-registrar.generated.contract.medium.i2.test.ts` (behavior +
derived invariant that the consumer module hand-rolls nothing).

Implements: #8575 under SupraVia #7677.
Combines: SupraVia, SupraSec (caller identity), SupraTik (first
consumer), SupraReg (#8116 generation seam).
Owned by: TekHub (SupraVia); CBO builds the proving slice.

Gateway registrar way, second consumer (#8599): SupraTap
registers its REST/OpenAPI surface through the one SupraVia
gateway registrar exactly as SupraTik does — registry plus
ports, no hand-repeated block, registrar unchanged. A family
whose shape is not identical does not grow a registrar feature
or a hand block; it waits for the one-definition extensions
(#8578) and migrates in its sequenced slice. Enforcement:
`tests/supra/supravia/component/gateway-registrar.generated.contract.medium.i2.test.ts` SupraTap
consumer parity (exact 401/invalid_json bodies, parsed
dispatch envelope, derived invariant that the consumer module
hand-rolls nothing).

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

Implements: #8599 under SupraVia #7677.
Combines: SupraVia, SupraSec (caller identity), SupraTap
(second consumer), SupraReg (#8116 generation seam).
Owned by: TekHub (SupraVia); CBO builds the slice.

Chat terminus way (#8480): session gate + origin check at the
Worker route, then the one shared turn context Worker-side over
D1 — never a DO forwarder hop for the chat terminus; transcript
key is the verified login.

Voice/options way (#8483): deterministic channel ingress mounts the
one shared handler Worker-side over D1-composed deps — never a DO
forwarder hop; identity is the verified session login, scheduling
arms through SupraTik D1. Deprecated NLQ surfaces are not re-mounted
to exit a DO: NLQ stays archived (#8523) and Copilot reaches tools
over MCP protocol only.
- #8628: email ingress Worker-terminated over D1; migration routes retired, never data-migrated.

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

`defineOperation` is the one operation definition: `schema`
(input params/query/body/tool + output + successStatus/binary),
`permission` (SupraSec scope or public-with-reason, HITL,
persona, audience), named `service { name, execute }`, and an
immutable generated `operationId` (`api_<slug>_<operation>`,
`mcp_<slug>_<operation>`; authored names rejected, no grandfather).
The definition is frozen; catalogue scope/auth/hitl/inputSchema/
handler are derived projections. Retired parallel spellings
(top-level `inputSchema`/`auth`/`handler`/`scope`/`hitl`,
caller-supplied `operationId`) are refused at load. First family:
the 13 screener operations (`SCREENER_GATEWAY_DEFINITIONS`);
`SCREENER_OPERATIONS` is a derived view. Existing Declared Gateways
(SupraDoc, SupraExe trading, SupraRes options-copilot, SupraRsi
browser) migrated onto the same definition, names/scopes/HITL/
execution unchanged. MCP input derives from schema.input;
`schema.input.tool` only where the MCP envelope genuinely
differs (screener screen_run). Generation CI drift proof remains
CISO #8116 — not claimed here.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 9 file(s) under `src/supra/supravia/`
(adapters/orchestratorWorkerHost.ts, core/pathGrammar.ts, dispatchCatalogue.ts, dispatchContract.ts, gateway/defineGateway.ts, gateway/index.ts, gateway/pathGrammar.ts, index.ts). No seed home in this capability: definitions it consumes are seeded once from the owning capability's `seeds/` through the SupraReg seeding engine; this slice adds no second seeding place. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

`registerGatewayOperations` passes the verified caller to the handler fail-closed and shapes malformed JSON as the exact `invalid_json` envelope, so caller-needing generated operations keep identical gate/audit/session behaviour on REST and MCP (#7793).

QA masking fix (#8109): research heartbeat constant now resident in SupraTik core; SupraVia import updated, behaviour unchanged.

SupraWay note #7614: one home per extracted body, Facade barrels, deprecated originals archived with live successors.

## A2A projection way (#9100, 2026-12-30)

Author each operation once; every surface generates from the one
definition — REST, MCP, OpenAPI/Scalar, SupraReg catalogue, typed
client, A2A cards/endpoint/auth, DB/Zod, UI, plus security,
generated tests and docs (suprahub-solution §8.1). A surface with
no generator yet is completed by extending the one CTO-owned
pipeline, never by deleting the served surface or hand-copying its
machinery per family.
