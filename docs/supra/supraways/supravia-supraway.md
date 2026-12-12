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


The one way to build an API route (G2, #7056, programme #6439): the route is inventoried once in the API endpoint catalog (`API_ENDPOINT_CATALOG` in `src/client/iaaaEndpointCatalog.ts` — method + path + auth, verified from the handler branch, never from a second catalogue), its component schemas live once as zod schemas (`src/api/routeSchemas.ts` — the pilot + stock registry), and the served spec is generated from those two sources by the one generator (`buildOpenApiSpec()`). The explorer catalogue (`REST_APIS_CATALOG`) is a generated view of the same spec joined with a small presentation overlay (`src/client/restEndpointOverlay.ts` — which routes the explorer shows, their titles, and their runner samples) by `src/client/restCatalogGenerator.ts`, written by `scripts/generate-rest-catalog.mjs` (`npm run rest-catalog:gen`). No hand-written route schema or catalogue entry exists for a generated route: a pin test fails the build if a generated component differs from its frozen served shape (`tests/route_schemas_7056.test.ts`), if the checked-in catalogue drifts from the generator, or if an overlay entry names a route the spec does not carry (`tests/rest_catalog_generated_7056.test.ts`). A route the Worker does not serve cannot be inventoried and cannot appear in the explorer — four stale explorer entries retired with the hand-written catalogue for exactly that reason. The hunt stays the chanfana pattern: its routes are defined once in the chanfana app and the whole document is the hunt set (the hand-maintained `HUNT_SPEC_PATHS` gate is gone). The catalog itself cannot become generated without the #1024 router migration, which is out of scope for this slice — the inventory stays hand-read from the handlers, and the generated view is the explorer catalogue + the spec's schemas.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same catalog entry and zod schema produce the same spec and explorer catalogue on every build. Evidence is the pin tests, the generated `/openapi.json`, and the generated explorer catalogue.


### API adapter way (supravia-SW-4)


The one way to serve an API route (P2, #1024, programme #6439): the route is a framework-free contract handler (`src/api/handlers/` — `ApiRequest` in, `ApiResponse` out, `ApiError` for failures) plus one definition in the contract route table (`src/api/contractRoutes.ts` — method, path, family tags, summary, description, request/response zod schemas, response-schema registry key, auth mode). The one Hono adapter (`src/api/honoAdapter.ts`) mounts the table on one chanfana app: it resolves the auth context once per request (session first, service token second — `resolveApiCaller`, whose caller carries the wired session so no handler re-resolves auth), validates the JSON body against the definition's zod schema before the handler runs, maps errors to the one coded shape (`{ ok: false, code, error }`), and passes `env` through untouched (Durable Object bindings are `env` properties the adapter never touches — no DOs in the adapter path). The served spec gains the mounted routes from the adapter's chanfana document (`contractPaths()` in `src/security/openapiSpec.ts`, the hunt pattern); components are never merged from that document — the zod registry stays the one source for component schemas, and a pin test fails the build if a definition's response schema is not the registry's schema for its name (`tests/api_adapter_contract_1024.test.ts`). No handler imports the framework (same pin); no route runs behind both the adapter and the old router — a family cuts over cleanly, and the old router retires when the last family moves.

This way governs build time, not a run, so dispatch, residency, attendance, and exec-mode axes do not apply; its determinism is generation determinism — the same definition and zod schema produce the same mounted route and spec entry on every build. Evidence is the pin tests, the generated `/openapi.json`, and the adapter-served route (`GET /api/me`, the proof route).

### The API, MCP, and service consumption way (supravia-SW-5)

The one way to consume an API, an MCP tool, or a service. An API is consumed only through the one typed client — `createPlatformApiClient()` (`src/client/v2/apiClient.ts`), openapi-fetch typed over the generated spec (`generated/openapi/platformV2.ts`, regenerated by `npm run gen:openapi`); the singleton is `platformApiClient`, and `createV2ApiClient()` is the narrower hand-maintained client for core v2 routes only. `apiFetch` is deprecated (#7390) and no new untyped call site is allowed: the migration pin fails the build on any new one, and `apiFetch` itself is deleted once nothing references it. An MCP tool is consumed only from the one served catalogue — external clients connect over Streamable HTTP at `/mcp/v2` (@hono/mcp) and discover tools from `GET /api/v2/mcp/catalog` (`buildMcpCatalog()`), the same catalogue the in-app MCP Explorer reads; agent turns consume the platform's own MCP server through the provided path, with catalog tools executing via `createPlatformCatalogTurnTools` on `PlatformCommandRegistry` (`src/services/platformTurnTools.ts`, #6771), the discovered `tool_openaimp_<name>` keys being the turn's steering contract. A service is consumed only through its doors — its API route or its MCP tool, the same operation on every door (supravia-SW-2) — never by importing its internals (suprahub-SW-3) and never by reading its storage directly; background work is submitted to SupraFlo, not run inline. Identity is resolved once per call — session first, then the tenant-bound service token (`cfk_`, `resolveApiCaller`); MCP calls at the edge require the session or API key and answer 401 without one, and agent turns stamp identity per call (`actingLogin`, fail-closed). Every failure answers the one envelope (`{ ok: false, code, error }` plus HTTP status) and the coded-failure way (supraud-SW-1) governs the code itself; a consumer never parses a raw upstream body. The spec is the source a consumer reads — Scalar at `/api/v2/docs`, the raw spec at `/api/v2/openapi.json` — never a second hand-written list. No hand-rolled fetch against an API path, no second typed client (`hc` is not the direction), no custom MCP exoskeleton, no hand-merged tool set.

**Intent:** one client, one catalogue, one door per service, so every consumer reads the same contract the builder wrote and a change to the contract reaches every consumer at once. **Determinism:** as the consumed capability's. **Dispatch:** through the door the consumer uses — REST, MCP, chat, schedule, event. **Residency:** as the consumed capability's. **Exec mode:** as the consumed capability's. **Attendance:** as the consuming surface's. **Evidence:** the migration pin failing the build on any new untyped call site (`tests/typed_client_migration_7390.test.ts`), the generated `/openapi.json`, the served MCP catalogue (`GET /api/v2/mcp/catalog`), and the turn-tool surface carrying the `tool_openaimp_<name>` keys.

The way is defined by #7388/#7390; its mechanism is on main (typed client, generated spec, served catalogue, platform turn tools). Added 2026-12-11 by #7388/#7390; claimed in this capability file under the capability-scoped numbering ruling (2026-12-11).

Implements: REQ-5, REQ-4.

Combines: SupraReg, SupraVia, SupraExp, SupraWho.

Owned by: TekHub (SupraReg, SupraVia, SupraWho), ExpHub (SupraExp).
