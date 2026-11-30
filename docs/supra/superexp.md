# SupraExp — the UX Platform (Experience)

**Status:** Capability record, 2026-11-30. Issue: #6947.
**Owner direction 2026-11-30:** name the UX capability **SupraExp** — the UX platform,
agentic, independently deployable, highly cohesive, loosely coupled, composable.
**Programme:** UX as a platform/product (#3695); standalone deployability (#6946);
agentic UX (#3082). **Canonical record:** [`supralab.md`](supralab.md) names SupraExp
as the fifteenth SupraHub capability (Experience layer).

## 1. What SupraExp is

SupraExp is the fifteenth SupraHub capability and the Experience layer of the platform:
the UX platform — the human-facing surface of SupraHub. It is the place where a person
sees, steers, and approves everything the other fourteen capabilities do, and the place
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
the SDK MCP path) — for example the IBKR MCP seam (#3410) and the stateless scanner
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

## 6. The communication contract (UX platform ↔ SupraHub)

| Leg | Protocol | What crosses it |
|---|---|---|
| Sync | REST `/api/*` | Commands and queries — anything the user does deliberately (reads, CRUD, commands). Typed, versioned. The workhorse. |
| Async | WebSocket state sync | Push — agent state (`useAgent` / OrchestratorAgent `setState` broadcast — the #6152 pattern), live data (TickerAgent quotes), run/job progress. Server-initiated; the UX subscribes, never polls. |
| Async | Webhooks + queues | Server-to-server ingress — signed webhook → `onWebhook` (`src/agents/orchestrator.ts:430`) → `setState` broadcast; durable async work on `job-pipeline-events` / `screener-events`. |
| Capability | MCP (behind the API) | Agent → tool invocation, server-side only. The UX consumes the same capabilities through REST/WS; it only explores/registers MCP surfaces (`McpApiExplorer`). |
| Agent | A2A (server-side) | Agent → agent negotiation. Surfaced in the UX (approvals, verdicts, census), never spoken by it. |
| Agent-to-UI | AG-UI / A2UI (#3082) | Agents stream events to the UI and emit UI from one catalog, under the one control plane. |

## 7. Interfaces to the other capabilities

SupraExp renders every capability and executes none of them. The table states what
SupraExp shows and does for each capability, and what it never does.

| Capability | SupraExp shows / does | SupraExp never does |
|---|---|---|
| **SupraSec** — security and trust | Sign-in (GitHub/Google OAuth via `/auth/*`); Security Hub / IAAA admin; membership, roles, policy state. SupraSec guards every SupraExp surface; sign-in gates all of them. | Override a security finding or a policy gate. Guards cannot be overruled by an agent seeking release. |
| **SupraFlo** — workflow execution | Job control with W9 UX control parity: run, pause, resume, cancel, retry, replay, rerun, restart, stop, settle — from the UX. Run/job state rendered live. | Execute a job itself. The UX requests runs through SupraFlo. |
| **SupraTik** — scheduling | Schedules home (Background Tasks + Queues sub-tabs), schedule state, missed/late ticks visible in schedule state. | Decide when work fires. That is SupraTik's, shown, not set, by the UX. |
| **SupraQue** — queues / events | Event subscription: stage events and delivery rendered as they arrive. | Execute from a queue. Queues carry signals; the UX never treats one as an executor. |
| **SupraTap** — data providers, feeds | Provider picker, data-provider settings, universes; quotes via TickerAgent; Data Hub. | Evaluate strategies. Data is shown; evaluation belongs to SupraBox/SupraSim. |
| **SupraBox** — research | Research Hub, hypotheses, reading, factor/strategy formulation surfaces. | Authorize capital or orders from a hypothesis. |
| **SupraSim** — simulation | Strategy evaluation results, paper-trading views, simulation outcomes. | Present simulation as live performance. Independent evaluation is SupraAud's. |
| **SupraKno** — reports, search, memory | Reports, AI Search, the searchable record, institutional memory surfaces. | Judge performance. Judgement is SupraAud's. |
| **SupraAud** — evaluation / audit | Audit verdicts, performance, alpha-decay, drift — rendered for the human, by name. | Re-judge a verdict in the UI. A verdict is shown, not edited. |
| **SupraSyn** — synthesis | Synthesized tools appear in the UX through the one catalog (A2UI); a synthesized tool is usable only after review, signing, and staged promotion. | Run unsanctioned synthesis or a prompt-driven production self-modification. |
| **SupraExe** — order execution | The order ticket; orders go through the approvals queue; fills and reconciliation rendered. | Place or cancel an order without the approvals gate — and never in the Public account without explicit confirmation. |
| **SupraCap** — allocation | Allocation and sleeve views, position sizing, portfolio and holdings. | Size a position or move capital. Allocation is SupraCap's decision, shown by the UX. |
| **SupraPre** — risk | Risk refusals shown **by name**, with the invariant that failed. | Override a refusal, offer an override, or hide one. A refusal is never silent and never bypassable from the UX. |
| **SupraLin** — ledger, lineage | Run ledger, audit trail, lineage views, observability — the trace from decision to record, rendered for the human. | Substitute telemetry for audit. The UX shows the ledger; it does not rewrite it. |

## 8. Relation to SupraHub

SupraExp is a capability **inside** the SupraHub boundary — the fifteenth of fifteen —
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

**Platform product — the Generic workflow capability (#3700).** The one workflow engine (the #2869/#2601 stage contract + stage runner, the #3533 job plane, chains, uniform stage control) as a Technology Platform product every domain platform consumes. Features, in `platforms.md` §3's own terms: **durable state** (checkpoints per run/stage/unit), **tasks** (jobs defined by configuration; define/configure/run/pause/resume/cancel/retry), **dependencies** (stage order, retry budgets, pacing asserted by plan), **approvals** (the job-plane wait seam; workflow approval waits on the Agents SDK `step.waitForEvent` substrate), **cancellation** (terminal, surfaced, downstream stages never run). Surfaces (doors): stage-ops (run/re-run/stop/resume/cancel/retire/schedule/re-schedule), job-plane (define/configure/run/pause/resume/cancel/retry), chains (plan/order/retry/pacing), run-records (record/list/latest).

**Fleet agent classes (12), each a PortThink product with its capability posture:**

| Class | What it is | Enabled beyond the fleet defaults |
|---|---|---|
| **OrchestratorAgent** | The fleet's chat terminus and production ingress point. | chat, slack (production ingress), voice (stock copilot), mcpClient (`meshMcpClient` #2496; S4 #3721), payments (CBO price-catalogue gate). |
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

That is the platform: one core, one contract, seven products, four human channels over five agent channels, one deployment, one programme.
