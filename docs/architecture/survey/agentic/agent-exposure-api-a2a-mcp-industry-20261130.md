---
type: survey
status: snapshot
domains: [agentic, integration, security]
capabilities: [SupraRSI]
issue: null
adr: []
---

# How production agent platforms expose agents — REST vs A2A vs MCP vs agent-as-a-tool

Research date: 2026-11-30. Primary sources were read directly (spec pages, official SDK docs); secondary/commentary sources are labelled as such. "Verified live" here means read from the primary page via the research browser/index fetch on 2026-11-30; nothing was executed or deployed.

## Summary

**Yes — a plain HTTP request invoking an agent is a standard, ubiquitous industry pattern.** Every major managed platform exposes agents behind HTTPS endpoints (usually `POST …/invoke`, `…/runs`, `…:query` / `:streamQuery`, or a threads/runs resource model), and every major framework offers a one-line FastAPI wrapper to do the same self-hosted. That is the baseline exposure style.

**A2A, MCP and agent-as-a-tool are not three competing ways to do the same thing — they sit on different boundaries:**

- **REST/HTTP API** — exposes an agent to *any* caller (app, frontend, webhook, another service). The caller is usually deterministic code, not another agent.
- **A2A** — exposes an agent to *other agents* across frameworks/vendors/orgs, as an opaque peer with a discoverable Agent Card, a task lifecycle, and async/streaming/push semantics.
- **MCP** — exposes *tools, data and prompts* to an agent (or LLM app). It is the agent↔capability boundary, not an agent↔agent boundary.
- **Agent-as-a-tool / sub-agent** (OpenAI `Agent.as_tool()`, LangGraph subgraphs-as-tools, Cloudflare `agentTool()`/`runAgentTool()`, `subAgent()`) — invokes a *child agent inside the same application/process*, where the parent keeps control (or, in Cloudflare's case, the child is a co-located Durable Object). This is in-process/in-system composition, not cross-org interop.

The protocol authors' own rule of thumb (Google, "Meet the A2Family"): *"if it's a quick deterministic resource or action, it's a tool, but if you may end up with a conversation, it's an agent."* And the A2A project's own summary: *"A2A connects the agents to each other; MCP connects each agent to its own tools."* Most production stacks run all of them at different layers: REST at the edge for human/system callers, A2A between independent agents, MCP from each agent down to its tools, agent-as-tool for same-team decomposition.

---

## Findings

### 1. Plain REST/HTTP API exposure of agents — standard pattern? Which platforms/frameworks?

**Answer: Yes, it is the standard baseline. An HTTP request invoking an agent is how essentially every hosted agent platform and self-hosted framework exposes agents.**

Evidence (primary sources):

| Platform / framework | How the agent is invoked over HTTP | Source |
|---|---|---|
| **LangServe (LangChain)** | `add_routes(app, chain, path="/chain")` on FastAPI auto-generates `POST /invoke`, `/batch`, `/stream` (+ `/docs` Swagger, playground). PyPI: "LangServe helps developers deploy LangChain runnables and chains as a REST API." | https://pypi.org/project/langserve/0.0.35/ (index) |
| **LangGraph Agent Server / LangSmith Deployment** | Resource-model REST + SSE: `POST /assistants`, `POST /threads`, `POST /threads/{id}/runs`, `POST /threads/{id}/runs/stream`, `POST /runs`, `GET /threads/{id}/state`, `GET /ok`, `GET /docs`. `langgraph dev` hosts the same API locally. | https://docs.langchain.com/langsmith/agent-server-api/thread-runs/create-run-stream-output (index); https://langchain-ai.github.io/lca-lessons/deepagents/m5/m5.2-local-deployment.html (index) |
| **Google ADK + Vertex AI Agent Engine** | Deployed agent is a REST resource: `GET https://{LOCATION}-aiplatform.googleapis.com/v1/projects/…/reasoningEngines/{id}`; operations `async_stream_query`, `async_create_session`, etc.; `:query` and `:streamQuery?alt=sse` endpoints callable from Postman/curl. | https://docs.cloud.google.com/agent-builder/agent-engine/use/adk (index) |
| **Google ADK built-in server** | `get_fast_api_app()` gives `GET /`, `GET /health`, `GET /agents`, `POST /invoke`; `adk deploy cloud_run` generates a FastAPI server. | Secondary: ADK training material (see notes/06) |
| **Azure AI Foundry Agent Service** | `POST {endpoint}/threads/{threadId}/runs?api-version=v1` creates a run for an agent thread; endpoint form `https://<id>.services.ai.azure.com/api/projects/<project>`. | https://learn.microsoft.com/en-us/rest/api/aifoundry/aiagents/runs/create-run?view=rest-aifoundry-aiagents-v1 (index) |
| **Cloudflare Agents SDK** | Agents are Workers/Durable Objects reached over HTTP/WebSocket at `/agents/<class>/<name>/…` paths (sub-agents under `/sub/…`); `runAgentTool()` is explicitly documented for use "for deterministic workflows, scheduled work, HTTP handlers, or fan-out code" — i.e. an HTTP handler invoking an agent is a first-class use case. | https://developers.cloudflare.com/agents/agent-class/agent-tools/ (verified live); https://developers.cloudflare.com/agents/agent-class/sub-agents/ (verified live) |
| **OpenAI Agents SDK** | The SDK itself is in-process (you wrap `Runner.run()` in your own HTTP handler — typically FastAPI/Express); OpenAI's hosted Agents/Responses API is itself REST. The SDK docs do not prescribe a transport; the transport is the app's choice. | https://openai.github.io/openai-agents-python/multi_agent/ (verified live) |

**Pattern notes, from the sources:**
- The shape is rarely a single bespoke `POST /ask` in managed platforms; it is a **resource model** (assistants → threads → runs; or sessions → query) because agents are stateful and long-running. That is why you see `runs/stream` (SSE), `runs/wait`, `runs/{id}/cancel`, and push/webhook completion — plain request/response HTTP times out on long agent work, so platforms add streaming, polling, or webhooks on top of REST.
- LangChain's own positioning (secondary, fast.io): for production at scale it now recommends LangSmith Deployment over standalone LangServe; LangServe remains for prototypes/self-hosted. So "plain REST" is standard, but the *managed* REST server (with persistence, queues, scaling) is what vendors push for production.
- A2A itself is also HTTP: "A2A communication MUST occur over HTTP(S)" with JSON-RPC 2.0 payloads — so A2A is a *standardised* HTTP API for agents, not an alternative to HTTP.

### 2. A2A vs MCP vs agent-as-a-tool / sub-agents — purpose and differences

| | **A2A (Google → Linux Foundation / Agentic AI Foundation)** | **MCP (Anthropic → Agentic AI Foundation)** | **Agent-as-a-tool / sub-agent (framework-internal)** |
|---|---|---|---|
| **Boundary** | Agent ↔ agent (horizontal, peer-to-peer) | Agent/LLM app ↔ tools, data, prompts (vertical, down to capabilities) | Parent agent ↔ child agent inside one app/system |
| **Other side** | An independent, *opaque* agent: own model, memory, tools, vendor, org. Caller sees only the public contract. | A tool/data source: a function with a JSON schema, a resource, a prompt template. No model of its own. | A subordinate agent the parent owns/controls, in the same codebase or (Cloudflare) the same Worker/Durable Object system. |
| **Unit of work** | A **Task**: stateful lifecycle (submitted → working → completed/failed, incl. input-required/auth-required), long-running, human-in-the-loop, streaming (SSE) + push notifications (webhook). | A **tool call**: synchronous, discrete `tools/call` with structured input/output; also `resources/read`, `prompts/get`. | A **nested run / turn**: parent invokes child, gets a summary/result back, keeps the floor (agent-as-tool); or a **handoff**, where control transfers to the specialist. |
| **Discovery** | **Agent Card** — JSON at `/.well-known/agent-card.json` (1.0) / `/.well-known/agent.json` (0.2.x): name, description, skills, endpoint URL, capabilities, auth schemes. Also registries/catalogs. | `tools/list` at runtime over an established client↔server connection; MCP Registry as a catalog. No per-tool well-known URL. | None needed — the child is referenced directly in code (`Agent.as_tool()`, `agentTool(Researcher)`, `subAgent(Researcher, "research-1")`, subgraph as a node). |
| **Transport** | HTTP(S) mandatory; JSON-RPC 2.0; SSE streaming; gRPC and HTTP+JSON bindings in 1.0. | JSON-RPC 2.0 over stdio (local) or Streamable HTTP (remote). | In-process function call (OpenAI, LangGraph) or typed RPC stub to a co-located Durable Object (Cloudflare `subAgent()`). |
| **Auth** | Standard web auth declared in the Agent Card (OAuth 2.0, Bearer, API key, mTLS); every request authenticated; 401/403. | Host holds credentials; OAuth/bearer/API key on the MCP transport. MCP spec stresses user consent, tool safety, and that tool descriptions are untrusted. | Same-process trust / parent-controlled; Cloudflare sub-agents have access-control hooks (`onBeforeSubAgent`, `hasSubAgent`). |
| **Governance / origin** | Announced by Google Apr 9 2025 (50+ partners); donated to Linux Foundation Jun 2025; v1.0.0 Mar 12 2026 (secondary sources). | Created by Anthropic, open-sourced Nov 25 2024; donated to Agentic AI Foundation (Linux Foundation) Dec 2025. | Vendor/framework feature, not a protocol: OpenAI Agents SDK, LangGraph, Cloudflare Agents SDK. |

**What each source actually says (primary quotes/paraphrases):**
- **A2A spec** (https://a2a-protocol.org/v0.2.6/specification/, verified live): A2A's goal is to let agents "Discover each other's capabilities… Manage collaborative tasks… Securely exchange information to achieve user goals **without needing access to each other's internal state, memory, or tools**." Principles include "Opaque Execution" and "Async First."
- **A2A "What is A2A?"** (https://a2a-protocol.org/v0.2.6/topics/what-is-a2a/, verified live): the motivating example is trip planning across flight, hotel, tour and currency agents "built by different teams, using different technologies, and owned by different organizations."
- **MCP spec** (https://modelcontextprotocol.io/specification/2025-11-25, verified live): "an open protocol that enables seamless integration between LLM applications and external data sources and tools"; servers offer Resources, Prompts, Tools; hosts/clients/servers over JSON-RPC 2.0. MCP intro (https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro): "Think of MCP like a USB-C port for AI applications."
- **OpenAI Agents SDK** (https://openai.github.io/openai-agents-python/multi_agent/, verified live): "Agents as tools — A manager agent keeps control of the conversation and calls specialist agents through `Agent.as_tool()`" vs "Handoffs — A triage agent routes the conversation to a specialist, and that specialist becomes the active agent for the rest of the turn."
- **Cloudflare agent-tools** (verified live): "Agents as tools let one chat agent dispatch another chat-capable sub-agent as part of its work. The child is a real sub-agent with its own Durable Object storage, messages, tools, resumable stream, and drill-in URL." `agentTool()` = model-decided delegation; `runAgentTool()` = imperative/deterministic (HTTP handlers, scheduled work, fan-out), idempotent by `runId`, optionally `detached` for background work.
- **Cloudflare sub-agents** (verified live): "Spawn child agents as co-located Durable Objects with their own isolated SQLite storage. The parent gets a typed RPC stub for calling methods on the child." Use when "a single user or entity owns an open-ended set of long-lived agents, such as chats, documents, sessions, shards, or projects." And: "If you want a parent chat agent to dispatch another chat-capable agent during a single turn and render that child's progress inline, use Agents as tools."
- **LangGraph** (secondary, forum.langchain.com): two first-class patterns — subgraph embedded as a node (tightest integration, shared checkpoints/interrupts) vs subgraph wrapped as a tool (`RunnableLambda(...).as_tool(...)`, LLM-driven selection). Supervisor = central node routing via `Command`; swarm = handoff tools returning `Command(goto=peer, graph=Command.PARENT)`.
- **AGNTCY** (Linux Foundation press release, https://www.linuxfoundation.org/press/linux-foundation-welcomes-the-agntcy-project-to-standardize-open-multi-agent-system-infrastructure-and-break-down-ai-agent-silos, index): not another invocation protocol — it is discovery/identity/messaging/observability infrastructure (OASF, verifiable identity, SLIM messaging, observability SDKs) that is "interoperable with" A2A and MCP, "making A2A agents and MCP servers discoverable through AGNTCY directories." Open-sourced by Cisco Mar 2025, donated to the Linux Foundation Jul 29 2025.

**Complementary, not competing — the authors say so explicitly:**
- Google's A2A launch framing (via secondary sources quoting it): "A2A is an open protocol that complements Anthropic's Model Context Protocol (MCP)," MCP providing tools/context, A2A handling agent-to-agent communication.
- Google Open Source Blog, "Meet the A2Family" (https://opensource.googleblog.com/2026/04/meet-the-a2family.html, index): "Since day one A2A has loved MCP… they are a family that works better together." And the decision rule: "if it's a quick deterministic resource or action, it's a tool, but if you may end up with a conversation, it's an agent."

### 3. When to use REST vs A2A vs agent-as-tool — what the authors/frameworks recommend

| Situation | Recommended exposure | Basis |
|---|---|---|
| A human, frontend, webhook, or deterministic backend service needs to invoke the agent | **Plain REST/HTTP API** (or the managed platform's REST: LangGraph Agent Server, Vertex Agent Engine, Azure Foundry, Cloudflare Worker route). Add SSE streaming / async runs + polling or webhooks for long work. | Universal practice across all platforms surveyed; LangServe/LangGraph/ADK/Azure docs. |
| The caller is *another agent*, built by a different team/framework/vendor/org, that must discover the agent and delegate a long-running task without seeing inside it | **A2A** (Agent Card + `message/send`/`stream`, task lifecycle, push notifications). | A2A spec §1–§2; "What is A2A?" trip-planning example; A2A's opaque-execution and async-first principles. |
| The agent needs a capability: read a DB/file, call a SaaS API, run a deterministic function | **A tool — via MCP** if it must be reusable across hosts/clients, or a **native function tool** if it is app-local. | MCP spec (tools/resources/prompts); Google A2Family rule ("quick deterministic resource or action → tool"). |
| One agent in your app should orchestrate specialists and keep the final answer | **Agent-as-a-tool**: OpenAI `Agent.as_tool()`; Cloudflare `agentTool()` (model-decided) / `runAgentTool()` (deterministic, incl. from HTTP handlers); LangGraph subgraph-as-tool. | OpenAI orchestration docs, verbatim table (see §2); Cloudflare agent-tools docs. |
| A specialist should take over the conversation and own the reply (triage/routing) | **Handoff**, not agent-as-tool: OpenAI `handoffs=[...]`; LangGraph swarm handoff tools. | OpenAI: "Use handoffs when routing itself is part of the workflow and you want the chosen specialist to own the remainder of the current turn." |
| You own many long-lived agents (chats, documents, sessions, shards) under one user/entity and want direct typed calls with isolated state | **Cloudflare sub-agents** (`subAgent(...).chat()` RPC) rather than agent-as-tool. | Cloudflare sub-agents docs, verbatim (see §2). |
| You need cross-vendor discovery, identity, and observability *across* A2A agents and MCP servers | **AGNTCY** infrastructure (Directory/OASF, identity, SLIM, observability) *on top of* A2A/MCP — not instead of them. | Linux Foundation AGNTCY announcement. |
| Deterministic, fixed flow (classify → pick agent; fixed pipeline; parallel independent work) | **Orchestrate in code** (`Runner.run` chaining, `asyncio.gather`), not LLM routing — "more deterministic and predictable, in terms of speed, cost and performance." | OpenAI Agents SDK orchestration docs. |

**What the sources do *not* say:** no primary source I found prescribes "always use A2A instead of REST" or vice versa. The consistent message is layering: REST is the transport/exposure baseline (A2A itself runs over HTTPS), A2A standardises the agent↔agent contract on top of HTTP, MCP standardises the agent↔tool contract, and agent-as-tool is an in-app composition pattern. Choosing is about *who the caller is and what is on the other end* (human/code → REST; foreign agent → A2A; capability/function → tool/MCP; owned specialist → agent-as-tool/handoff), not about one pattern being "more standard" than the others.

### 4. Do agents themselves call HTTP APIs to reach capabilities, or do they use other mechanisms, and why?

**Both — but with a crucial indirection: the model never calls HTTP directly. Host code (or an MCP server) makes the HTTP request; the model only emits a structured tool call.**

- **Function/tool calling is the base mechanism.** The model is given tool definitions (name, description, JSON Schema arguments); it returns a tool call; *application code* executes it — typically an HTTP request to a REST API — and returns the result into the conversation. The model "makes no network requests and never sees the API key" (secondary explainer, genesisarbitrage.com; consistent with all SDK docs). This is how OpenAI Agents SDK function tools, LangChain/LangGraph tools, and Cloudflare agent tools work. Cloudflare's own sub-agent example has the child agent's `search()` method doing `fetch("https://api.example.com/search?q=…")` — plain HTTP inside tool code.
- **MCP is the standardised packaging of that same pattern.** An MCP server exposes `tools/list` + `tools/call` (JSON-RPC 2.0 over stdio or Streamable HTTP); the server's tool implementation usually calls a REST API underneath. "Many MCP servers that talk to a SaaS product call its REST API underneath" (secondary, lsquarem.com). So the chain is: model → (function calling) → MCP client → MCP server → HTTP REST API → service. MCP adds: runtime discovery (the model learns tools at run time instead of compile time), one uniform interface across all tools, and credential custody (the server/host holds the key, not the model).
- **OpenAPI → MCP generation exists and is common for bootstrapping.** FastMCP's `FastMCP.from_openapi()` "can automatically generate an MCP server from any OpenAPI specification… converts API endpoints into the appropriate MCP components" (https://github.com/vineetp6/fastmcp/blob/HEAD/docs/integrations/openapi.mdx, index). But the same docs warn LLMs achieve "significantly better performance with well-designed and curated MCP servers than with auto-converted OpenAPI servers" and recommend OpenAPI conversion "for bootstrapping and prototyping, not for mirroring your API."
- **Why not give the model a generic `http_request()` tool?** (secondary analysis, lsquarem.com — reasoning consistent with MCP spec's security section): (1) the action surface becomes the whole API — a `DELETE` is one token away from a `GET`; narrow tools restrict the model to named operations with validated schemas; (2) credentials would enter the model's context/traces; with MCP or a hand-written tool the host/server holds them; (3) no discoverability contract — REST is designed for developers who read docs, MCP's `tools/list` is designed for a model at run time; (4) error handling/retries/trimming of responses belong in code, not in model output.
- **Why MCP over plain function calling, then?** Function calling is a *model feature inside one application*; MCP is a *protocol that makes tools reusable across applications* — "the model uses function calling, the tools come from MCP servers, and the servers call your APIs" (secondary, digitalapi.ai). If the tool is only ever used by your own agent, a native function tool calling your REST API directly is simpler and is what the SDKs default to.
- **Vendor-policy signal (not a universal rule):** Google's Nov 25 2026 blog (https://cloud.google.com/blog/products/identity-security/deploying-agents-safely-in-your-enterprise, index) says that under the Workspace AI Tools Addendum, "AI agents must use Workspace MCP servers or the Workspace CLI rather than existing REST APIs. Technical enforcement begins on February 1, 2027" — i.e. Google is steering agents away from raw REST toward protocol-native (MCP/A2A) interfaces for its own Workspace data, for permission/DLP/HITL enforcement. Google Cloud Agent Gateway is described as "a protocol-native gateway for LLM, MCP, and Agent2Agent (A2A) traffic."

---

## Could not verify / open questions

- **A2A 1.0 text:** I read the v0.2.6/dev spec directly. Secondary sources report 1.0.0 (2026-03-12) refactored method names (`SendMessage`/`GetTask`), replaced single `url` with `supportedInterfaces`, and moved the card to `/.well-known/agent-card.json`. I did not verify the 1.0 spec text directly; treat 1.0 details as secondary.
- **MCP 2026-07-28 spec text:** I read the 2025-11-25 spec directly and the 2026-07-28 intro page via search. Secondary sources report the 2026-07-28 revision made the protocol stateless and deprecated Roots/Sampling/Logging; not verified against the spec text itself.
- **LangServe's current official status:** PyPI pages are old snapshots; LangChain's current docs position (LangServe vs LangSmith Deployment) is corroborated only by secondary sources. The LangGraph Agent Server API reference on docs.langchain.com is current and primary.
- **Adoption/usage shares:** no source found quantifies how many production agents use each style; all "most production stacks run both" claims are commentary, not measured data.
- No live deployment was exercised; all findings are documentary.

## Sources

Primary (read 2026-11-30):
- A2A Specification (v0.2.6/dev) — https://a2a-protocol.org/v0.2.6/specification/
- A2A, "What is A2A?" — https://a2a-protocol.org/v0.2.6/topics/what-is-a2a/
- MCP Specification (2025-11-25) — https://modelcontextprotocol.io/specification/2025-11-25
- MCP, "What is the Model Context Protocol (MCP)?" — https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro
- OpenAI Agents SDK, "Agent orchestration" — https://openai.github.io/openai-agents-python/multi_agent/
- OpenAI, "Orchestration and handoffs" — https://developers.openai.com/api/docs/guides/agents/orchestration
- Cloudflare, "Agents as tools" — https://developers.cloudflare.com/agents/agent-class/agent-tools/
- Cloudflare, "Sub-agents" — https://developers.cloudflare.com/agents/agent-class/sub-agents/
- LangChain, LangGraph Agent Server API ("Create Run, Stream Output") — https://docs.langchain.com/langsmith/agent-server-api/thread-runs/create-run-stream-output
- Linux Foundation, "Linux Foundation Welcomes the AGNTCY Project…" — https://www.linuxfoundation.org/press/linux-foundation-welcomes-the-agntcy-project-to-standardize-open-multi-agent-system-infrastructure-and-break-down-ai-agent-silos
- Google Cloud, "Use an Agent Development Kit agent" (Vertex AI Agent Engine) — https://docs.cloud.google.com/agent-builder/agent-engine/use/adk
- Microsoft Learn, "Runs – Create Run – REST API (Azure AI Foundry)" — https://learn.microsoft.com/en-us/rest/api/aifoundry/aiagents/runs/create-run?view=rest-aifoundry-aiagents-v1
- LangServe (PyPI) — https://pypi.org/project/langserve/0.0.35/
- Google Open Source Blog, "Meet the A2Family" — https://opensource.googleblog.com/2026/04/meet-the-a2family.html
- Google Cloud Blog, "Deploying agents safely in your enterprise" — https://cloud.google.com/blog/products/identity-security/deploying-agents-safely-in-your-enterprise

Secondary / commentary (used only where labelled):
- FastMCP OpenAPI integration — https://github.com/vineetp6/fastmcp/blob/HEAD/docs/integrations/openapi.mdx
- LangGraph local deployment lesson — https://langchain-ai.github.io/lca-lessons/deepagents/m5/m5.2-local-deployment.html
- LangChain forum, "How to use a subgraph as a tool?" — https://forum.langchain.com/t/how-to-use-a-subgraph-as-a-tool/2175/2
- A2A 1.0 reporting — https://www.justmalhar.com/blog/what-is-the-a2a-protocol/ and https://www.horizon-ai.ai/en/glossary/a2a
- MCP vs REST — https://lsquarem.com/docs/learn/mcp/mcp-vs-rest-api
- MCP vs function calling vs APIs — https://www.digitalapi.ai/blogs/mcp-vs-function-calling
- Agents calling crypto/market APIs via tools — https://genesisarbitrage.com/en/blog/crypto-api-ai-agents
- OpenAI Agents SDK MCP options — https://www.scalekit.com/blog/openai-agents-sdk-mcp-oauth
- AGNTCY background — https://www.splunk.com/en_us/blog/artificial-intelligence/agntcy-structure-the-internet-of-agents.html

Per-source notes: notes/01-a2a-spec.md, notes/02-mcp-spec.md, notes/03-openai-agents-sdk.md, notes/04-cloudflare-agents.md, notes/05-langgraph-langserve.md, notes/06-rest-platforms.md, notes/07-agntcy.md, notes/08-agents-calling-apis.md
