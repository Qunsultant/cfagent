# ADR 0003 — Portable core, thin platform shell, WASM as a target

- Formerly: ADR 0043 (flat numbering before 2026-12-20 categorization; now platform 0003, see ../README.md old-to-new mapping)

**Status:** Accepted. Directed by the owner 2026-12-05 00:32 EST (main chat): the portability architecture "must be integrated into github", "include WASM as a target and all new code must be built for it and all existing code must be migrated gradually to it."
**Sources:** Owner direction in the main chat 2026-12-05 00:32 EST; verified code facts on `main` 2026-12-05 (D1 adapters `d1SessionAdapter`, `d1CredentialAdapter`, `d1QuotaAdapter`, `d1ProposalsAdapter` carry zero Cloudflare imports; `wrangler.jsonc` binds D1, 14 Durable Objects, 5 Cloudflare Workflows, Queues, R2, Analytics Engine, AI, Browser; `docs/architecture/code/01-architecture-boundaries.md` A1/A2 already state port-first); `docs/architecture/enterprise/ADD.md` (approved future-state enterprise architecture, Worker-centered); `docs/supra/suprahub.md` §2.2 (shared capabilities consumed through ports).
**ADR number:** 0043 (verified as the next free number on `main` at filing; ADR 0042 latest).

## Context

The platform runs on Cloudflare Workers today, and the code already leans
portable in the right places: the D1 adapters implement ports (`KvLike`,
`UserRequestQuotaAsyncPort`) with no Cloudflare imports, and the Security Hub
is consumed over HTTP. But portability is a convention, not a property.
Three gaps make it fragile:

1. **No stated target.** There is no recorded decision that the core must run
   anywhere else, so nothing stops a new slice from importing a platform
   module into domain code. The boundary holds only while everyone remembers
   it.
2. **The composition root mixes wiring with routing.** The Worker entrypoint
   wires dependencies and dispatches routes in the same place, so the
   portable route table and the platform's HTTP server are not separable.
3. **No enforcement.** A1/A2 (port-first) are enforced by structural tests
   and review, but there is no test that fails the build when core code
   imports a platform module. Drift is caught by review or not at all.

The owner asked: how can services, APIs, and MCPs be built fully portable,
with a thin platform-specific layer on top or adjacent, to ensure
portability and interoperability — and directed that WASM be a target, all
new code be built for it, and all existing code be migrated gradually to it.

## Decision

**D1 — Three layers; only the outer one knows the platform.** The codebase
is structured as: (a) a portable core, (b) thin platform adapters, (c) a
thin composition root. The rule is that only (b) and (c) know what platform
the code runs on.

- **Core (portable).** Services, domain logic, MCP tool implementations, API
  handlers. It contains the decisions (PDP allow/deny, credential
  mint/verify/revoke, quota charge/check, delegation validity, audit event
  shaping). It talks only to interfaces it defines itself — ports such as
  `KvLike`, `AuditPort`, `ClockPort`, `CryptoPort`, `QueuePort`,
  `SecretPort`, `HttpPort`. It never imports a platform module, never touches
  `env`, never calls a platform API directly, never does I/O except through
  a port. It can run on any isolate because it does not know what an isolate
  is.
- **Adapters (thin, platform-specific, one per port per platform).** Each
  adapter implements one port for one platform and does nothing else. It
  translates; it does not decide. The D1 adapter implements `KvLike` by
  calling D1; a Postgres adapter would implement the same `KvLike` by
  calling Postgres. Adapters may import platform code — that is their job —
  but they contain no business logic. An adapter that makes decisions is too
  fat.
- **Composition root (thin, one per platform).** One small entrypoint per
  platform that only wires: create the platform's bindings, instantiate the
  adapters, inject them into the core services, expose the transport. For
  Cloudflare that is the Worker entrypoint plus `wrangler.jsonc`. For another
  platform it is a different small file. The entrypoint maps transport
  calls to core operations and back; it holds no logic of its own.

**D2 — Services, APIs, and MCPs are core + transport adapter.** A service
is a set of operations over ports; it does not know how it is deployed. An
API is a transport adapter: the HTTP routes are a mapping from URL+method
to a core operation, and the route table itself is a portable data
structure while the HTTP framework is the adapter that serves it. An MCP
tool is a thin wrapper: it validates the JSON-RPC call against the shared
schema, calls the core operation, returns the result. MCP is already a wire
protocol (JSON-RPC), so it is portable by nature; only its transport
(stdio, SSE, HTTP) is an adapter.

**D3 — Interoperability is by wire protocol, not platform binding.**
Services talk to each other over HTTP/JSON and MCP/JSON-RPC — never over a
platform's private mechanism. Service Bindings are a Cloudflare optimisation
(no network hop), but the contract is always plain `fetch()` to an HTTP URL.
Any platform that can do HTTP can consume the service; any platform that
can serve HTTP can host it. API payloads are plain JSON — no platform types
on the wire, ever. Request/response shapes for every API and MCP tool are
defined once (TypeScript types / JSON Schema) and published as a package
every platform consumes; adapters validate against the same schema.

**D4 — WASM is a target for the portable core.** The core is written so it
can be compiled to WebAssembly: pure logic plus ports, no platform I/O. The
same core binary runs on Workers, Deno, Node, Fastly, any isolate. The
platform layer provides host imports (database, fetch, clock) to the WASM
module. WASM is a target, not a requirement for every deployment: the
current deployment remains Cloudflare Workers (see Reconciliation). The core
must be WASM-friendly (no platform I/O, no Node-only or Workers-only APIs
in core code); whether a given deployment actually compiles it to WASM is a
deployment choice, not a core concern.

**D5 — All new code is built for it; existing code migrates gradually.**
Every new service, API, MCP tool, and slice is built in the three-layer
shape from the start: core over ports, adapter, composition root. Existing
code is migrated gradually to the shape — one slice at a time, through the
normal code path (branch, PR, pre-flight green, merge queue) — not a big
bang rewrite. A slice that touches a module moves that module to the shape;
a slice that does not touch it leaves it alone. Migration progress is
visible in the boundary census (D6), not in a separate program.

**D6 — The boundary is a failing test.** Portability is a build property,
not a hope. A census test fails the build when core code imports a platform
module (the same enforcement shape as the neutrality census #3525). The
test defines the core boundary (the directories and files that are core)
and the forbidden imports (`drizzle-orm/d1`, `cloudflare:*`, `*.do.*`,
platform-specific adapters). The D1 adapter may take a Cloudflare
`D1Database` — it is an adapter, that is its job — but the core must not
see that type. The test lands with this ADR's implementation PR; until it
lands, review enforces the boundary.

## Consequences

- **Portability becomes real.** The core can move to another isolate runtime
  by writing new adapters and a new composition root; the logic does not
  change. The cost is bounded to the adapter layer.
- **Interoperability is by contract.** Services interoperate over HTTP/JSON
  and MCP/JSON-RPC, so a service hosted on one platform can be consumed
  from any other.
- **The platform shell is the only rewrite.** For a new isolate, the work is
  adapters + composition root + deployment config. The core is reused
  unchanged.
- **No DO use is permanent — DO is just code.** A Durable Object is code
  plus a convenient packaging (single-threaded execution, co-located
  storage, alarms, WebSocket hibernation). Anything a DO does can be done
  outside a DO: single-writer semantics via D1 transactions or a lock,
  storage in D1, alarms via scheduled jobs or Workflows, WebSocket handling
  in a long-lived service. So no capability is fundamentally exclusive to
  DOs, and no DO use is justified by "it can only be done in a DO". Agent
  chat currently runs in DOs (the Agents SDK expects a DO host, and
  WebSocket hibernation is convenient there) — that is a current
  implementation choice, not a law. It can be moved out when the SDK
  constraint is resolved or the chat host is reimplemented outside DO.
  Security work is already DO-free (#6803); agent chat is the last
  remaining DO use, and it is movable, not permanent.
- **WASM is a target, not a mandate per deployment.** No deployment is
  forced to compile to WASM. The requirement is that the core be
  WASM-friendly, so the option is real when it is wanted.

## Reconciliation with the ADD

`docs/architecture/enterprise/ADD.md` (approved 2026-11-30) directs a
Worker-centered application with D1 as the system of record. This ADR does
not overturn that: the deployment target remains Cloudflare Workers, and D1
remains the system of record. WASM is the portability target for the core,
not a new deployment target. The ADD is not updated by this ADR; if the
owner directs a change to the ADD's future state, that is a separate
decision recorded in its own ADR.

## Migration

- **New code:** built in the three-layer shape from the first commit. A PR
  that puts platform imports in core code fails the boundary census (D6).
- **Existing code:** migrated gradually, slice by slice, through the normal
  code path. Each slice that touches a module moves that module to the
  shape. No big-bang rewrite, no separate migration program. The boundary
  census reports the remaining violations; the count shrinks over time and
  must never grow.
- **First movers (already done):** the D1 adapters (no Cloudflare imports),
  the Security Hub consumed over HTTP (#6803). The composition-root split
  (portable route table vs platform HTTP server) and the boundary census
  test are the next steps and land with this ADR's implementation PR.
