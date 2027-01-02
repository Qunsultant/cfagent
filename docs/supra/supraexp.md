# SupraExp — the UX Platform (Experience)

Client boundary (#8912): pure seed definitions via narrow client entries only (`@supra/res/client`); server barrels never enter the client graph. Allow AND block lists are externalized config (`config/full-verification.json` `clientImports`, block wins, `@supra/*` default-deny); add/remove an entry there — no code change — enforced always by the required `client-graph` full-verification step.

**Status:** Capability record, 2026-11-30. Issue: #6947.
**Owner direction 2026-11-30:** name the UX capability **SupraExp** — the UX platform,
agentic, independently deployable, highly cohesive, loosely coupled, composable.
**Programme:** UX as a platform/product (#3695); standalone deployability (#6946);
agentic UX (#3082). **Canonical record:** [`supralab.md`](supralab.md) names SupraExp
as the fifteenth-named SupraHub capability (Experience layer).
**Plan:** [`../plans/supraexp-plan.md`](../plans/supraexp-plan.md) — living plan, status table updated every slice PR.
**Design:** [`../architecture/solution/supraexp-solution.md`](../architecture/solution/supraexp-solution.md) — living design record, updated in the same PR as code.

## 1. What SupraExp is

SupraExp is the fifteenth-named SupraHub capability and the Experience layer of the platform:
the UX platform — the human-facing surface of SupraHub. It is the place where a person
sees, steers, and approves everything the other twenty-eight capabilities do, and the place
where agents meet the human.

SupraExp is a **platform**, not a page set. One shell (PageTemplate/PageShell), one
primitive set (`src/client/components/ui/`), one token system (`designTokens.ts` →
`tokens.css`), one control plane (approvals, conformance gates, token-only styling,
primitives-only components). Products are **compositions** of that one core, configured
— never separate codebases. That is how one platform offers different UX products
without violating one-of-everything: one core, many compositions.

SupraExp renders and gathers. It executes nothing (SupraFlo), decides nothing about
when work fires (SupraTik) or allocation (SupraCap), and sets no risk limits (SupraPre).
A risk refusal is SupraPre's, shown by name in SupraExp, never overridden there.

## 2. Prominent aspects

- **Agentic UX (#3082).** The UX is becoming an agentic surface: agents drive, render,
  and transact through it under the existing control plane. Today it is agent-*assisted*
  (Chat over WebSocket, TickerAgent quotes, voice trading, autopilot verdicts, the
  approvals queue as human-in-the-loop); #3082 adds the agent protocols (AG-UI, A2UI,
  A2A, UCP/ACP-commerce) so agents can stream events to the UI, emit UI, and negotiate
  with other agents through the UI — one catalog, one control plane, no per-protocol
  bespoke chrome.
- **Independently deployable (#6946).** All of UX — and nothing else — deploys on a
  standalone/dedicated worker: the **UX docker**, containing only UX code (the client
  bundle plus the minimal edge shell: session injection for `/` and `/index.html`,
  static-asset serving). No API routes, no MCP/A2A, no DOs, no D1, no queues, no
  workflows, no crons. A UX-only change redeploys only the UX; an API/MCP/data change
  never redeploys the UX. A CI boundary pin proves the docker holds no application code.
- **Highly cohesive.** One shell, one primitive set, one token system, one control
  plane. Every product, channel, and surface is built from the same core, so a fix in
  the shared layer fixes every product at once and a gate in the control plane guards
  every surface at once.
- **Loosely coupled.** SupraExp touches SupraHub only through the contract (§4): sync
  REST + async WebSocket + webhook/queue events; MCP behind the API; A2A server-side.
  No direct imports from server code, no shared mutable state, no second copy of a
  capability's logic inside the UX.
- **Composable.** Products are composed by configuration over the one core (nav config,
  presets, feature gates, platform context — platform → tenant → user → subscription /
  tier → role, resolved once server-side per session). A new product is a new
  composition, not a new app.
- **Product-neutral naming, common components, libraries (§12).** Components are named
  for what they do, not the product or broker they were first built for — unless
  broker-specific and unrefactorable into a common component (#6951). Every surface
  builds from the one primitive set; custom code gives way to libraries where a
  depended-on library already does the job.

## 3. Products

The product catalog comes from the existing preset shapes (alltabs, research, trading,
payment, marketing, platform, minimal, none). S1 of #6946 defines the catalog; the
seven products below are the working catalog. `none` is not a product — it is the
persisted empty state (no tabs).

| Product | Features | Surfaces |
|---|---|---|
| **Trading** | Order placement through the approvals queue; broker bindings (Settings-only); positions and holdings; options flows; market flow. | Trading tab, order ticket (badge display-only; binding lives in Settings), positions/holdings, options flows, approvals for orders. |
| **Research** | Stock + options screening; idea discovery; reading; reporting; AI Search. | Screeners (stock + options), Research Hub, reports, AI Search. |
| **Autopilot** | Intent evaluation against the 8-rule policy envelope; verdicts; run/pause; kill switch; orders-today counting; balance snapshot; per-symbol exposure. Never places orders. | Autopilot page (the landing tab), policy verdicts, run/pause, kill switch, orders-today counting, balance snapshot, per-symbol exposure. |
| **Payments** | x402 payments; wallet; payment approvals; commercial transactions under the approvals queue. | x402 payments, wallet, payment approvals, commercial surfaces. |
| **Platform / Admin** | Tenant + environment configuration; Security Hub / IAAA admin; navigation config; schedules and goals admin; operators. | Settings (Broker, Environment, Data Hub, navigation), Security Hub / IAAA admin, platform admin, schedules and goals admin, operators. |
| **Marketing** | Referrals; market-facing surfaces. | Referrals, marketing surfaces. |
| **Minimal** | The smallest composition, for a single task or embedded use. | The `minimal` preset composition — the same core, the smallest configuration. |

Each product is served through the UX worker's
routing — same platform core, different composition, resolved per session.

## 4. Channels

SupraExp reaches the human through four channels. The ticker tape is a live stream
inside the GUI, not a channel.

- **GUI.** The primary channel: the app shell (PageTemplate/PageShell), tabs, sub-tabs,
  menus, tables, and panels. Every menu, sub-menu, tab, and sub-tab has its own unique
  URL. Token-only styling, primitives-only components, WCAG 2.2 AA.
- **Chat.** The conversational channel: the Chat tab. The user talks to an agent; the
  agent does the work; the human stays in the loop through the approvals queue. See
  §5 for how Chat communicates with SupraHub.
- **Voice.** The spoken channel: voice trading (ChatComposerVoiceControl) and the
  per-copilot voice channel (browser Web Speech by default; model STT/TTS optional).
  Authenticated per user, like every other channel.
- **Notifications.** The attention channel: the global Toast for transient feedback
  (bottom-right, app root) and inline Notice for persistent state. Run-completion
  delivery (Slack/email) is SupraQue-driven delivery surfaced through the UX. The
  screener notification rule holds: notifications fire only after a run completes,
  never partial/intermediate messages while data is still processing.

The AI Search chat widget (#3304) is a planned chat surface: the backend already
exists (AiSearchAgent + SearchHub results list, no chat). It lands as a Chat-channel
surface under this same contract, not as a separate channel.

## 5. How Chat communicates with SupraHub — and why not MCP

Chat is user → agent conversation over **WebSocket** (`useAgentChat` → OrchestratorAgent),
in the AG-UI shape: a typed event stream carrying text, tool calls, state deltas, and
human-input interrupts. The conversation streams; the human can interrupt it; the
agent can ask the human a question mid-turn. The approvals queue is the human-in-the-
loop for anything the agent proposes to do.

The agent, server-side, invokes tools **via MCP** through `meshMcpClient.ts` (#2496,
the SDK MCP path) — for example the broker MCP seam (#3410) and the stateless scanner
MCP (#6765). MCP is where the agent reaches capabilities. It is not where the chat
reaches the agent.

**Why Chat does not speak MCP:**

- **MCP is agent → tool invocation — and yes, it can stream.** Its Streamable HTTP transport answers a tool call with a single JSON object or an SSE stream scoped to that request (progress notifications, then the final result). Streaming was never the missing piece. What is missing is the conversation: every MCP message is client-initiated — the server answers a request, it cannot open a new turn unprompted — and the protocol carries no multi-turn human dialogue, no approvals, and no UI events. Its server-to-client input requests (sampling, elicitation) are structured input, not a conversational turn. A chat is a conversation with a person in it; MCP is a function call with no person in it. The two shapes do not substitute for each other.
- **MCP in the browser would expose tool credentials and session material** to the
  client and duplicate the REST API in a second protocol. The browser is not a
  trusted tool-calling environment. Tools are called server-side, behind the API,
  where auth, policy, and the ledger already live.
- **The agent-to-UI protocol is AG-UI, not MCP** (#3082). AG-UI carries what a chat
  needs — streamed text, tool-call visibility, state deltas, interrupts — and A2UI
  carries what an agent-rendered surface needs — UI emitted from one catalog under
  the one control plane.

So the split is: the user talks to the agent over WebSocket (AG-UI shape); the agent
talks to capabilities over MCP, server-side; the agent talks to other agents over A2A,
server-side; the agent renders into the UX over AG-UI/A2UI. Each protocol in exactly
one place — no protocol doing two jobs.

```text
Chat flow — user to capability and back

User ──► Chat tab (GUI) ──► WebSocket (AG-UI event stream) ──► OrchestratorAgent
                                                                  │
                                        Think merges MCP tools (meshMcpClient.ts, #2496)
                                                                  │
                                      ┌───────────────┴───────────────┐
                                      ▼                               ▼
                                MCP server:                     MCP server:
                                broker MCP seam (#3410)         stateless scanner MCP (#6765)
                                      │                               │
                                      └───────────────┬───────────────┘
                                                      ▼
                                            Capability (SupraFlo / SupraTap / …)
                                                      │
                                            result ──► setState broadcast ──► WebSocket ──► UI renders
                                                      │
                                            anything needing a human ──► approvals queue (HITL)
```

## 6. The communication contract (UX platform ↔ SupraHub)

| Leg | Protocol | What crosses it |
|---|---|---|
| Sync | REST `/api/*` | Commands and queries — anything the user does deliberately (reads, CRUD, commands). Typed, versioned. The workhorse. |
| Async | WebSocket state sync | Push — agent state (`useAgent` / OrchestratorAgent `setState` broadcast — the #6152 pattern), live data (TickerAgent quotes), run/job progress. Server-initiated; the UX subscribes, never polls. |
| Async | Webhooks + queues | Server-to-server ingress — signed webhook → `onWebhook` (`src/agents/orchestrator.ts:430`) → `setState` broadcast; durable async work on `job-pipeline-events` / `screener-events`. |
| Capability | MCP (behind the API) | Agent → tool invocation, server-side only. The UX consumes the same capabilities through REST/WS; it only explores/registers MCP surfaces (`McpApiExplorer`). |
| Agent | A2A (server-side) | Agent → agent negotiation. Surfaced in the UX (approvals, verdicts, census), never spoken by it. |
| Agent-to-UI | AG-UI / A2UI (#3082) | Agents stream events to the UI and emit UI from one catalog, under the one control plane. |

```text
User command flow — sync (deliberate action)

User does something deliberate (clicks, types, submits)
  │  GUI
  ▼
REST /api/* ──► Worker ──► Durable Object / agent ──► capability (SupraFlo / SupraExe / …)
  │                                                              │
  │                                                              ▼
  └────────── response (typed, versioned) ◄── result ───────────┘
  │
  ▼
UI renders the result; live state follows over WebSocket (setState), never by polling
```

```text
Event flow — async (the platform speaks first)

Capability emits a signal (run completes, stage event, delivery ready)
  │
  ▼
queue (job-pipeline-events / screener-events) or signed webhook
  │
  ▼
onWebhook (src/agents/orchestrator.ts:430) ──► setState broadcast
  │
  ▼
WebSocket ──► UI updates (run/job progress, stage events, delivery)
  │
  └──► delivery (Slack / email) via SupraQue — only after a run completes, never partial
```

```text
Layer map — where SupraExp sits and how it reaches the rest of the platform

Human
  │
  ├──► GUI ──────────┐
  ├──► Chat ─────────┤
  ├──► Voice ────────┤
  └──► Notifications │
                      ▼
            SupraExp — Experience layer
            one shell · one primitive set · one token system · one control plane
            products = compositions of the core, resolved per session
            (platform → tenant → user → subscription/tier → role)
                      │
                      │  contract (§6): REST · WebSocket · webhooks+queues
                      │  MCP-behind-API · A2A · AG-UI/A2UI
                      ▼
            SupraHub
            ├── Orchestration Core ── SupraFlo · SupraTik · SupraQue
            ├── Data & Features ───── SupraTap
            ├── Research & R&D ────── SupraRes · SupraSim
            ├── RSI & Evolution ───── SupraKno · SupraAud · SupraSyn
            ├── Live Execution ────── SupraExe · SupraCap
            └── Safety & Audit ────── SupraPre · SupraLin · SupraSec
```

## 7. Interfaces to the other capabilities

SupraExp renders every capability and executes none of them. The matrix states, per
capability: what the UX renders, what the user commands through it, what arrives live
over WebSocket, what arrives as webhook/queue events, and what SupraExp never does.
Most capabilities reach the UX through REST (commands) + WebSocket (live state); only
SupraQue brings events in — the matrix makes that shape visible.

| Capability | Renders | User commands | Live updates (WebSocket) | Events in (webhook/queue) | Never does |
|---|---|---|---|---|---|
| **SupraSec** — security and trust | Sign-in (OAuth via `/auth/*`); Security Hub / IAAA admin; membership, roles, policy state. SupraSec guards every SupraExp surface; sign-in gates all of them. | Sign in; administer membership, roles, policy (admin). | — | — | Override a security finding or a policy gate. Guards cannot be overruled by an agent seeking release. |
| **SupraFlo** — workflow execution | Job control with W9 UX control parity; run/job state rendered live. | Run, pause, resume, cancel, retry, replay, rerun, restart, stop, settle. | Run/job state and progress. | — | Execute a job itself. The UX requests runs through SupraFlo. |
| **SupraTik** — scheduling | Schedules home (Background Tasks + Queues sub-tabs), schedule state, missed/late ticks visible in schedule state. | — (view-only). | — | — | Decide when work fires. That is SupraTik's, shown, not set, by the UX. |
| **SupraQue** — queues / events | Event subscription: stage events and delivery rendered as they arrive. | — (subscribe / render). | Stage events as they arrive. | Stage events, delivery, run-completion delivery (Slack/email). | Execute from a queue. Queues carry signals; the UX never treats one as an executor. |
| **SupraTap** — data providers, feeds | Provider picker, data-provider settings, universes; quotes via TickerAgent; Data Hub. | Choose / configure provider; pick universe. | Live quotes (TickerAgent). | — | Evaluate strategies. Data is shown; evaluation belongs to SupraSim; research belongs to SupraRes. |
| **SupraBox** — sandboxing | Isolated sandbox sessions for bounded research, evaluation, and agent work. | Run bounded work in isolation. | — | — | Execute production jobs or authorize capital from the sandbox. |
| **SupraSim** — simulation | Strategy evaluation results, paper-trading views, simulation outcomes. | — (view results). | — | — | Present simulation as live performance. Independent evaluation is SupraAud's. |
| **SupraKno** — reports, search, memory | Reports, AI Search, the searchable record, institutional memory surfaces. | Search, read. | — | — | Judge performance. Judgement is SupraAud's. |
| **SupraAud** — evaluation / audit | Audit verdicts, performance, alpha-decay, drift — rendered for the human, by name. | — (view verdicts). | — | — | Re-judge a verdict in the UI. A verdict is shown, not edited. |
| **SupraSyn** — synthesis | Synthesized tools appear in the UX through the one catalog (A2UI); a synthesized tool is usable only after review, signing, and staged promotion. | Use a reviewed / signed / promoted tool. | — | — | Run unsanctioned synthesis or a prompt-driven production self-modification. |
| **SupraExe** — order execution | The order ticket; fills and reconciliation rendered. | Place / cancel orders — only through the approvals queue. | — | — | Place or cancel an order without the approvals gate — and never in the Public account without explicit confirmation. |
| **SupraCap** — allocation | Allocation and sleeve views, position sizing, portfolio and holdings. | — (view). | — | — | Size a position or move capital. Allocation is SupraCap's decision, shown by the UX. |
| **SupraPre** — risk | Risk refusals shown **by name**, with the invariant that failed. | — (view refusals). | — | — | Override a refusal, offer an override, or hide one. A refusal is never silent and never bypassable from the UX. |
| **SupraLin** — lineage, observability | Lineage views, audit trail, observability over SupraRec's run ledger — the trace from decision to record, rendered for the human. | — (view the trace). | — | — | Substitute telemetry for audit. The UX shows the ledger; it does not rewrite it. |

## 8. Relation to SupraHub

SupraExp is a capability **inside** the SupraHub boundary — one of the twenty-nine —
not a separate platform and not an executor. It is the boundary's human face.

- **Runtime:** independently deployable (#6946) as the UX docker — its own worker, its
  own deploy, its own rollback — while remaining a SupraHub capability by contract.
- **Contact:** only through the contract in §6. No direct imports from server code, no
  shared mutable state, no capability logic duplicated inside the UX.
- **Products:** compositions of the one core, resolved per session by the
  platform-context resolver (platform → tenant → user → subscription/tier → role).
  The resolver already drives nav, routes, feature gates, and copilot; under SupraExp
  it also resolves which product composition a session sees.
- **Programme home:** UX as a platform/product (#3695) — SupraExp is its capability
  name, #6946 its deployment axis, #3082 its agentic axis, #6151/#6152 its context
  seam.

## 9. Futuristic agentic features (RSI / ASI)

SupraExp is where recursive self-improvement (RSI) meets the human — and where, as
capabilities approach superintelligence (ASI), the human keeps a control plane at all.

- **Agentic UX (#3082).** From agent-assisted (today) to agentic: agents drive, render,
  and transact through the UI under the one control plane. An agent streams its work
  into the UI (AG-UI), renders its results as UI from one catalog (A2UI), negotiates
  with other agents (A2A), and transacts (UCP/ACP-commerce) — always with the
  approvals queue as the human-in-the-loop and the conformance gates holding.
- **The RSI loop, applied to experience.** The loop the platform runs on itself —
  observe, judge, remember, synthesize, render — is a loop across capabilities, and
  SupraExp is its last step and its checkpoint: observe via SupraLin (what happened),
  judge via SupraAud (was it good), remember via SupraKno (keep the verdict),
  synthesize via SupraSyn (build the better tool), render via SupraExp (show the human
  the result and the evidence). Experience improves because the loop's output is
  rendered where the human can see it, question it, and approve or refuse it.
- **The human's control plane for superintelligent agents.** As agents get stronger,
  the UX's job gets more important, not less: it is the one surface where a
  superintelligence's work is inspected, approved, and steered — never a surface where
  it acts unobserved. Every agent action that touches the world passes the approvals
  queue; every refusal is SupraPre's, by name; every verdict is SupraAud's, on the
  record in SupraLin. The control plane is the product.
- **Agent-composed product views (A2UI catalog).** Products stop being only
  human-authored compositions: an agent composes a product view from the one catalog
  for the task at hand — a research view for this morning's question, a trading view
  for this position — and the composition is still primitive-only, token-only, and
  gate-checked, because the catalog enforces it. The human approves the composition
  the way they approve an order.
- **The trajectory.** GUI → Chat → Voice → agentic: each channel added a way for the
  human to reach the platform; the agentic layer adds a way for the platform to reach
  the human — streaming its reasoning, rendering its evidence, asking for the decision
  only a human can make. SupraExp is the capability that keeps that exchange honest:
  one shell, one control plane, and a human in the loop at every step that matters.

## 10. PortThink — the agent platform under SupraExp

SupraExp's Chat and Voice channels ride on **PortThink** — the shared agent base class (`src/actors/thinkAdapter.ts:285`, `PortThink extends Think<any>`). Every fleet agent extends it. It is the capability spine of the Uniform Copilot Standard (epic #3488, owner doctrine 2026-11-06): *a user must be able to invoke any copilot through any channel; each copilot acts as an MCP client, is schedulable, maintains its own state, logs and surfaces its lifecycle, supports websockets, and carries the per-agent tools — all enabled through externalized configuration.* The manifest (`src/actors/capabilityManifest.ts`, #3489) records eighteen capabilities in three families, with truthful states — `enabled`, `disabled-by-config`, `unavailable`, `not-implemented` — and the one externalized override (`AGENT_CAPABILITIES_DISABLED`) can only ever disable, never fabricate a capability. Per-copilot channel switches (`src/services/copilotChannels.ts`, #3738) resolve per (registration, channel) pair from stored setting > env (`COPILOT_CHANNELS`) > code default, for the four registrations general / options / stock / biz.

### 10.1 Channels PortThink offers — current and future usage

| Channel | Current usage | Future usage |
|---|---|---|
| **chat** | The base channel: ON for every copilot registration (general, options, stock, biz). Terminates at OrchestratorAgent — the fleet's chat terminus, the only class with chat enabled; every other class reports not-implemented. | Stays the base channel. The doctrine's direction is every copilot reachable through every channel; chat already meets it for all four registrations. |
| **webhooks** | Exposed by PortThink by default (#3474): `fetch` intercepts `/webhooks/<source>`, verifies HMAC-SHA256, dispatches to `onWebhook`. No fleet class defines `onWebhook` yet, so deliveries are refused (405) until a class opts in; without `THINK_WEBHOOK_SECRET` the channel answers 503. Per-registration switch OFF for every copilot (webhooks terminate on the agent class, not the registration). | Classes opt in their `onWebhook` handlers as they need ingress. The signed-webhook → `onWebhook` → `setState` broadcast is already SupraExp's async-events leg (§6). |
| **email** | Exposed by default (#3490): the Worker's email handler routes `<agent-kebab>+<instance>@<domain>` through `routeAgentEmail`; PortThink parses it (PostalMime) and dispatches to `onEmail`; outbound rides the EMAIL `send_email` binding. No class defines `onEmail` behavior yet (the orchestrator carries a no-behavior stub — accepted, logged). Mail only ARRIVES once the owner-side Cloudflare Email Service routing exists (subaddressing + one rule per agent base local part) — the owner step. Per-registration switch OFF for every copilot. | Per-copilot email behavior — each copilot's own follow-on. Registration-scoped email surfaces when a copilot opts in. |
| **slack** | Not a per-agent channel fleet-wide. Ingress runs the shared handler on OrchestratorAgent (production, per-team instances — the #1262 trading/NLQ pipeline) and SlackAgent (SDK-routed). Per-registration switch OFF for every copilot. | S5 — the uniform any-copilot invocation surface: invoke any copilot through Slack. |
| **voice** | ON for stock only (the #3720 activation): OrchestratorAgent voice WebSocket ingress forwards each turn to the instance's `POST /trading/voice/turn` desk, which runs the #1262 NLQ pipeline with HITL order confirmation. No voice channel for general, options, or biz; the pinned SDK's `withVoice` mixin is adopted by no class. | S3 — voice as a per-agent channel (mixin adoption), extended to other registrations by configuration. |

### 10.2 Products PortThink offers

PortThink's products are the shared platform products the fleet stands on (#3700) and the fleet agent classes built on the base.

**Platform product — the Generic workflow capability (#3700).** The one workflow engine (the #2869/#2601 stage contract + stage runner, the #3533 job plane, chains, uniform stage control) as a Technology Platform product every domain platform consumes. Features, in `hubs/README.md` §3's own terms: **durable state** (checkpoints per run/stage/unit), **tasks** (jobs defined by configuration; define/configure/run/pause/resume/cancel/retry), **dependencies** (stage order, retry budgets, pacing asserted by plan), **approvals** (the job-plane wait seam; workflow approval waits on the Agents SDK `step.waitForEvent` substrate), **cancellation** (terminal, surfaced, downstream stages never run). Surfaces (doors): stage-ops (run/re-run/stop/resume/cancel/retire/schedule/re-schedule), job-plane (define/configure/run/pause/resume/cancel/retry), chains (plan/order/retry/pacing), run-records (record/list/latest).

**Fleet agent classes (12), each a PortThink product with its capability posture:**

| Class | What it is | Enabled beyond the fleet defaults |
|---|---|---|
| **OrchestratorAgent** | The fleet's chat terminus and production ingress point. | chat, slack (production ingress), voice (stock copilot), mcpClient (`meshMcpClient` #2496; S4 #3721), payments (price-catalogue gate). |
| **ResearchAgent** | Research. | Fleet defaults. |
| **TradingAgent** | Trading execution. | Fleet defaults. |
| **PaymentsAgent** | Payments. | payments (DID-attested drafts, x402/MPP premium legs, BudgetGuard, price-catalogue gate). |
| **ScreenerAgent** | Screening runs. | Fleet defaults. |
| **ScheduledAgent** | Scheduled and goal runs. | Fleet defaults. |
| **ReportAssetAgent** | Report assets. | Fleet defaults. |
| **BrowserAgent** | The fleet's browser surface. | browser (fetch/inspect/screenshot over the BROWSER binding). |
| **SlackAgent** | Slack ingress (SDK-routed). | slack (shared handler on SDK-routed ingress; production ingress is the Worker forwarder onto OrchestratorAgent). |
| **AiSearchAgent** | The AI Search front. | aiSearch (namespace "default", instance "screener-search"; recorded degraded — end-to-end seed+probe verification under #1169 still outstanding). |
| **TickerAgent** | Live quotes ticker. | Fleet defaults. |
| **SandboxAgent** | Code execution. | sandbox is `unavailable` (container backend not configured; commands return `executed:false` honestly, #121); full container execution runs in Workers Paid container runtime. |

Fleet defaults (every class, by construction): webhooks, email, scheduler, state, lifecycle, webSockets, workspace, webFetch, webSearch — `enabled` as the code posture (webhooks/email downgrade to `unavailable` when their prerequisite is unmet). The remaining capabilities are `not-implemented` fleet-wide unless a class overrides them above; `observability` is `not-implemented` everywhere (S15 #3499), and `sandbox` / `browser` / `aiSearch` / `payments` live in their dedicated classes, not per-agent (S8 #3492, S9 #3493, S13 #3497, S14 #3498).

## 11. The SupraExp platform itself

SupraExp as a platform is the sum of its parts, all named above:

- **The core** — one shell (PageTemplate/PageShell), one primitive set, one token system, one control plane (§1, §2). Every product, channel, and surface is built from it; a fix in the shared layer fixes every product at once.
- **The contract** — how the platform touches SupraHub and nothing else: sync REST, async WebSocket, webhook/queue events, MCP behind the API, A2A server-side, AG-UI/A2UI (§6).
- **The products** — seven compositions of the one core (§3), resolved per session by the platform-context resolver.
- **The channels** — four human channels (§4) riding on PortThink's five agent channels (§10.1), each copilot reachable through each channel by configuration (the #3488 doctrine).
- **The agent platform** — PortThink (§10): the base every fleet agent extends, the capability spine, and the platform products the fleet stands on.
- **The deployment** — the UX docker (#6946): all of UX and nothing else, its own worker, its own deploy, its own rollback.
- **The programme** — UX as a platform/product (#3695): SupraExp is its capability name, #6946 its deployment axis, #3082 its agentic axis, #6151/#6152 its context seam.
- **The architecture** — how a product is built (§12): the layers, the common/reusable components, the independence model, the build-out checklist.
- **The configuration** — where UX configuration lives (§13): files, D1, the SessionStore DO, browser-local state — and what of it is recreatable from files.

That is the platform: one core, one contract, seven products, four human channels over five agent channels, one deployment, one programme, one architecture, one configuration.

## 12. UX architecture — building a product

SupraExp is built to be built on: a product is a composition of the one core, and this
section states the layers, the reusable parts, and the rules a new product must meet so
products stay as independent as possible without duplicating the core.

### 12.1 Layers

- **Core (shared, one of everything):** the shell (PageTemplate/PageShell), the
  primitive set (§12.2), the token system, the control plane (approvals, conformance
  gates, token-only styling, primitives-only). No product owns any of these; no product
  duplicates them.
- **Composition (per product):** nav config, preset, platform-context resolution
  (platform → tenant → user → subscription/tier → role). A product IS its composition.
- **Surfaces (per product):** the product's tabs, sub-tabs, panels, and flows, built
  only from the core's primitives.
- **Contract (shared):** §6 — the six legs. A product touches SupraHub only through
  the contract.
- **Channels (shared):** §4 — GUI, Chat, Voice, Notifications. A product does not add
  a channel; it appears on the channels its composition enables.

### 12.2 Common / reusable components

Naming rule (#6951): every component is named in a product-neutral way — the name says
what the component does, not which product or broker it was first built for — unless it
is a broker-specific component that cannot be refactored into a common component. A
broker-specific name survives only with the reason it cannot be common recorded in the
same PR; two such components exist today (named in #6951).

The primitive set (`src/client/components/ui/`, 43 files) — the one set every surface
builds from: ActionBar, Badge, Button, Card, CardHeader, Checkbox, ContextStrip,
DetailCard, Disclosure, Drawer, EmptyState, Field, FileInput, Flex, Grid, KpiRibbon,
Menu, Modal, Notice, PageShell, PageTemplate, PillGroup, Popover, QueueFeed,
SegmentedControl, Select, Skeleton, SkipLink, SmallHeader, Spinner, Stack, SummaryCard,
Table, Tabs, TextInput, Toast, WorkCard, WorkspaceGrid (plus anchorPosition, index,
layout, primitives.css, segmentedNavigation).

The shared components (`src/client/components/`, 12): AskAgentWidget, AuditEventCard,
AutopilotControlCenter, CapabilityNavBar, LeftNavBar, MarketStatusPill, MarketTickerTape,
NavigationMenu, PartnerDealsModal, RunDetailsModal, StockSearchBar, UniversalChart.

Libraries the UX relies on (`package.json`): React + React DOM (the render layer); the
Agents SDK (`agents`, `useAgent`) + Think (`@cloudflare/think`) + `@cloudflare/ai-chat`
+ `@cloudflare/voice` (the agent runtime); the MCP SDK (`@modelcontextprotocol/sdk`);
Fluent UI (`@fluentui/react-components`) — REMOVED (#5843, 2026-11-20; 0 imports; the
dependency remains but is unused — see §14.8); `lightweight-charts`
(charting); `@x402/core`, `@x402/evm`, `mppx`, `viem` (payments); `drizzle-orm` (data
layer, server-side); `hono` + `zod` (API); `jose` (auth); `pdf-lib`, `@e965/xlsx`
(report export); `postal-mime` (email); `@opentelemetry/*` (observability); `vite` +
`vitest` + `wrangler` (build/test/deploy).

Open decision (#6951): Radix is the decided one-component approach (#3082) but has 0
usage — not in `package.json`, not imported anywhere in `src/client`. Fluent UI was
removed (#5843) and its dependency is dead. The custom primitive set is the only live
leg. #6951 resolves the Radix-vs-custom question with Ceos's call; the reorg must not
silently pick one.

### 12.3 Independence model — what a product owns, shares, and must not duplicate

| Aspect | A product owns (independent) | Shared (one of everything) | Must not duplicate |
|---|---|---|---|
| Composition (nav, preset, routes, gates) | Its own composition | The resolver + the config files (§13) | — |
| Surfaces (tabs, panels, flows) | Its own surfaces, built from primitives | The primitives, tokens, shell | Its own shell, its own primitives, its own styling |
| Data | Its own reads/commands through the contract | The contract legs (§6) | Its own protocol, its own API client shape, direct server imports |
| Channels | Which channels its composition enables | The channel implementations (§4) | Its own chat/voice/notification stack |
| Deployment | Its own deploy via the UX docker (#6946) | The docker image shape, the edge shell | Its own worker, its own auth, its own session |
| Control plane | — | Approvals queue, conformance gates, tokens | Its own approvals, its own gates, its own override |

### 12.4 Build-out checklist — adding a new product

1. Define the composition: nav config entry + preset (computed from the nav config) +
   platform-context (which tier/role sees it).
2. Build surfaces per the page-touch checklist (`consistent-ux-standards-and-patterns.md` §8 — SW-49's verification): primitives only, token-only styling, every tab/sub-tab on its own unique URL.
3. Wire the contract legs it needs (§6); no direct server imports, no shared mutable
   state.
4. Route every world-touching action through the approvals queue; refusals shown by
   name (SupraPre).
5. Pass the gates the page-touch checklist (§8) names: #4825 composed-page gate, template conformance, contrast pins (AA), trading-boundary if it adds/moves imports.
6. Deploy through the UX docker (#6946); a product change redeploys only the UX.
7. Record it: product table (§3), capability matrix (§7), configuration (§13) — the
   doc stays the build record.

## 13. UX configuration — where it lives today

UX configuration lives in three places: versioned config files (platform defaults), D1
(`agentdb`, per-tenant / per-user / admin overrides and records), and the SessionStore
Durable Object (`mas_settings`, per-login settings) — with the browser's `localStorage`
holding per-browser UI state on top. Wrangler vars hold no UX config anymore (one
active var: `CF_DEPLOY_VERSION`, the deploy stamp).

| Config surface | Lives in | What it enables | D1? | Recreatable from files? |
|---|---|---|---|---|
| Deployment defaults | `environment.config.json` (root, #6550) — `defaults.agent` (capability disable-list, config pins, NLQ mode, screener mode, copilot channel defaults, voice backend), `defaults.features`, `defaults.app`, `defaults.polling` (quotes fallback, WS reconnect, ticker cadence, auto-refresh floor), `defaults.etapi.voice`, `defaults.aiSearch`, `defaults.stockCopilot`, `defaults.ai/wallet/iaaa/commercial/social/service/mcp/workspace`, `environments` TEST/PROD | Copilot channel defaults, capability disable-list, NLQ mode, feature defaults, polling/ticker cadence, voice vocabulary, AI search, wallet, IAAA, social, MCP | No — file | Yes — it IS the file |
| Brand / capability map | `config/brand.json`, read via `src/config/brand.ts` | Company, platform, logo, pipeline, social handles, the capability map rendered by CapabilityMapView | No — file | Yes — the file (SupraExp itself is still missing here; follow-on #6948) |
| Navigation | `src/supra/supraexp/config/nav-config.json` — routes (47), sections (5), sub-menus, deep links, deep-link surfaces (31), hosted ids (12), platform admin sections, persona defaults (4 personas), preset keys (12), audience classification on every surface, synthetic nav items (8), persona compositions (consumer/tenant/platform/admin); structured by `src/client/navConfig.ts` | The entire left nav, routes, deep links, persona defaults, preset keys, audience classification, persona compositions | No — file | Yes — the file |
| Built-in nav presets | `src/client/navPresets.ts` — the 8 keys are COMPUTED from the nav config by section, not hand-listed; only `minimal` is a curated list | Preset meanings; client and server can never disagree | No — code+file | Yes — computed from `nav-config.json` on every load |
| Design tokens / density | `src/client/designTokens.ts` — color roles, surface roles, density modes (compact/comfortable); values flow `designTokens.ts` → `tokens:gen` → `tokens.css` | The whole color/density system | No — code (+ browser localStorage for the density choice) | Yes — the file (the per-browser density choice is local only) |
| Platform-context cache | `config/platform-context.json` — cache limits only | Cache limits for `resolvePlatformContext` | No — file | Yes — the file |
| Broker/channel defaults | `config/channel-brokers.json`; `config/vocabulary.json` `defaults` (default provider, broker, mode, asset, universe) + axes | Fallback broker/provider/mode/asset/universe | No — file | Yes — the files |
| Session / profile / public-data limits | `config/session-limits.json`, `config/sessionstore.json`, `config/profile-limits.json`, `config/public-data.json` | Session lifetime, sign-in, profile validation, market-data display | No — file | Yes — the files |
| Commercial / list limits | `config/commercial-defaults.json`, `config/order-capabilities.json`, `config/options-reports.json` | List pagination, order-ticket offerings, options-report scope | No — file | Yes — the files |
| Screener catalog | `config/catalog/` (indicators, patterns, signals, strategies JSON, 42 files) | Research/screening catalog surfaced in the UX | No — file | Yes — the files |
| Built-in scheduled goals | `config/builtin-scheduled-goals.json` (9 goals) | The #6097 seed source for built-in goals | No — file | Yes — the file |
| Job catalogue | `config/job-catalogue.json` | Job definitions surfaced in the UX job UI | No — file | Yes — the file |
| IDP profile / social / digest | `config/idp-profile.json`, `config/social-rewards.json`, `config/lifecycle-defaults.json` | IDP attribute persistence, social rewards (unconfigured), digest caps | No — file | Yes — the files |
| Feature flags (28) | `src/features/featureFlagPorts.ts` — resolution: Flagship (`env.FLAGS` binding, #4613) > env adapter > file value (`environment.config.json` `defaults.features`) > parent inheritance > per-flag defaults; fail-closed in production | Which products/surfaces are on (options product line, autopilot, voice trading, schedules, payments, NLQ, etc.) | No — Flagship/env/file/code | Yes — the resolution chain is file/code; Flagship is the system of record |
| Copilot channel switches | `src/services/copilotChannels.ts` (#3738) + `src/actors/capabilityManifest.ts` (#3489) | Per-registration channel on/off: chat ON all 4, voice ON stock only, webhooks/email/slack OFF all | Stored layer: No (DO, see below); env+default: files/code | Stored overrides fall back to code defaults if the DO/env is wiped |
| Platform context | `src/security/platformContext.ts` — inputs: CommercialStore + SubscriptionStore (D1 adapters), env, cache limits | The one resolved context (platform → tenant → user → subscription/tier → role) driving nav, presets, routes, feature gates, copilot | Reads D1 (see below) | The resolver is code; its facts come from D1 + files |
| User-created nav presets | D1 `agent_nav_presets` (migration 0085, `d1NavPresetAdapter.ts`) | Named per-user presets | Yes | NO — D1-only (only the 8 built-ins are recreatable) |
| Active preset + current map | D1 `agent_nav_preset_state` (0085) | The user's current nav selection | Yes | NO — D1-only (falls back to persona default / alltabs, but the selection is lost) |
| Tenant nav allowances | D1 `agent_nav_tenant_allowances` (0087) | Which nav ids a tenant gets at all | Yes | NO — D1-only (absent row = tenant gets everything, so a wipe fails OPEN to full nav) |
| User nav allowlists | D1 `agent_nav_user_allowlists` (0087) | Which nav ids a user may see; whether saved presets exist | Yes | NO — D1-only |
| Persona-default overrides | D1 `agent_nav_persona_defaults` (0087) | Admin override of a persona's starting preset | Yes | PARTIAL — the default is in `nav-config.json`; the override is D1-only |
| Tenant settings | D1 `agent_tenant_settings` | Per-tenant broker/provider, auto-refresh, SLO thresholds, turn timeout | Yes | PARTIAL — defaults are file/code; tenant OVERRIDES are D1-only |
| Tenant channel flags | D1 `agent_tenant_channels` | Per-tenant delivery-channel enablement | Yes | PARTIAL — absent row = all enabled; overrides D1-only |
| Notification preferences | D1 `agent_notification_preferences` | Per-user digest/welcome delivery | Yes | NO — D1-only (re-settable via the notification settings UI, not by any file) |
| Data-provider registry | D1 `agent_data_providers` + `agent_data_provider_routes` | Which providers serve which capability (registry shown in Data Hub) | Yes | NO — D1-only (operator-registered records; a wipe needs re-registration) |
| Quote source | D1 `quote_source_setting` (single row) | Quote source selection | Yes | NO — D1-only (writer not verified) |
| Subscriptions / plans / products | D1 `agent_subscriptions`, `agent_subscription_plans`, `agent_products`, bundles, entitlements | Effective tier → nav gating + feature access (#6151/#6152) | Yes | NO — D1-only (purchase/grant records, inherently not file-recreatable) |
| Free-access grants / quotas | D1 `agent_free_access_grants`, `agent_approved_free_quotas`, `agent_free_run_allowances`, `agent_free_run_counts` | Unlimited-free grants, approved quotas, run allowances (drive #6152) | Yes | NO — D1-only |
| Onboarding / profiles | D1 `agent_onboarding_state`, `agent_user_profiles` | Onboarding step, display name/phone/contact email | Yes | No — user data, not config |
| Bindings / registry | Still in the SessionStore DO on main (`account_bindings`); the D1 move is PR #6878, unmerged | Broker bindings + broker registry (Settings-only, #6248) | Not yet (DO today; D1 after #6874 merges) | After the move: per-user data, re-bind once in Settings — not file-recreatable by design |
| Per-login settings (DO, NOT D1) | `mas_settings` — key→value table in the owning host DO instance's own SQLite (`createSettingsPorts.ts`); known UX keys: per-login channel switches, pipeline-policy keys, IDP profile keys | Per-login channel choices, pipeline policy, IDP profile | No — DO | Stored overrides are DO-only; the defaults they override are file/code |
| Browser-local UI state | `localStorage` (visible-tabs map, nav preset, density, collapsed/layout, auto-refresh, autopilot state) | Per-browser nav/density/layout/auto-refresh/autopilot state | No — browser | No — per-browser only; lost on cache clear; defaults come from code |

**D1-only config with no file source (flagged — Ceos's rule):** user-created nav presets
+ active preset state; tenant nav allowances + user allowlists; persona-default
overrides; tenant setting overrides (broker/provider choices, auto-refresh, SLO
thresholds, turn-step timeout); tenant channel-flag overrides; per-user notification
preferences; data-provider registry + routes; subscription plans/products +
subscriptions/grants/quotas; `quote_source_setting`. DO-only (same class):
`mas_settings` stored overrides. Browser-local: all `localStorage` state.

**Verdict — the rule holds for defaults, not for overrides.** Every D1-held UX surface
has a file/code default it falls back to when its row is absent (built-in presets from
`nav-config.json`; default broker/provider; auto-refresh OFF; all channels enabled;
persona defaults from `nav-config.json`; feature-flag file defaults; copilot channel
code defaults). A wiped D1 returns the platform to its shipped defaults automatically.
What is NOT file-recreatable is the override layer — admin choices (tenant allowances,
broker selections, persona overrides, provider registry, plan catalogue) and user choices
(named presets, notification prefs, channel switches). Those are user/admin data, not
config, and today they are recoverable only by re-doing the admin/user action — there is
no export/snapshot of D1 overrides into files. If overrides must be file-recreatable
too, that needs a new mechanism (e.g. an admin-config export), not a documentation fix.

### Composed experience model (#7838)

SupraExp is built as composition, not page-by-page custom UX. A page is a
composition of sections: **schema-generated by default** (forms, tables,
filters generated from the API-layer Zod schema the door exposes — RJSF
with its Fluent theme behind the SupraExp seam; generation source is the
API/MCP contract, never the Drizzle/data layer), **custom by exception**
where presentation earns it (KPI cards, charts, header composition), both
consuming the same v2 doors via `platformApiClient`. **Fluent** renders
through the one seam — the only `@fluentui` importer, pass-through
re-exports with our names/props, no custom restyling or reimplemented
components; pages import `@supra/exp` only, so the design system stays
swappable at the seam. **Libraries over custom code**: Fluent, RJSF,
Zod, OpenAPI-generated client; custom code only for composition
configuration and composed presentation. **Canonical lists**: universes,
indexes, brokers, and defaults come from SupraReg catalogue
lists/pickers everywhere; generated forms bind enum/picker fields to the
catalogue, defaults from catalogue precedence — no hardcoded option
lists. **Singularity**: one home for everything — one surface registry,
one composition per persona, one seam, one list; duplicates touched are
consolidated onto the one place or deprecated shrink-only with pins and
archived per process, no parallel mechanisms left standing.

### Persona — role-driven profile, derived composition (#7838)

Persona is a profile driven by roles (owner, discussed at length;
corrected 2026-12-23) — not a setting, toggle, or stored choice.
Each role maps to one profile; the profile determines visible
menus/tabs/sub-menus/Ctrl+K entries:

| Role | Profile | Sees |
|---|---|---|
| consumer (paid / non-paid) | consumer | research and trading only |
| tenant-admin | tenant | everything except platform-specific surfaces |
| platform-admin (admin) | admin | everything |

Role profile resolves server-side (`GET /api/platform/nav-availability`:
platform-admin / tenant-admin / paid / non-paid, `platformContextStore`);
`src/client/persona.ts` maps it to the profile. No persona selector: persona derives from sign-in role, nothing stored, logout/Ctrl+K/user/menus remain.

Every surface declares its minimum `audience` once in the registry
(`nav-config.json`: routes, sub-menus, synthetic items, deep-link
surfaces). Composition is DERIVED by rule (suprahub-SW-23): a profile
sees every surface whose audience rank is at or below it
(consumer < tenant < platform < admin). No hand-maintained
composition lists, no manual pin management, no surface-enumerating
pin tests; tests assert the derived invariant. Shell navigation
renders from the signed-in role profile's derived composition; doors
enforce the same audience minimum server-side.
Canonical option lists (universes, indexes, brokers, defaults) come from
the SupraReg catalogue pickers everywhere; no hardcoded option lists in
experience code. Plan: `docs/plans/supraexp-plan.md`
(3 coarse slices: foundation, Stock Screener first consumer page,
enforcement + conversion).

### Schema-generated sections — first consumer (#7838 Slice 2)

Original EquityHub (`?tab=stock-hub`, untouched) and Stock Screener
v2 (`?tab=stock-screener-v2` — own sub-menu entry + sub-tab, Fluent
page only, canonical SupraReg pickers; owner correction 2026-12-19)
are separate entries. The EquityHub surface is composed of
the composed tabs/sections in equityHubComposition.ts; the
generated + custom section building blocks remain: Generated:
the run form (RJSF + official Fluent theme, behind the seam — the sole
`@rjsf` importer) and the opportunities / all-symbols tables (Fluent
DataGrid), both derived at runtime from the published operation schema
(`GET /api/v2/openapi.json`, generated from the API-layer Zod door
definition; CTO doors merged PR #7836). Generated code names no
business field — a schema change regenerates the section. The universe
enum binds to SupraReg catalogue pickers mapped to door values.
Custom by necessity: KPI cards and run digest header (composed
presentation beyond one schema) and report column order/labels.
Known gap, named: door row schemas are still untyped
(`z.looseObject({})`), so table columns derive from returned row keys
in current report order; no column is invented for unsent data, null
renders not-reported. Typed row schema from the SupraRes lane makes
schema titles/order govern directly. All 114 inventoried sections
(82 generated / 32 custom) are preserved — sections not composed here
remain on their existing surfaces. One hub (SupraHub) per owner ruling
2026-12-17: EquityHub is surface structure inside it, not a separate
hub runtime; no projections/read-models — doors only.

Deep-link surface (registered in `nav-config.json`
`deepLinkSurfaces`): Stock Screener v2 sections are addressable as
`?tab=stock-screener-v2&view=screener&section=<section>` with
section values stocks, new-screen, research, patterns,
opportunity-hunt, and presets; `view=runs` addresses Recent runs.
Section and view state sync through the shared URL-synced-tabs
hook, so copied URLs reopen the exact tab and back/forward
navigation restores it. Presets load through the generated
presets operation and surface a coded error on failure; Patterns
rows come from the canonical SupraReg pattern picker; Opportunity
Hunt rows come from the current run's full evaluated result.
Operation-null sections render an honest not-published state,
never a run form that cannot submit. The surface's coded failure
text and schema-request timeout live in the screener definition
(`config/stock-screener-delivery.json`), not in component code.

### 13.1 All configuration files

- **Root (6 files):** `environment.config.json` (the consolidated defaults, #6550),
  `wrangler.jsonc` (deploy: one active var, `CF_DEPLOY_VERSION`; ~50 vars moved to
  `environment.config.json` in #6550), `package.json` (dependencies + scripts),
  `package-lock.json`, `tsconfig.json`, `vite.config.ts`. No `.env` files — no secrets
  live in files.
- **`config/` (56 files):** 21 top-level JSON files — auto-merge, brand,
  builtin-scheduled-goals, channel-brokers, commercial-defaults,
  deployment-rollout, idp-profile, job-catalogue, lifecycle-defaults,
  options-reports, order-capabilities, otel, platform-context, profile-limits,
  public-data, quality-gates, session-limits, sessionstore, shard-pacing,
  social-rewards, vocabulary — plus `config/catalog/` (35 files:
  indicators 9, patterns 3, signals 12, strategies 11).
- **`src/config/`:** the per-domain mode defaults (one `*Modes.ts` file per domain —
  screener, schedule, payments, NLQ, market-data, research, jobs, runs, and more),
  the config readers/ports (`brand.ts`, `channelBrokers.ts`, `commercialDefaults.ts`,
  `environment.ts`, `vocabulary.ts`, `sessionStoreConfig.ts`, `tenantDefaults.ts`,
  `platformContext.ts`, `featureFlags.ts`, `demoMode.ts`, `jobCatalogue.ts`,
  `orderCapabilities.ts`, `lifecycleDefaults.ts`, `profileLimits.ts`, `publicData.ts`,
  `sessionLimits.ts`, `shardPacing.ts`, `sloThresholds.ts`, `turnStepTimeout.ts`,
  `quoteModes.ts`, `tradingAgentConfig.ts`), `curatedStockUniverse.json` +
  `defaultUniverse.ts`. (Per-domain mode files are listed by class, not by name: the
  file names carry provider brands, and the neutrality census (#3525) treats a brand
  name in a doc as a row to baseline — the class is the inventory, the names live in
  the directory.)
- **`src/client/`:** `nav-config.json` (the nav definition), `navPresets.ts` (built-in
  presets, computed), `designTokens.ts` (the token system).
- **Not config files:** the D1 tables, `mas_settings` (DO), and `localStorage` are the
  runtime stores (§13 table) — they hold overrides and records, not the shipped
  defaults.

### 13.2 How defaults are externalized

The rule (repo AGENTS.md): no hard coding — every default, constant, and setting must
be externalized and configurable through a config file. The mechanism:

1. **Defaults live in files.** Every default is written in a versioned JSON/TS config
   file (§13.1) — never as a literal in component or server code.
2. **One resolver reads them.** `src/config/environment.ts` — `resolveUniversalContext`
   builds the `UniversalEnvContext`, which records the resolution source per setting,
   and `fileBackedEnvValue` (line 311) is the single string view over the file-backed
   values.
3. **Resolution order (highest wins):** explicit env var > file value
   (`environment.config.json` / `config/*.json` / `src/config/*`) > code default (the
   last resort, in the `*Modes.ts` / reader modules). A wiped D1/DO falls back to the
   file values, and a missing file value falls back to the code default.
4. **The #6550 consolidation.** ~50 vars that used to live in `wrangler.jsonc` moved
   into `environment.config.json` (`defaults.*`); `wrangler.jsonc` keeps one active var
   (`CF_DEPLOY_VERSION`). Env vars still override file values where they exist, but
   the file is the home.
5. **Per-domain modes.** Each domain's modes live in its own `*Modes.ts` file under
   `src/config/` (one file per domain, no cross-domain literals), read through the
   same resolver — so a domain's defaults change by editing its file, never its code.

## 14. Standards, frameworks, libraries, patterns, best practices, guidelines, inspiration, and version currency

This section is the inventory Ceos asked for: what SupraExp follows, what it
implements, what it uses, what it draws from, and whether its dependencies are
current. Every item was verified in the repo on 2026-11-30; where a claim could not
be verified in code, it is flagged as such (§14.8) rather than asserted.

### 14.1 Standards

| Standard | Requires | Enforced by |
|---|---|---|
| WCAG 2.2 Level AA | Accessibility target for complete user journeys: semantic structure/labels, keyboard operation, visible focus, contrast (4.5:1 text), reflow/resizing, accessible errors/status, dragging alternatives, accessible auth, target sizes (24×24 AA minimum; 44×44 is AAA, not AA) | `docs/architecture/UX/ux-architecture.md` §3, §13; `scripts/qa/token-contrast.mjs` (4.5:1); `tests/ux_token_contrast_drift.test.ts` (25 text-on-surface + 8 indicator pairs) |
| WAI-ARIA Authoring Practices | Reference for custom widget behavior, roles, keyboard interaction | `ux-architecture.md` §3; behavior layer is Radix per the survey (not yet adopted); axe in CI is a #3136 scope item, not verified live |
| Microsoft Human–AI Interaction (HAX) | Capability disclosure, uncertainty, correction, control, feedback, change communication — explicitly not a certification | `ux-architecture.md` §3 |
| OWASP agentic / LLM security guidance | Permission boundaries, untrusted content handling, tool-action transparency, misuse-resistant interaction | `ux-architecture.md` §3 |
| ADR-0004 UX token architecture — no exemptions | Token compliance mandatory across the ENTIRE platform, NO exemptions, including tests and `ui_primitives_1337.json` | `docs/architecture/adr/UX/0004-ux-token-architecture-no-exemptions.md` |
| ADD.md — Standards conformance | 15-factor methodology; AOP (exception handling, coded messages, logging, externalized configuration, security, transaction management); Semantic Layer Standards; Contract-First & Composability; OpenTelemetry & cloud-native observability | `docs/architecture/enterprise/ADD-guidelines.md` |
| Neutrality census #3525 | Shrink-only provider-brand census: a new file×term row must be neutralized or baselined with a census disposition + reason in the same PR; counts may only shrink | `tests/neutrality_census_3525.test.ts` |
| Composed-page gate #4825 | Rendered tabs == registry tabs (count + labels, in registry order); exactly one h1; exactly one template shell; filled slots in canonical order; exactly one visible sub-tab panel; the #6501 tab-strip invariant (DOM presence is not visibility) | `tests/template_composed_gate_4825.test.tsx`; `ux-architecture.md` §20 |
| Template conformance #3136 | Template gate / layout freeze; scaffold conformance | `tests/template_conformance_3136.test.ts` |
| Trading boundary #290 | Trading code imports only from the sanctioned `src/trading` index | `tests/trading-boundary.test.ts` |
| Inline-style ratchets | Per-file baseline + global ceiling (550) on bespoke inline styles; a slice adding inline styles bumps BOTH | `tests/ux_inline_baselines_3047.json` + `tests/ux_bespoke_ceiling_2177.test.ts` |
| GitOps delivery standards | Issue-first; PR workflow always; rebase-and-merge; TDD + pin tests; §15 completion report; §17 post-merge verification; §22 enforcement (policy lives in GitHub, not agent instructions); §24 anti-work-loss | `docs/agents/gitops.md` |
| Uniform Copilot Standard #3488 | Any copilot through any channel; each copilot acts as an MCP client, is schedulable, maintains its own state, logs/surfaces its lifecycle, supports websockets, carries per-agent tools — all through externalized configuration | `src/actors/capabilityManifest.ts` (#3489) |

### 14.2 Best practices

| Practice | Requires | Enforcement |
|---|---|---|
| Zero bespoke CSS; "don't delete, deprecate" | No new bespoke CSS; deprecated files frozen; deletion needs zero consumers + owner decision + gate amendment, never part of a program slice | `docs/architecture/planning/transition/deprecations.md`; frozen `styles.deprecated.css`; the ceiling test |
| Primitives-only components | Build only from `src/client/components/ui/` | `ux-architecture.md` §6/§20; `tests/ux_primitives_exceptions_1772.test.ts` |
| Token-only styling | `designTokens.ts` → `tokens:gen` → `tokens.css`, drift-checked | `scripts/generate/gen-design-tokens.mjs` (`--check` exits 1 if stale) |
| Button variants primary/secondary/danger only | Exactly three variants | `src/client/components/ui/Button.tsx` |
| Global Toast (transient) + inline Notice (persistent); no native alert()/confirm() | Transient feedback via Toast (bottom-right, app root); persistent state via inline Notice; use the ConfirmModal primitive | `Toast.tsx`; zero native `alert()`/`confirm()` calls in `src/client` (comments only) |
| Unique URL per menu/sub-menu/tab/sub-tab; no query-param carry-over | Every navigation target addressable; navigating never carries another tab's params | `src/client/router.ts`; `tests/distinct_urls_4576.test.tsx`, `tests/canonical_urls_4626.test.ts` (#3238) |
| Table sorting via `tableSort.ts` + SortHeader; scrolling via `.ui-scroll-frame` only | Table primitive has NO built-in sorting/scrolling | `src/client/tableSort.ts`; `tests/template_rule_of_three_4913.test.ts` |
| §3.6 exceptions register VOID | No exceptions, ever | `docs/architecture/UX/consolidated-design-system.md` |
| One context | Platform → tenant → user → subscription/tier → role, resolved once server-side per session | `src/security/platformContext.ts` (#6220) |
| One of everything | One shell, one primitive set, one token system, one control plane | §1/§2; `ux-architecture.md` §6 |
| No hard coding | Every default/constant/setting externalized and configurable through a config file | Repo AGENTS.md; `environment.config.json` (#6550) |
| Publish-early + Tier 1 + rebase-and-merge | PRs open ready; Tier 1 = `scripts/ci/verify-tier1.sh`; merge via queue, rebase method, the moment checks are green | `docs/agents/gitops.md`; repo AGENTS.md |
| TDD + pin tests | Behaviour changes update pin tests in the same PR | `docs/agents/gitops.md` §7 |
| Branch-as-lock | Branch first, then claim comment; specific issue number in the branch name | `docs/agents/gitops.md` §24; repo AGENTS.md |

### 14.3 Frameworks and libraries

| Framework / library | Version + status | Used for |
|---|---|---|
| React + React DOM | `^19.0.0` pinned; lockfile 19.3.0; latest 19.3.1 — current in range | The entire client UI |
| Agents SDK (`agents`) | `0.32.0` exact; latest 0.34.1 — behind, minor | `useAgent` / `useAgentChat` |
| Think (`@cloudflare/think`) | `0.23.0` exact; latest 0.24.0 — behind, minor | Agent base class (`PortThink extends Think`) |
| `@cloudflare/ai-chat` | `0.12.0` exact; latest 0.12.3 — behind, patch | Chat |
| `@cloudflare/voice` | `^0.5.0`; latest 0.5.0 — current | Voice trading |
| MCP SDK (`@modelcontextprotocol/sdk`) | `1.32.2` exact; latest 1.32.2 — current | Agent→tool, server-side; never spoken by the UX |
| Vercel AI SDK (`ai` 7.0.123, `@ai-sdk/react` 4.0.126) | Latest 7.0.186 / 4.0.191 — behind, patch | AI SDK React bindings |
| Fluent UI (`@fluentui/react-components` `^9.75.3`, `@fluentui/react-icons` `2.0.345`) | **ADOPTED 2026-12-15 (#7788, owner ruling: GUI is not our differentiator; longevity governs)** — wrapped once behind the SupraExp seam (`src/supra/supraexp/fluent.tsx`, the only @fluentui importer, pin-enforced); this overturns the #2150 no-external-system stance for seam-built surfaces | Stock Screener v2 pilot page; capabilities consume SupraExp components, library swappable underneath |
| Radix Primitives | **DECIDED, NOT ADOPTED** — 0 usage, not in `package.json` | Intended behavior layer under the primitives (survey verdict; incremental, new/changed interactive primitives only; program #3132–#3133) |
| Carbon Design System | **REFERENCE ONLY** — no components in use | Governance + documentation patterns only |
| shadcn/ui | NO as a whole; patterns only | Semantic CSS-variable tokens, cva-style variants, `cn()` merging, data-slot hooks |
| Base UI | FALLBACK only | Not adopted |
| Vite | `^6.0.0`; lockfile 6.4.3; latest 8.4.0 — **behind, 2 majors** | Build tool |
| Vitest | `^5.0.3`; lockfile 5.0.3; latest 5.1.2 — behind, minor | Test runner |
| Wrangler | `4.156.0` exact; lockfile 4.156.0; latest 4.169.1 — behind, minor | Workers deploy |
| TypeScript | `^5.7.0`; lockfile 5.9.3; latest 7.0.2 — **behind, 2 majors** (TS 7 is the native rewrite) | Types |
| ESLint | `^9.39.5`; lockfile 9.39.5; latest 10.16.0 — **behind, 1 major** | Lint |
| `lightweight-charts` | `5.3.0` exact; latest 5.3.0 — current | Charts (`UniversalChart`) |
| Drizzle ORM | `^0.45.4`; latest 0.45.4 — current | D1 data layer |
| Hono | `4.13.19` exact; latest 4.13.23 — behind, patch | Worker HTTP framework |
| Zod | `^4.1.8`; latest 4.6.7 — behind, minor (range allows) | Schema validation |
| x402 (`@x402/core`, `@x402/evm`) | `^2.28.0`; latest 2.32.0 — behind, minor | Payments |
| viem | `^2.57.2`; latest 2.58.8 — behind, minor | EVM |
| jose | `6.2.17` exact; latest 6.2.19 — behind, patch | JWT |
| pdf-lib / `@e965/xlsx` / postal-mime | `^1.17.1` / `^0.20.3` / `^2.7.5` | Doc / spreadsheet / email utilities |
| OpenTelemetry SDKs | `^1.10.0` / `^3.1.1` | Observability (ADD.md OTEL standard) |
| Storybook | **PLANNED, NOT ADOPTED** — not in `package.json` | Workshop/docs/proof layer, visual regression + axe in CI (#3136 scope) |
| Tailwind / any CSS framework | **NOT USED** | Styling is custom `tokens.css` + `primitives.css` (DTCG pipeline) |
| AG-UI / A2UI / A2A / UCP / ACP-commerce | **SURVEYED, NOT IMPLEMENTED** — zero in `src/` and `package.json` | #3082 Phase 0 survey (open); A2A exists server-side only (`src/a2a/`) with no UI surface |

### 14.4 Patterns

| Pattern | Where it lives | Example |
|---|---|---|
| Composition (products as config over one core) | `nav-config.json` + `navPresets.ts` + platform-context resolver | `trading` / `research` / `payment` presets are compositions, not codebases |
| Shell (PageTemplate renders PageShell) | `components/ui/PageTemplate.tsx`, `PageShell.tsx` | Every template-state route mounts under one `.ui-page-shell` (#4825 gate) |
| Approvals-queue human-in-the-loop | `ApprovalsPanel.tsx`; #3082 guardrail | Orders and payments both pass the queue; no agent bypass |
| Toast / Notice feedback | `components/ui/Toast.tsx`, `Notice.tsx` | Toast bottom-right transient; Notice persistent state |
| Preset (computed from nav config) | `navPresets.ts` | Only `minimal` is a curated list (5 ids); the rest computed per section |
| Platform-context resolver | `src/security/platformContext.ts` | One resolved context drives nav, presets, routes, gates, copilot |
| Deep-link / URL addressability | `src/client/router.ts` | Every tab/sub-tab has its own URL |
| Ticker tape | `components/MarketTickerTape.tsx` | Live-data stream inside the GUI, not a channel |
| Chat (AG-UI event stream over WebSocket — target; bespoke WebSocket today) | `chat/AgentChatTabContent.tsx` (`useAgentChat`); #3082 Phase 1 bridges the bespoke WS to AG-UI | Text, tool calls, state deltas, human-input interrupts |
| Voice | `chat/ChatComposerVoiceControl.tsx` | Voice trading with HITL order confirmation (stock only) |
| Hub (one hub page per domain) | `DataHubHome.tsx`, `ScreenersHub.tsx`, `EquityHub.tsx`, `OptionsHub.tsx`, `SecurityHubHome.tsx`, `MarketingHubHome.tsx` | Research Hub, Data Hub, Security Hub |
| First-run gate | `FirstRunGate.tsx` | Onboarding gate before the app |
| Modal / Drawer / Disclosure / QueueFeed / KPI ribbon / Skeleton / EmptyState / ErrorBoundary | `components/ui/` + `ErrorBoundary.tsx` | The primitive patterns |
| Run/job control (W9 UX control parity) | `AsyncJobsPanel.tsx`; `supralab.md` | Run, pause, resume, cancel, retry, replay, rerun, restart, stop, settle from the UX |
| Risk-refusal-by-name (SupraPre) | Contract in §7 / `supralab.md` | **UNVERIFIED in code — no UI component rendering a named risk refusal was found in `src/client`** (see §14.8) |
| Retain (visited panels mounted-hidden) | #4825 gate (#1379) | Exactly-one-visible-tabpanel invariant (visibility, not DOM absence) |
| Single-h1 | #4825 gate; #3051 | Exactly one h1 per composed page |
| Density modes | `designTokens.ts` | Comfortable default, compact option |
| Truncation (two mechanisms, by scope) | `tests/template_rule_of_three_4913.test.ts` | `ui-single-line` (block ellipsis) vs `ui-cell-nowrap` (table-cell no-wrap) |
| Scroll frame | `.ui-scroll-frame` only | Tables taller than `min(68vh, 46rem)` scroll internally |

### 14.5 Guidelines

- **Rule of three (a guideline, not a rule).** Non-conforming items are identified as exceptions with justification; survivors are pinned (`tests/template_rule_of_three_4913.test.ts` — survivors: CardHeader + SmallHeader for headings; two truncation mechanisms; `ui-scroll-frame`; 3 margin survivors).
- **Prefer extending an existing suitable system over introducing another component framework; do not install multiple overlapping UI libraries without a documented reason** (`ux-architecture.md` §6).
- **DOM presence is not visibility.** Gates assert the rendered, visible state, not only DOM presence (#6501 tab-strip lesson; #4825 gate).
- **One of everything + reuse first** (the platform improvement doctrine, Ceos 2026-11-23): rank by business value, technical effort, risk reduction, user impact; no one-off changes; one RCA per set of related changes.
- **No partial fixes.** Name the root cause, fix it in the shared layer, extend the gate (Ceos 2026-11-25).

### 14.6 Inspiration sources

| Source | What SupraExp took from it | Recorded at |
|---|---|---|
| WCAG 2.2 AA / WAI-ARIA APG | Accessibility target + widget behavior/roles/keyboard reference | `ux-architecture.md` §3, §13 |
| Microsoft Human–AI Interaction (HAX) | Capability disclosure, uncertainty, correction, control, feedback, change communication | `ux-architecture.md` §3 |
| OWASP agentic / LLM guidance | Permission boundaries, untrusted content, tool-action transparency, misuse-resistant interaction | `ux-architecture.md` §3 |
| Carbon / Polaris / Spectrum (reference systems) | **Governance + documentation patterns only — not components** ("steal their governance + documentation patterns, not their components") | `docs/architecture/UX/ux-framework-survey.md:62` |
| Radix Primitives | Behavior layer UNDER the primitives (focus traps, keyboard nav, ARIA, portals) — adopted incrementally for new/changed interactive primitives; existing primitives NOT rewritten in a big bang | `ux-framework-survey.md`; program #3132–#3133 |
| shadcn/ui | Patterns only: semantic CSS-variable tokens, cva-style variants, `cn()` merging, data-slot hooks — NOT the kit (requires Tailwind v4, i.e. a 14k-line CSS + 26-primitive rewrite) | `ux-framework-survey.md:58` |
| Base UI | Fallback only (Radix is the pick; Base UI stays noted, not adopted) | `ux-framework-survey.md:60` |
| Storybook | Workshop / docs / proof layer (visual regression + axe in CI) | `ux-framework-survey.md` §4; #3136 scope |
| Figma variables / Tokens Studio | LATER — only if a design tool enters the loop; no designer tooling today | `ux-framework-survey.md` |
| DTCG token pipeline | Tokens as data: `tokens.json` → `tokens.css` | `ux-framework-survey.md` §6 (#3135); implemented as `designTokens.ts` → `tokens:gen` → `tokens.css` |
| AG-UI (CopilotKit) | Agent-to-UI runtime: typed event stream over SSE/WebSocket (text, tool calls, state deltas, human-input interrupts); the transport layer | #3082 issue, Phase 0 survey |
| A2UI (Google, v0.9.1) | Declarative JSON payload; client renders with its own trusted catalog; no executable code, unknown components ignored; rides AG-UI, A2A, MCP, SSE, REST | #3082 issue, Phase 0 survey |
| A2A (Google, now Linux Foundation Agentic AI Foundation, v1.0) | Agent-to-agent discovery (agent cards) + messaging; A2UI travels over it as `application/a2ui+json` DataPart | #3082 issue; server-side code in `src/a2a/` |
| UCP (Google / Shopify) | Discovery via `/.well-known/ucp`, catalog, cart, checkout, orders; REST/JSON-RPC with AP2, A2A, MCP support; merchant stays merchant of record | #3082 issue, Phase 0 survey |
| ACP commerce (Stripe / OpenAI / Meta) | Product feed, cart, delegated-payment checkout | #3082 issue, Phase 0 survey |
| ACP BeeAI (IBM) | **Nothing — MERGED INTO A2A (Aug 2025), repository archived, NOT a separate implementation target** | #3082 issue, Phase 0 survey |
| MCP / AP2 / x402 / ANP | Tool layer (MCP already present, not as a UI surface); agent payments (AP2, x402) | #3082 issue, Phase 0 survey |
| SupraLab capability model | The 29-capability map, layers, directed edges, supports-today | `docs/supra/supralab.md` |
| Think / Agents SDK | Agent base class + `useAgent` session patterns | `@cloudflare/think`, `agents` SDK; `src/actors/thinkAdapter.ts:285` |

`ux-architecture.md` cites no design system as inspiration — the design-system inspiration is recorded in the survey doc and #3082, not in the architecture spec.

### 14.7 Version currency — are the libraries and tools the latest?

Pinned version in `package.json` vs latest (`npm view`, 2026-11-30). `^` ranges float to
the latest in-range on a fresh install — the lockfile is what is actually installed;
exact pins are truly behind.

| Package | Pinned | Latest | Verdict |
|---|---|---|---|
| react / react-dom | `^19.0.0` | 19.3.1 | Current in range (lockfile 19.3.0 — 1 patch behind latest) |
| Agents SDK (`agents`) | `0.32.0` exact | 0.34.1 | Behind — minor |
| Think (`@cloudflare/think`) | `0.23.0` exact | 0.24.0 | Behind — minor |
| `@cloudflare/ai-chat` | `0.12.0` exact | 0.12.3 | Behind — patch |
| `@cloudflare/voice` | `^0.5.0` | 0.5.0 | Current |
| MCP SDK | `1.32.2` exact | 1.32.2 | Current |
| Vercel AI SDK (`ai` / `@ai-sdk/react`) | `7.0.123` / `4.0.126` exact | 7.0.186 / 4.0.191 | Behind — patch |
| Fluent UI | `^9.75.1` | 9.75.3 | Current in range — but a dead dependency (0 imports, §14.8) |
| `lightweight-charts` | `5.3.0` exact | 5.3.0 | Current |
| Drizzle ORM | `^0.45.4` | 0.45.4 | Current |
| Hono | `4.13.19` exact | 4.13.23 | Behind — patch |
| Zod | `^4.1.8` | 4.6.7 | Behind — minor (range allows) |
| x402 (`@x402/core`, `@x402/evm`) | `^2.28.0` | 2.32.0 | Behind — minor |
| viem | `^2.57.2` | 2.58.8 | Behind — minor |
| jose | `6.2.17` exact | 6.2.19 | Behind — patch |
| pdf-lib | `^1.17.1` | 1.17.1 | Current |
| Vite | `^6.0.0`; lockfile 6.4.3 | 8.4.0 | **Behind — 2 majors** |
| Vitest | `^5.0.3`; lockfile 5.0.3 | 5.1.2 | Behind — minor |
| Wrangler | `4.156.0` exact | 4.169.1 | Behind — minor |
| TypeScript | `^5.7.0`; lockfile 5.9.3 | 7.0.2 | **Behind — 2 majors** (TS 7 is the native rewrite) |
| ESLint | `^9.39.5`; lockfile 9.39.5 | 10.16.0 | **Behind — 1 major** |
| `@cloudflare/workers-types` | `5.20261031.1` exact | 5.20261129.1 | Behind (date-versioned) |

Runtime/toolchain pinned by the repo: Node `>=22.0.0` (`package.json` engines), `.nvmrc` =
`22`, CI `node-version: 22`. **Stale list:** ai-chat, think, agents, ai, @ai-sdk/react,
x402 core/evm, viem, hono, zod, jose, vite (2 majors), vitest, wrangler, typescript (2
majors), eslint (1 major), workers-types. **Current:** react, react-dom, voice, MCP SDK,
lightweight-charts, drizzle-orm, pdf-lib. **Nothing was upgraded here — upgrades ride
their own issue/PR, not a docs PR.**

### 14.8 Claimed vs verified — what this doc does not assert

- **Fluent UI is NOT in use.** An earlier record of this doc said Fluent was "in use per
  #5003" — that was stale. Fluent was removed by owner decision 2026-11-20 (#5843): 0
  files import it, 0 `appearance=` uses anywhere in `src/`, pinned by
  `tests/template_rule_of_three_4913.test.ts:471`. The `^9.75.1` dependency remains in
  `package.json` but is unused — a dead dependency to remove. §12 now says so.
- **Radix is decided but unadopted.** The survey verdict is explicit (adopt as behavior
  layer, incrementally), but there are 0 Radix imports and it is not in `package.json`.
  Adoption has not started; that is by design (new/changed interactive primitives only),
  not drift.
- **SupraPre refusal-by-name is documented but not verified in code.** §7 states risk
  refusals are shown by name with the invariant that failed; no UI component rendering
  a named risk refusal was found in `src/client` (closest: a coded 409 message in the
  checkout panel). The contract stands; the rendering is an open verification item.
- **AG-UI / A2UI / A2A / UCP / ACP-commerce are surveyed, not implemented.** #3082 Phase 0
  survey is not yet published (issue open, part of #3046); zero in code.
  A2A exists server-side only (`src/a2a/`) with no UI surface.
- **Two ADRs carry the number 0004** (`0004-screener-workflows.md` and
  `0004-ux-token-architecture-no-exemptions.md`) — a numbering collision, not a standard.
- **Primitive count:** #3082 Phase 2 cites "the 26 components in `src/client/components/ui/`";
  the directory now holds 43 files. Not an error — the set grew — but a doc citing "26"
  would be stale. §12 cites 43.

## Structure first, EquityHub naming (#7838, 2026-12-16)

Frontend folder structure is created before files move into it. One home
under `src/supra/supraexp/`: `shell/`, `registry/`, `composition/`,
`seam/`, `generated/`, `hubs/<hub>/` (plus existing `core/`, `adapters/`,
`doors/`, `ports/`, `config/`). No flat files: new SupraExp files land in
structure folders, gate-pinned. Stock is renamed **Equity** in structure
and naming: `hubs/equityhub/` with `new-screen/`, `run-report/`,
`presets/`, `patterns/`, `opportunity-hunt/`, `research/`. Existing
routes/labels (stock-hub etc.) are not renamed yet; migration follows in
later slices, files move into the structure on touch.

## Direct generated doors (#7838, 2026-12-17)

Caller -> generated door -> service, per suprahub-SW-22; complete
composition design in
[`../architecture/solution/suprahub-solution.md`](../architecture/solution/suprahub-solution.md).
The screener
registry (`src/supra/suprares/doors/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam (#7960): no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.
## One-Way Register conformance (#7610)

SupraExp is registered in the whole-platform One-Way Register
(`tests/one_way_register.json`; doc `docs/architecture/enterprise/one-way-register.md`):
routes and primitives derive from their registries by construction,
canonical surface slots name one implementation each with shrink-only
duplicate baselines, and missing doors (service, MCP) are explicit.
Design record: `docs/architecture/solution/supraexp-solution.md`;
way: supraexp-SW-5.

## Ctrl+K all surfaces + role-derived persona

Ctrl+K contains EVERY surface: top-level nav routes + synthetic
items, every sub-menu item (all parents, sub-tabs included), and
every deep-link surface value, deduped by canonical address
(tab + view + params). One definition
(`src/supra/supraexp/config/nav-config.json`) generates the SupraReg
`navSurface` registration and the Ctrl+K index via
`scripts/generate/generate-ctrlk-index.mjs`. **CI/CD generates on every PR**:
`package.json` `prebuild`/`pretest` run the generator before every
build/test, so no manual regeneration step exists; the drift suite
`tests/ctrlk_generated_7947.test.ts` fails if committed output is
stale. Each entry carries derived `personas` from its registry
audience rank (profile at/above the surface minimum).

Left/top nav, sub-menus and Ctrl+K filter to the signed-in role
profile's derived composition (see Persona section above). A direct
URL outside the composition is
refused in place with coded `PERSONA_SURFACE_FORBIDDEN`, never
silently redirected. Server doors enforce the same minimum
persona (`personaDoorRefusal` / screener doors,
`SCREENER_AUDIENCE_FORBIDDEN` 403, fail closed on unknown surface).

NLQ is deprecated/archived (#8523); Copilot surface uses MCP client -> MCP server over MCP protocol only, never in-process, through the Hono gateway.

## Conformance completion (#8446) — import-path/consumption only, semantics unchanged.
- #8514: SupraExp doors own sign-in outcome/return-target experience vocabulary (`@supra/exp/doors`); SupraSec consumes the door server-side, browser code never imports `@supra/sec*`, and the required client-graph gate names any leak chain. #CAIO-quns

- #8534: MCP Explorer catalogue is derived from the actual registered MCP server; every advertised tool/resource/prompt performs (`tests/mcp_explorer_perform_8534.test.ts`). Gateway definitions consumed from SupraVia (#8523), not duplicated here. #COO-spr9
- #8546: Stock Screener v2 client seam preserves exact raw detail on non-JSON/empty HTTP failures (below-Worker 503) under named FAILURE_SCREEN_RUN_HTTP_<status> / FAILURE_SCREEN_RUNS_HTTP_<status> codes; server coded envelopes (e.g. STARTUP_GATE_NOT_READY) surface first, unchanged. #CAIO-quns
## Residency convergence (#7838, 2026-12-23)

Owner direction: move all SupraExp code into `src/supra/supraexp/**`,
research first; generation + individual deployment top priority.
Baseline census 2026-12-23: 108 resident vs 484 in `src/client/`;
every slice moves touched code home in the same PR, consumers
through `@supra/exp` barrel/doors, census outside the home down
never up. Live moves create no archive copy (git rename is the
record; archive is deprecated code on SupraOne evidence only).
First slice: `ScreenerResultsView` -> equityhub run-report/custom,
census 484 -> 483. Plan: `docs/plans/supraexp-plan.md` (one plan).

**Security surfaces (#8602, slice 8 first sub-slice):** `ApiKeysPanel`, `ServiceTokensPanel`, `apiKeysApi`, and `serviceTokensApi` now live in `src/supra/supraexp/hubs/exphub/security/` and are exported through `@supra/exp`; `PlatformAdminPage`, `PlatformAdminPanel`, and `IaaaAdminPanel` consume them from that barrel. These are SupraExp client surfaces for SupraSec-owned operations: they call SupraSec through the Gateway typed HTTP client and import no `@supra/sec` server barrel. Behaviour is unchanged; the remaining `src/client` seams (`components/ui`, `identityDisplay`, `apiFetch`, `v2/apiClient`) are named for later #8602 sub-slices, not hidden.
Panel contracts are generated: definitions in
`panelContracts.contractDefinition.ts` (same home) emit the
mirrored generated suites through the one SupraOps pipeline
(#9007); the flat role-grants panel test retired on
generated equivalence in the same change.

**Screener legacy exit (#7949):** Generated schema/InvHub equity sections reference the conforming screener doors (`runs?view=latest`, plural `reports`) from the one definition (#7949 legacy exit); retired spellings are not generated.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/supraexp/`
(hubs/exphub, seeds/index.ts). Seed definitions live in `src/supra/supraexp/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

EquityHub definition (#8823): one authored definition at `src/supra/supraexp/hubs/equityhub/equityhubDefinition.ts`, validated by `scripts/ci/validate-definitions.mjs` in SupraOps QA; chain in `docs/architecture/solution/suprahub-solution.md` section 12.5, executed by SupraOps.

Unique URLs generated platform-wide from nav-config one definition; census scripts/ci/unique-url-census.mjs duplicateCanonical=0 (#8823).

- EquityHub screener consumption: the Fluent screener is a generated-client consumer — Run and history go through `apiScreenerScreenRun`/`apiScreenerHistoryList`, the run form derives from the published OpenAPI definition, and no hand-written screener client remains in the live SupraExp tree.

Screener v2 renders full evaluated result through one ScreenerResultsView: every symbol ranked/scored with signal/indicators/factor grades/technicals, matched flagged candidates, counts from same result, recent-run opens full result. Parent collation merges child-shard opportunities and allStocks losslessly; a paid async run auto-opens its completed full result; counts without evaluated rows are a coded incomplete result, never an empty screen. Page title, section heading, and results each render once.

Surface definition: menus, sub-menus, tabs, sub-tabs, actions, URLs and
Ctrl+K are owned by the one surface definition documented in
`docs/architecture/solution/supraexp-solution.md` (Surface definition).
SupraExp surfaces register into that definition; no capability-local
navigation registry beside it.

## Navigation config completeness (owner 2026-12-30)

`src/supra/supraexp/config/nav-config.json` is machine-readable and complete: one Zod schema (`navConfigSchema.ts`, JSON Schema beside it via `$schema`) validates fail-closed at load. Every route and synthetic item carries hub, product, feature, and capability; sub-menus and deep-link surfaces inherit from their parent route. Every sub-menu `view` value has a `deepLinkSurfaces` entry, every surface page is a real route, and the generated deep-link/Ctrl+K catalogs derive from this one config — no hand counts, no orphan-only completeness.

Holistic field coverage (audit 2026-12-30): the schema is strict — every
top-level key (`$schema`, `routes`, `sections`, `subMenus`, `deepLinks`,
`deepLinkSurfaces`, `hostedIds`, `platformAdminSections`,
`personaDefaults`, `presetKeys`, `productMenuMapping`,
`syntheticNavItems`) and every field of every entry is declared and
validated; unknown keys fail closed. Cross-reference mapping is proven
at load: route category → exactly one section, navGroup → route,
sub-menu group → route/synthetic host, sub-menu view → surface value,
surface page → route, platform-admin item → surface value,
personaDefault → presetKey, synthetic placement/subItemsFrom → existing
section/group, productMenuMapping navId → known nav node (empty by
design: operator product data). Actions are derived, never stored:
`navActions()` yields one identity-carrying action per route, sub-menu
item, surface (tab/sub-tab) value and orphan deep link. The JSON Schema
is generated from the Zod schema (`z.toJSONSchema`), not hand-written.
