# Agent exposure: API vs A2A vs MCP vs agent-as-a-tool

Status: v1 (2026-11-29, #cio-aimp) — the comparison the owner asked for after the
doors discussion; the industry half is the deep-research survey
(`docs/architecture/survey/agentic/agent-exposure-api-a2a-mcp-industry-20261130.md`,
2026-11-30), the platform half is verified on `main` 2026-11-29. Companion
references: the invocation model (`docs/architecture/domains/agentic/doors-and-layers.md`
§2 — the five doors), the agentic-model issue (#6880), the MCP server inventory
(`docs/architecture/domains/agentic/mcp-server-inventory.md`).

## The core correction

REST, A2A, MCP, and agent-as-a-tool are not four competing ways to expose an
agent. They sit on four different boundaries:

- **REST/HTTP API** — exposes an agent to *any* caller (app, frontend, webhook,
  another service). The caller is usually deterministic code, not another agent.
- **A2A** — exposes an agent to *other agents* across frameworks, vendors, and
  orgs, as an opaque peer with a discoverable Agent Card, a task lifecycle, and
  async/streaming/push semantics.
- **MCP** — exposes *tools, data, and prompts* to an agent (or LLM app). It is the
  agent↔capability boundary, not an agent↔agent boundary.
- **Agent-as-a-tool / sub-agent** — invokes a *child agent inside the same
  application/system*, where the parent keeps control (OpenAI `Agent.as_tool()`,
  LangGraph subgraphs-as-tools, Cloudflare `agentTool()` / `runAgentTool()` /
  `subAgent()`).

Google's rule of thumb ("Meet the A2Family"): *"if it's a quick deterministic
resource or action, it's a tool, but if you may end up with a conversation,
it's an agent."* The A2A project's own summary: *"A2A connects the agents to
each other; MCP connects each agent to its own tools."* Most production stacks
run all of them at different layers: REST at the edge for human/system callers,
A2A between independent agents, MCP from each agent down to its tools,
agent-as-tool for same-team decomposition.

## Is a plain HTTP request invoking an agent standard? Yes

Every major managed platform exposes agents behind HTTPS endpoints (usually
`POST …/invoke`, `…/runs`, `…:query` / `:streamQuery`, or a threads/runs
resource model), and every major framework offers a one-line FastAPI wrapper to
do the same self-hosted. That is the baseline exposure style.

| Platform / framework | How the agent is invoked over HTTP |
|---|---|
| LangServe (LangChain) | `add_routes(app, chain, path="/chain")` auto-generates `POST /invoke`, `/batch`, `/stream` (+ `/docs` Swagger, playground). |
| LangGraph Agent Server / LangSmith Deployment | Resource-model REST + SSE: `POST /assistants`, `POST /threads`, `POST /threads/{id}/runs`, `POST /threads/{id}/runs/stream`, `GET /threads/{id}/state`, `GET /ok`, `GET /docs`. |
| Google ADK + Vertex AI Agent Engine | Deployed agent is a REST resource (`reasoningEngines/{id}`); `:query` and `:streamQuery?alt=sse` callable from Postman/curl. |
| Azure AI Foundry Agent Service | `POST {endpoint}/threads/{threadId}/runs?api-version=v1` creates a run for an agent thread. |
| Cloudflare Agents SDK | Agents are Workers/Durable Objects reached over HTTP/WebSocket at `/agents/<class>/<name>/…`; `runAgentTool()` is documented for use "for deterministic workflows, scheduled work, HTTP handlers, or fan-out code" — an HTTP handler invoking an agent is a first-class use case. |
| OpenAI Agents SDK | The SDK itself is in-process (wrap `Runner.run()` in your own HTTP handler); OpenAI's hosted Agents/Responses API is itself REST. |

Pattern notes: the shape is rarely a single bespoke `POST /ask` in managed
platforms; it is a **resource model** (assistants → threads → runs; or sessions
→ query) because agents are stateful and long-running. That is why you see
`runs/stream` (SSE), `runs/wait`, `runs/{id}/cancel`, and push/webhook
completion — plain request/response HTTP times out on long agent work, so
platforms add streaming, polling, or webhooks on top of REST. A2A itself is
also HTTP: "A2A communication MUST occur over HTTP(S)" with JSON-RPC 2.0
payloads — so A2A is a *standardised* HTTP API for agents, not an alternative
to HTTP.

## The four boundaries compared

| | A2A | MCP | Agent-as-a-tool / sub-agent |
|---|---|---|---|
| Boundary | Agent ↔ agent (horizontal, peer-to-peer) | Agent/LLM app ↔ tools, data, prompts (vertical, down to capabilities) | Parent agent ↔ child agent inside one app/system |
| Other side | An independent, *opaque* agent: own model, memory, tools, vendor, org. Caller sees only the public contract. | A tool/data source: a function with a JSON schema, a resource, a prompt template. No model of its own. | A subordinate agent the parent owns/controls, in the same codebase or (Cloudflare) the same Worker/Durable Object system. |
| Unit of work | A **Task**: stateful lifecycle (submitted → working → completed/failed, incl. input-required/auth-required), long-running, human-in-the-loop, streaming (SSE) + push notifications (webhook). | A **tool call**: synchronous, discrete `tools/call` with structured input/output; also `resources/read`, `prompts/get`. | A **nested run / turn**: parent invokes child, gets a summary/result back, keeps the floor (agent-as-tool); or a **handoff**, where control transfers to the specialist. |
| Discovery | **Agent Card** — JSON at `/.well-known/agent-card.json` (1.0) / `/.well-known/agent.json` (0.2.x): name, description, skills, endpoint URL, capabilities, auth schemes. Also registries/catalogs. | `tools/list` at runtime over an established client↔server connection; MCP Registry as a catalog. No per-tool well-known URL. | None needed — the child is referenced directly in code (`Agent.as_tool()`, `agentTool(Researcher)`, `subAgent(Researcher, "research-1")`, subgraph as a node). |
| Transport | HTTP(S) mandatory; JSON-RPC 2.0; SSE streaming; gRPC and HTTP+JSON bindings in 1.0. | JSON-RPC 2.0 over stdio (local) or Streamable HTTP (remote). | In-process function call (OpenAI, LangGraph) or typed RPC stub to a co-located Durable Object (Cloudflare `subAgent()`). |
| Auth | Standard web auth declared in the Agent Card (OAuth 2.0, Bearer, API key, mTLS); every request authenticated. | Host holds credentials; OAuth/bearer/API key on the MCP transport. MCP spec stresses user consent, tool safety, and that tool descriptions are untrusted. | Same-process trust / parent-controlled; Cloudflare sub-agents have access-control hooks (`onBeforeSubAgent`, `hasSubAgent`). |
| Governance / origin | Announced by Google Apr 9 2025 (50+ partners); donated to Linux Foundation Jun 2025; v1.0.0 Mar 12 2026 (secondary sources). | Created by Anthropic, open-sourced Nov 25 2024; donated to Agentic AI Foundation (Linux Foundation) Dec 2025. | Vendor/framework feature, not a protocol: OpenAI Agents SDK, LangGraph, Cloudflare Agents SDK. |

Complementary, not competing — the authors say so explicitly. Google's A2A
launch framing: "A2A is an open protocol that complements Anthropic's Model
Context Protocol (MCP)," MCP providing tools/context, A2A handling
agent-to-agent communication. AGNTCY (Linux Foundation, open-sourced by Cisco
Mar 2025) is not another invocation protocol — it is discovery/identity/
messaging/observability infrastructure (OASF, verifiable identity, SLIM
messaging, observability SDKs) that is "interoperable with" A2A and MCP.

## When to use which

| Situation | Recommended exposure |
|---|---|
| A human, frontend, webhook, or deterministic backend service needs to invoke the agent | **Plain REST/HTTP API** (or the managed platform's REST). Add SSE streaming / async runs + polling or webhooks for long work. |
| The caller is *another agent*, built by a different team/framework/vendor/org, that must discover the agent and delegate a long-running task without seeing inside it | **A2A** (Agent Card + `message/send`/`stream`, task lifecycle, push notifications). |
| The agent needs a capability: read a DB/file, call a SaaS API, run a deterministic function | **A tool — via MCP** if it must be reusable across hosts/clients, or a **native function tool** if it is app-local. |
| One agent in your app should orchestrate specialists and keep the final answer | **Agent-as-a-tool**: OpenAI `Agent.as_tool()`; Cloudflare `agentTool()` (model-decided) / `runAgentTool()` (deterministic, incl. from HTTP handlers); LangGraph subgraph-as-tool. |
| A specialist should take over the conversation and own the reply (triage/routing) | **Handoff**, not agent-as-tool: OpenAI `handoffs=[...]`; LangGraph swarm handoff tools. |
| You own many long-lived agents (chats, documents, sessions, shards) under one user/entity and want direct typed calls with isolated state | **Cloudflare sub-agents** (`subAgent(...).chat()` RPC) rather than agent-as-tool. |
| You need cross-vendor discovery, identity, and observability *across* A2A agents and MCP servers | **AGNTCY** infrastructure *on top of* A2A/MCP — not instead of them. |
| Deterministic, fixed flow (classify → pick agent; fixed pipeline; parallel independent work) | **Orchestrate in code** (`Runner.run` chaining, `asyncio.gather`), not LLM routing — "more deterministic and predictable, in terms of speed, cost and performance." |

No primary source prescribes "always use A2A instead of REST" or vice versa.
Choosing is about *who the caller is and what is on the other end* (human/code
→ REST; foreign agent → A2A; capability/function → tool/MCP; owned specialist
→ agent-as-tool/handoff), not about one pattern being "more standard" than the
others.

## How agents call out — and why the model never calls HTTP directly

Both — but with a crucial indirection: **the model never calls HTTP directly.
Host code (or an MCP server) makes the HTTP request; the model only emits a
structured tool call.**

- **Function/tool calling is the base mechanism.** The model is given tool
  definitions (name, description, JSON Schema arguments); it returns a tool
  call; *application code* executes it — typically an HTTP request to a REST
  API — and returns the result into the conversation. The model "makes no
  network requests and never sees the API key." Cloudflare's own sub-agent
  example has the child agent's `search()` method doing
  `fetch("https://api.example.com/search?q=…")` — plain HTTP inside tool code.
- **MCP is the standardised packaging of that same pattern.** An MCP server
  exposes `tools/list` + `tools/call` (JSON-RPC 2.0 over stdio or Streamable
  HTTP); the server's tool implementation usually calls a REST API underneath.
  So the chain is: model → (function calling) → MCP client → MCP server →
  HTTP REST API → service. MCP adds: runtime discovery (the model learns tools
  at run time instead of compile time), one uniform interface across all
  tools, and credential custody (the server/host holds the key, not the model).
- **OpenAPI → MCP generation exists and is common for bootstrapping.**
  FastMCP's `FastMCP.from_openapi()` "can automatically generate an MCP server
  from any OpenAPI specification." But the same docs warn LLMs achieve
  "significantly better performance with well-designed and curated MCP servers
  than with auto-converted OpenAPI servers" and recommend OpenAPI conversion
  "for bootstrapping and prototyping, not for mirroring your API."
- **Why not give the model a generic `http_request()` tool?** (1) the action
  surface becomes the whole API — a `DELETE` is one token away from a `GET`;
  narrow tools restrict the model to named operations with validated schemas;
  (2) credentials would enter the model's context/traces; with MCP or a
  hand-written tool the host/server holds them; (3) no discoverability contract
  — REST is designed for developers who read docs, MCP's `tools/list` is
  designed for a model at run time; (4) error handling/retries/trimming of
  responses belong in code, not in model output.
- **Why MCP over plain function calling, then?** Function calling is a *model
  feature inside one application*; MCP is a *protocol that makes tools reusable
  across applications*. If the tool is only ever used by your own agent, a
  native function tool calling your REST API directly is simpler and is what
  the SDKs default to.
- **Vendor-policy signal (not a universal rule):** Google's Nov 25 2026 blog
  says that under the Workspace AI Tools Addendum, "AI agents must use
  Workspace MCP servers or the Workspace CLI rather than existing REST APIs.
  Technical enforcement begins on February 1, 2027" — Google is steering
  agents away from raw REST toward protocol-native (MCP/A2A) interfaces for its
  own Workspace data, for permission/DLP/HITL enforcement.

## This platform mapped onto the same picture

### The five doors (verified on `main`)

`docs/architecture/domains/agentic/doors-and-layers.md` §2: a door is "any distinct
surface through which a caller can invoke a capability." Five doors in a
parallel band (parallel to EACH OTHER — side by side at the same layer, none
calling another). Each door has its own identity handling and gate enforcement
point; gate LOGIC is shared and singular (PDP permission, shared approval
engine, budget check, payment gate). "Logic once": a capability is implemented
once (layer 5); a new door is wiring + identity + gate enforcement. G12:
exposure never removes a gate.

| Door | Caller | Invokes | Identity | Gates |
|---|---|---|---|---|
| Chat turn | The user, in conversation | The orchestrator agent's tools — which *are* the MCP command set, same definitions and handlers, called in-process rather than over the protocol | Per-login session | In-turn, before the tool executes |
| HTTP routes | Web UI, cron, external services | Handlers and services in the Worker's fetch layer. The only plain-HTTP door — no other door goes through a route, and a route is never how an agent reaches a capability. | Session reconstructed per request | At the handler/service seam |
| MCP | External MCP clients and hosts | The platform's MCP server — protocol endpoint plus command registry (the openaimp commands, the scanner, the public server) | Per-tool scopes (#1744) | At the MCP factory/adapter |
| A2A | Other agents, external agent clients | The target agent's operation via A2A endpoint dispatch to agent cards (inbound built by #2223) | A2A credentials (one shared bearer today; per-agent credentials = G14) | At dispatch |
| Agent-as-a-tool | An agent, inside its own turn | Via SDK dispatch (`runAgentTool`) — the calling agent hands the other agent a task and gets a result back | Acting agent + principal (two-part attribution, G14) | At the dispatch seam |

Two conflations the doc forbids: chat turn vs MCP (the turn's tools ARE the MCP
command set — same definitions/handlers — but still two doors: in-process tool
calls vs protocol calls, different identity/enforcement); routes vs everything
(routes are the only plain-HTTP door).

### Which HTTP routes call agents (verified on `main`)

API routes reach agents through `actorGateway.dispatch`
(`src/services/cloudflareActorGateway.ts`) — the route forwards the HTTP request
into the agent's DO instance. The web chat itself is NOT an HTTP route — it
reaches the agent over WebSocket (`/agents/orchestrator-agent/<login>`).

- **OrchestratorAgent** — `/api/*` fallthrough (any `/api/*` path not matched by
  an explicit branch); `POST /api/nlq/webhook` and `/api/trading/nlq/webhook`
  (NLQ webhook → internal `/nlq`); `/slack`, `/slack/events`,
  `/slack/interactions` (→ internal `/trading/slack/command`, `/event`,
  `/interaction` on instance `slack_<teamId>`); `/api/governance/seed-halt`
  (shared instance); `/api/iaaa/identity-profile/config` (shared instance);
  `/api/enrichment/status` (per-user instance).
- **ScreenerAgent** — `GET /api/iaaa/quota-usage` (per-user instance).
- **ResearchAgent** — `/api/telemetry/reconcile`.
- **ScheduledAgent** — `POST /api/chains/reconcile` (shared `"default"` instance).
- **Not agent endpoints anymore:** `/api/assurance/payment-workflow/*` is now a
  stateless Worker router (#6857) — it previously fell through to
  OrchestratorAgent.

Limit: the route→agent mapping is verified, but a per-route inventory of every
downstream service each handler calls was not established.

### Chat tools and the MCP protocol (verified on `main`)

The turn's tool set has TWO kinds. (1) Native in-process tools — assembled by
`hooks.getTools()` and executed directly in the isolate: the MAS tools
(`searchKnowledge`, `draftPayment`, `createTaskDraft`, `confirmDraft`,
`rememberFact`, `recallFacts`) and the capability tools. No protocol, no HTTP.
(2) MCP-discovered tools — `meshMcpClient.ts` registers the openaimp server
(`https://agent.internal/mcp`) on the built-in client and
`this.mcp.getAITools()` merges the discovered tools into every turn's tool set
as `tool_openaimp_*` (manual merge; the SDK's `includeMcpTools` is off). Those
ARE called over the MCP protocol (JSON-RPC via Streamable HTTP to the internal
endpoint). The openaimp server's handler is backed by the same
catalog/execution layer (`MCP_TOOLS`, `executeMCPTool` — unchanged; #2494,
owner direction 2026-10-30 "first build a better server, then consume it").

So chat DOES call some tools over MCP, but most tools are in-process. Why not
all over MCP: one implementation, two doors (logic once) — the turn calls the
same handlers directly while the MCP server exposes them over the protocol for
external clients; in-process skips the JSON-RPC round trip per tool call;
identity differs (per-login session in-turn vs per-tool scopes #1744 over MCP);
and not all turn tools are MCP commands at all (workspace, sandbox, browser,
web fetch/search are native per-agent tools). Stock Copilot: when S4 is active
(#3721), a stock turn is steered to its own discovered commands
(`tool_openaimp_stock_copilot_*`), withdrawable by the externalized override.

### Why a command registry when the MCP protocol exists (verified on `main`)

The MCP protocol is the wire language (`tools/list`, `tools/call`) — it does
not own the tools, their handlers, or their permissions. The registry does.
The factory registry (`McpToolFactory`, `MCP_TOOLS`, `executeMCPTool`) is the
single source of truth: one definition exposed through many doors — the MCP
server, the chat turn's tools (the turn's tools ARE the MCP command set), and
the UI surfaces (Tools tab, chat Endpoints tab, IAAA admin MCP tab all read
`GET /api/mcp/catalog`; "a newly registered tool appears in every surface
after deploy, with no client-file edit"; "built from the live registries —
nothing here is a second list", `catalog.ts` #6438). The registry also carries
what the protocol cannot: every tool declares exactly one permission scope
(`mcpPermissionPorts.ts` #1744, completeness-pinned by test), the gate checks
scope BEFORE execution with per-execution cryptographic isolation, denial as
business error + audit. Above it, the G0 registry is the governance layer: per
capability, which doors expose it (the capability × door matrix,
runtime-queryable self-knowledge). The protocol can list one server's tools; it
cannot say which doors expose a capability or what scope it requires.

### The built-in MCP client vs RemoteMcpClient (verified on `main`)

The MCP client manager (`this.mcp`, `addMcpServer`, `getAITools`) lives on the
base Agent (agents 0.32.0); `PortThink extends Think extends Agent`, so EVERY
PortThink agent inherits the client by construction — it needs no building and
no wiring. What varies per class is which MCP servers are registered on the
client it already has (the capability manifest's "wired / not wired" is about
server registration, not the client). `RemoteMcpClient`
(`src/mcps/client/mcpClient.ts`) is a separate, static fetch-based JSON-RPC 2.0
client for external MCP servers (e.g. Stripe/PayPal; protocolVersion
2024-11-05). It exists because `this.mcp` lives on an agent instance inside a
turn; RemoteMcpClient is for deterministic non-turn code with no agent
instance. Only two call sites on main: `src/patterns/paymentStrategies.ts`
(4 sites) and `src/trading/etrade/client.ts` (1 site). A third client,
PublicMcpClient, serves Public.com's hosted MCP.

### E*TRADE case study: no official MCP server

The E*TRADE client (`src/trading/etrade/client.ts`) places orders with two
legs: if `ETRADE_MCP_SERVER_URL` is configured, it calls that server's
`place_order` tool via RemoteMcpClient (equities only; an option strategy on
this leg is refused — "require the native E*TRADE complex-order API");
otherwise the native E*TRADE REST API. **E*TRADE provides no official MCP
server** — official docs read directly (developer.etrade.com homepage +
official FAQ, 2026-11-30): "E*TRADE uses a REST-based API" for account info,
market data, and preview/place equity and option orders, plus a Comet streaming
API for order-status notifications, OAuth for authorization; a
site:developer.etrade.com search for MCP/Model Context Protocol returns zero
results. The MCP servers that exist are community wrappers over that REST API
(etrade-mcp on PyPI: "This project is not affiliated with or endorsed by
E*TRADE or Morgan Stanley"). The repo names no vendor — the URL is
operator-configured — so any server on that leg is a community/self-hosted
wrapper, not an E*TRADE-provided one.

### Can an agent exist without a Durable Object? No, not as a PortThink agent

Think extends Agent and the Agents SDK Agent IS a Durable Object
(`think-or-DO.md`: "A Think class IS a DO agent"). The DO gives durable state
(DO SQLite), scheduling, hibernation, WebSocket chat, turn recovery, and
per-login instance identity. Building agent logic without DO means leaving the
PortThink/Agents SDK base and rebuilding that shell. Owner direction stands:
DO is for agents/reasoning tasks only — deterministic machinery (scheduling,
execution plumbing, data stores) lives on Worker + D1 + Queues + Workflows.

## The agentic model this points to (#6880)

The A2A-dispatch + doors + catalogue model is NOT an agentic model (owner,
2026-11-29). The agentic solution: a PortThink agent (like OrchestratorAgent)
uses other agents AS A TOOL — the agent itself is the tool. Operative form:
**each agent's operations must be exposed as MCP tools AND over A2A** (dual
exposure). #6880 files that build; #3703 is the product registration ("S4 of
epic #3488 (MCP-client slice, to be filed when sequenced)").

## Could not verify / open questions

- **A2A 1.0 text:** the v0.2.6/dev spec was read directly. Secondary sources
  report 1.0.0 (2026-03-12) refactored method names, replaced single `url` with
  `supportedInterfaces`, and moved the card to `/.well-known/agent-card.json`.
  1.0 details are secondary, not verified against the spec text.
- **MCP 2026-07-28 spec text:** the 2025-11-25 spec was read directly and the
  2026-07-28 intro page via search. Secondary sources report the 2026-07-28
  revision made the protocol stateless and deprecated Roots/Sampling/Logging;
  not verified against the spec text itself.
- **Adoption/usage shares:** no source found quantifies how many production
  agents use each style; all "most production stacks run both" claims are
  commentary, not measured data.
- **Per-route service inventory:** the route→agent mapping above is verified,
  but which downstream service each handler calls was not inventoried.
