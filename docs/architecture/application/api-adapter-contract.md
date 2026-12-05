# API adapter contract — the one Hono adapter + handler contract (#1024 P2)

Status: landed with the P2 contract slice (Qunsultant/cfagent#1024 Phase 2,
PR linked to Qunsultant/cfagent#1024). Framework decision recorded here;
the handler contract is the code in `src/api/handlerContract.ts` and the
adapter is `src/api/honoAdapter.ts`.

## 1. Problem

Business: every API route is hand-wired into the hand-rolled router
(`src/server.ts` + `src/server/routes/*`), each branch re-solving auth,
validation, and error shape in its own way. A route cannot move to a
framework without rewriting its handler, and the API documentation is
generated from a catalog that is read by hand from those branches.

Technical: the router is a chain of `handle*Routes(request, env, url, path)`
functions returning `Response | null`. There is no handler interface, no
single auth resolution, no shared error shape, and no machine check that
a route's schema, catalog entry, and served spec agree.

## 2. Decision — Hono is the one adapter (decided, Venus 2026-12-04)

One adapter: Hono, proven in production on the hunt routes
(`src/api/huntHonoApp.ts`, chanfana + Scalar). No second adapter is built
to compare; no pilot group runs through both. NestJS, Fastify, tsoa, and
Elysia were evaluated and excluded: they cannot run on Cloudflare Workers
(see #1024, Options considered). The hand-rolled router stays until the
last family moves, then retires — families cut over cleanly with no
fallback to it. The docs UI is Scalar (one docs UI, #6801); the schema
source is zod (one schema, #7055/#7056).

## 3. The handler contract (`src/api/handlerContract.ts`)

A handler is a framework-free function. It imports no framework
(`hono`, `chanfana`, `@scalar/*`) — a pin test fails the build if any
file under `src/api/handlers/` imports one. The adapter is the only
framework touchpoint.

```ts
interface ApiAuthContext { caller: ApiCaller | null; }
interface ApiRequest {
  method: string;                 // "GET" | "POST" | ...
  path: string;                   // the matched route path
  params: Record<string, string>;// Hono path params (:id)
  query: URLSearchParams;
  headers: Headers;
  raw: Request;                   // the incoming request, untouched
  body: unknown;                  // parsed + zod-validated JSON body, or undefined
  auth: ApiAuthContext;           // resolved once per request, by the adapter
  env: Env;                       // the Worker's bindings, passed through unchanged
  waitUntil?: (promise: Promise<unknown>) => void;
}
interface ApiResponse {
  status: number;
  body: unknown;                  // JSON-serializable
  headers?: Record<string, string>;
}
type ApiHandler = (req: ApiRequest) => Promise<ApiResponse>;
class ApiError extends Error {    // constructor(code, status, message)
  code: string; status: number;
}
```

### Auth context

The adapter resolves the caller once per request with `resolveApiCaller`
(`src/server/resolveApiCaller.ts`) — session first, then a tenant-bound
service token, exactly the order the `/api/*` fallthrough uses. The
result is `ApiCaller { userLogin, principalKind, session }`: `session`
is the `SessionData` from `requireAuth` (wired-session validation, idle
expiry, step-up state) when the caller is a session, and `null` for a
service-token caller. Handlers read identity from `req.auth.caller` and
never re-resolve auth: a second `requireAuth` would repeat the session
touch. A route declares its auth mode in its definition: `required`
(no caller → 401, `{ ok: false, code: "unauthenticated", error }`)
or `optional` (the handler answers for anonymous callers itself —
`GET /api/me` returns `{ authenticated: false }` with HTTP 200, never
a 401). Auth context is part of the contract, not an adapter hook:
a handler that needs the wired session reads it from the contract.

### Errors

Every contract route answers failures in one shape:
`{ ok: false, code, error }` with the HTTP status from the error.
`ApiError` carries the code + status. A zod body-validation failure is
400 `invalid_request` (a route may name its own validation code in its
definition). An unexpected throw is 500 `internal_error`. The adapter's
`onError` maps all three; no handler writes its own error envelope.

### Env and Durable Object bindings

`env` flows through the adapter untouched (`c.env` → `req.env`). Durable
Object bindings are `env` properties; the adapter never reads, wraps,
or forwards them — a handler that needs a DO binding reads it from
`req.env` exactly as the old branch did. There are no Durable Objects
in the adapter path: the adapter runs in the Worker, deterministic work
stays on SupraFlo, DOs are for agent turns only.

## 4. The adapter (`src/api/honoAdapter.ts`)

One chanfana app (`fromHono`, doc routes disabled, OpenAPI 3.0,
`passthroughErrors` — the hunt's settings): the one Hono adapter.
`mountContractRoutes` registers each route definition as a chanfana
route class generated from the definition — method, path, tags,
summary, description, request body schema, response schema — so the
spec is generated from the same zod schemas the adapter validates
with. The adapter validates the JSON body against the definition's
request schema (`safeParse`) before the handler runs; the handler
receives the validated body, never raw JSON. The mount
(`handleContractApiRoutes`) claims only the defined routes (path-pattern
match) and returns `null` for everything else, so dispatch falls
through exactly like the hunt mount. It is wired in
`handleCoreLateRoutes` (`src/server/routes/core.ts`), before the
generic `/api/*` fallthrough.

The served spec gains the mounted routes the same way the hunt set
does: `contractPaths()` (`src/security/openapiSpec.ts`) takes the
adapter document's paths, prefixes each operation with the catalog
entry's gating note, and overwrites the catalog-generated items in
`buildOpenApiSpec()`. Components are NOT merged from the adapter
document — the zod registry (`src/api/routeSchemas.ts`) stays the one
source for component schemas; a route definition's response schema must
be a registry key (pinned in the contract test), so the merged spec's
`$ref` always resolves to the registry's component.

## 5. The route table (`src/api/contractRoutes.ts`)

One table, one entry per mounted route:

```ts
interface ContractRouteDef {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;                   // Hono path (":id" params)
  tags: string[];                 // API family tags, for the spec
  summary: string;
  description: string;
  requestSchema?: z.ZodType;      // JSON body schema (validated by the adapter)
  responseSchema: z.ZodType;      // 200 response schema (spec)
  responseSchemaName: string;     // the ROUTE_SCHEMAS key (one-registry pin)
  responseDescription: string;
  validationCode?: string;        // default "invalid_request"
  auth: "required" | "optional";
  handler: ApiHandler;
}
```

A family lane adds a route by adding one definition and one
framework-free handler in `src/api/handlers/` — no adapter change, no
router-branch change, no catalog change for the mount itself (the
catalog entry still inventories the route once, as today).

## 6. The proof route — GET /api/me

The P2 slice mounts one real route through the adapter: `GET /api/me`,
ported verbatim from `src/server/routes/auth.ts` into
`src/api/handlers/me.ts` (same session read, same provider block, same
CSRF-cookie mint, same `{ authenticated: false }` for anonymous
callers). The old branch is deleted — a clean cutover, no fallback.
The existing `/api/me` tests (`api_me_internal_user_id`,
`iaaa_access_request_routes`) pass unchanged against the
adapter-served route; that is the parity proof. Its response schema
(`MeResponse`) gains the `provider` block the handler already returns
for wired sessions, so the spec describes what the route actually
returns.

## 7. What the adapter does not do

- No second adapter, no pilot group, no fallback route. A family
  either runs behind the adapter or behind the old router — never both.
- No MCP transport decision: `/mcp`, `/mcp/scanner`, and the generic
  forwarder stay where they are; the MCP & chat family lane answers
  inside-or-outside when its turn comes (#1024 question 4, open).
- No binary responses in P2: contract responses are JSON. A lane that
  needs bytes (PDF/XLSX download) extends the contract then.
- No auth-policy change: wired-session validation, idle expiry,
  step-up gating, PDP gates, and the audit trail are unchanged (#945).
  One behavior note: the adapter resolves the caller for every
  contract route, so a request to `/api/me` presenting a bearer token
  now runs token verification where the old branch checked sessions
  only. The response is unchanged (the handler keys off the session);
  the resolution is the same one the `/api/*` fallthrough already runs
  for every other route. A second, deliberate note: the adapter mounts
  GET only for `/api/me` (no caller POSTs it anywhere — the one client
  call is a GET fetch), so an undocumented method on `/api/me` now
  gets a coded 404 from the adapter's notFound instead of the old
  branch's session answer. The spec already documents GET as the
  contract; the undocumented methods are aligned to it, not preserved.

## 8. SupraWay — the API adapter way

Defined in `docs/supra/supraway.md` with this slice: one adapter
(Hono); handlers are framework-free contract handlers; the adapter
mounts them, resolves auth once, validates bodies from zod, maps
errors, and merges the spec from its chanfana document; no handler
imports the framework (pin); no fallback to the old router. Lanes
build against this way, not around it.

## 9. Conformance (docs/supra/)

SupraVia (the Hono door, with the schema as its contract) is the
capability this slice builds. SupraReg is the one registry the route
definitions resolve their schemas against. SupraWho carries the
identity the auth context resolves (session first, service token
second). SupraSet resolves the values the adapter never hardcodes
(none — the adapter carries no configuration of its own). No other
capability is touched; no new capability is created.
