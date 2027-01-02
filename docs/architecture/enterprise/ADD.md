# Independent Future-State Enterprise Architecture

**Status:** Approved as the platform architecture document by owner direction 2026-11-30 (issue #6954); gitops.md refers to this file as the approved document. It is not an implementation plan or production authorization.

**Baseline:** Repository commit `4f05ae3f7` on the issue-scoped branch, source and configuration inspected for issue [#6777](https://github.com/Qunsultant/cfagent/issues/6777).

**Purpose:** Give product, engineering, security, and operations stakeholders one evidence-backed view of the current system, a future-state architecture, the fit/gap between them, and a governed transition path. Recommendations below are independently derived from current code/configuration and the user's stated constraints. Existing ADRs and surveys are catalogued as documents or conflicts only; they are not premises for the recommendations.

## 1. Executive direction

The recommended target is a **Worker-centered application with D1 as the system of record, Workflows for durable multi-step execution, Queues for decoupled delivery/backpressure, and a deliberately small Durable Object perimeter**:

- **Durable application data belongs in D1 by default.** Keep binary artifacts in R2, secrets in platform secret bindings or a managed key service, and search/vector indexes as rebuildable projections. Managed Workflow execution journals are platform runtime state, not the business record.
- **Deterministic application and domain logic belongs in Worker services.** An HTTP request performs bounded validation, policy checks, and work. Work that must wait, retry, fan out, or compensate is started as a Workflow and/or queued event; it does not hold a request open.
- **A Durable Object is an exception, not an application architecture tier.** Retain one only when a specific runtime primitive is required and demonstrated. The likely exceptions are a thin PortThink reasoning host where the installed SDK requires a DO, and the ticker's WebSocket connection/hub behavior if WebSocket hibernation remains a product requirement.
- **Agent identity, intent, and reasoning are not authority to execute.** Persist task/run state, budgets, plans, checkpoints, action proposals, approvals, and audit records in D1. The agent may propose; deterministic Worker services validate, authorize, calculate, persist, and execute. Keep transient turn context in memory and reconstruct it from D1; do not make a DO's private storage the canonical agent memory.
- **Keep the five configured Workflows for durable orchestration**, while moving domain calculations and policy decisions into Worker services. A Workflow is not a substitute for a request handler, a data layer, or an unconstrained agent loop.

This direction is a proposal, not a declaration that all current runtime dependencies can already be moved. SDK requirements, D1 performance/capacity, data migration, WebSocket behavior, credential lifecycle, and security ownership require validation before implementation.

### 1.1 Status vocabulary and scope

| Label | Meaning |
|---|---|
| **Observed** | Verified in the inspected source tree or `wrangler.jsonc`; not a claim about a live deployment. |
| **Proposed** | Target recommendation for owner review. |
| **Validate** | Source/configuration does not establish the fact, or a runtime experiment/owner input is required. |
| **Owner decision** | Must be accepted by the accountable owner before implementation, rollout, or operational activation. |

This is a documentation and assessment deliverable. It does not change application behavior, provision infrastructure, migrate data, retire bindings, or accept risks on behalf of an owner. No service-level target, latency threshold, cost estimate, compliance status, or legal applicability is invented here.

## 2. Evidence, method, and current-state boundary

### 2.1 Evidence rules

1. Treat executable source, generated/checked-in schemas, tests, and current deployment configuration as evidence of implemented capability.
2. Treat documents as evidence that guidance or an assessment exists, not proof that the described behavior is deployed.
3. Distinguish a registered class/binding from an enabled platform capability, a working external integration, and a customer-facing product journey.
4. Do not infer production health, traffic, residency, SLO performance, regulatory applicability, or ownership from source code.
5. Mark discrepancies between code, configuration, and documents rather than silently selecting the more convenient source.
6. Make target recommendations from the user's constraints and the observed capabilities. Existing ADRs/surveys may be cited under “related guidance/conflict” but do not determine the target.

### 2.2 Baseline inventory

| Surface | Observed baseline |
|---|---|
| Runtime entry | `src/server.ts` serves the Worker/API entry and static assets; `wrangler.jsonc` declares the `ASSETS` binding. |
| Application | TypeScript services, Hono/Worker route surfaces, `src/agents/routes/`, trading/provider adapters, security, payments, schedules, jobs, and UI code coexist in one repository. |
| Client | React/Vite UI under `src/client/`, including chat, trading, options research, jobs, schedules, search, quotes, billing, API keys, and agent panels. |
| Durable Objects | `wrangler.jsonc` currently binds 14 classes: 12 PortThink agents, `OptionsScannerMCP`, and `SessionStore`. The technology-stack inventory says 13 and omits `SandboxAgent`; reconcile the inventory before implementation. The count is classes/bindings in the inspected config, not an assertion that all are active in every environment. |
| Workflows | Five configured classes: `TradingTradeWorkflow`, `ScreenerScreenWorkflow`, `PaymentWorkflow`, `CrossDomainSagaWorkflow`, and `JobPipelineWorkflow`. |
| Database | D1 `AGENT_DB`, database name `agentdb`. Source inventory under `src/data/` contains 63 files matching `d1*Adapter.ts` and 50 matching `doSqlite*Adapter.ts`; these are filename counts, not counts of live tables, active adapters, or deployed Durable Objects. |
| Object storage | R2 binding `REPORTS_BUCKET`, bucket name `iros`. |
| Queues | Six bindings: three work/event queues and their three DLQs (`job-pipeline-events`, `screener-events`, and `screener-events-delivery`). |
| Search and inference | Workers AI binding `AI`, Browser Rendering binding `BROWSER`, AI Search namespace binding `AI_SEARCH`, Vectorize binding `VECTOR_MEMORY`, and feature-flags binding `FLAGS`. |
| Telemetry and delivery | Analytics Engine binding `OBSERVABILITY`, outbound `EMAIL` binding, Worker Cron trigger(s), OTel dependencies, and application logging/metrics modules. Binding existence does not prove end-to-end export, alert coverage, or SLO coverage. |
| Key absence | `wrangler.jsonc` has no active KV namespace binding. Do not introduce KV as a durable-state workaround. |
| Channels/integrations | HTTP/API, WebSocket routes (with path-specific auth/origin rules), webhook handlers, MCP surfaces, Slack integration, voice-related routes, and external broker/data-provider/payment integrations exist in source. Per-environment enablement and external production readiness remain deployment/owner questions. |

### 2.3 Architecture and technology document census

At the inspected baseline, a filesystem census found **334 Markdown files under `docs/architecture/`**, **one under `docs/architecture/foundations/technology/`**, and **17 under `docs/agents/`**. This count locates the document estate; it is not a claim that every historical assessment is current or was used to derive this target.

| Document family | Located examples and purpose in this assessment |
|---|---|
| Architecture index and standards | `docs/architecture/enterprise/ADD-guidelines.md` (container/index), `docs/architecture/standards/standards.md`, `docs/architecture/domains/code/12-design-principles.md`, `docs/architecture/domains/code/14-cross-cutting-aspects.md`. |
| Architecture implementation views | `docs/architecture/domains/application/`, `data/`, `integration/`, `security/`, `network/`, `infrastructure/`, `observability/`, `privacy/`, `platform/`, `performance/`, `product/`, `business/`, `agentic/`, `scheduling/`, `transition/`, and `UX/`. |
| Architecture lifecycle artifacts | `docs/architecture/adr/`, `blueprint/`, `strategy/`, `plan/`, `evolution/`, `design/`, and `survey/`. They are catalogued as existing artifacts; their conclusions are not adopted as this assessment's decision basis. |
| Product and code guidance | `docs/architecture/domains/product/product-architecture.md`, `docs/architecture/foundations/technology/tech-standards.md`, and `docs/agents/gitops.md`. |
| Organization and platform guidance | `docs/architecture/domains/agentic/agentic-architecture.md`, `docs/architecture/solution/agentic-product-solution.md`, `docs/architecture/solution/ux-solution.md`, `docs/supra/hubs/README.md`, `docs/agentic-org/mission.md`, `docs/supra/supralab.md`, and the proposed UI mapping in `config/brand.json`. |
| SupraHub/SupraStack map | `docs/supra/supralab.md` defines the fifteen canonical SupraHub capabilities and documented support status; `docs/supra/hubs/README.md` defines the federated platform/owner taxonomy; `config/brand.json` carries the proposed capability-to-owner and UI-surface mapping. These are mapping inputs, not runtime proof or independent approval of ownership. |
| Technology inventory | `docs/architecture/foundations/technology/tech-stack.md`; compared against `wrangler.jsonc` and source because its listed DO count differs from the configuration. |

The existing architecture index also points readers to these representative detailed artifacts; the new ADD maps their subject areas without copying their content or inheriting their decisions:

| Index area | Existing linked source documents |
|---|---|
| UX | [UX architecture](../domains/UX/ux-architecture.md); archive assessments `docs/architecture/archive/assessment-01.md`, `design-system-01.md`, and `exceptions-01.md`. |
| Application | [Screener](../domains/application/screener.md), [API/MCP](../domains/application/api-mcp.md); detailed application contracts remain in those documents. |
| Agentic | [Agentic target](../../agents/agentic-architecture.md), [doors and layers](../domains/agentic/doors-and-layers.md), [SDK conformance](../domains/agentic/agents-sdk-conformance-matrix.md), [Think vs DO](../domains/agentic/think-or-DO.md), [multi-turn workflows](../domains/agentic/multi-turn-agentic-workflows.md), [agents/workflows/schedules/queues/platforms/lifecycle](../domains/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md), [agent as a service](../domains/agentic/agent-as-a-service.md), [social and scheduled pipelines](../domains/agentic/social-delivery-and-scheduled-pipelines.md), and [agent capabilities](../domains/agentic/agent-capabilities.md). |
| Integration and data | `docs/architecture/domains/integration/assessment-01.md`, `docs/architecture/domains/data/assessment/assessment-01.md`, and `docs/architecture/domains/data/table-domains.md`. |
| Security and privacy | `docs/architecture/domains/security/sechub-architecture.md`, `authn.md`, `authz.md`, `api-security.md`, and the remaining `security/` references; privacy sources under `docs/architecture/domains/privacy/`. |
| Infrastructure and network | [Infrastructure](../domains/infrastructure/infrastructure.md), `docs/architecture/domains/infrastructure/assessment-01.md`, and `docs/architecture/domains/network/assessment-01.md`. |
| Product and standards | `docs/architecture/domains/product/product-architecture.md`, `docs/architecture/domains/product/assessment/assessment-01.md`, [standards](../standards/standards.md), `docs/architecture/foundations/technology/tech-standards.md`, and `docs/architecture/foundations/technology/tech-stack.md`. |
| Packaging and diagrams | [ADR 0034](../adr/application/0034-cbo-api-layer.md), `docs/architecture/foundations/blueprints/blueprint-01.md`, `abok-target-blueprint.md`, and `docs/architecture/solution/design-analysis.md`. |

The `docs/architecture/enterprise/ADD-guidelines.md` describes itself as a link-only container and also contains technology-agnostic/container portability guidance. This enterprise ADD is a separate, substantive, Cloudflare-mapped deployment assessment requested by the user. It does not silently amend or supersede those broader principles. The conflicting target boundary must be resolved through owner review and the repository's ADR/change process before code changes.

### 2.4 Coverage of the existing architecture index

The enterprise ADD covers every top-level section and cross-cutting claim in the current `docs/architecture/enterprise/ADD-guidelines.md` at summary/traceability level. It does **not** copy the contents of the linked domain documents: those remain the detailed source documents. Where the current index records a prior decision or a vendor-neutrality claim, this table records it as existing guidance to assess, not as evidence that determines this ADD's recommendation.

| Existing `docs/architecture/enterprise/ADD-guidelines.md` section or claim | Coverage in this enterprise ADD | Treatment |
|---|---|---|
| Technology-, cloud-, and vendor-agnostic principle | Sections 2.3, 5, 7, 8, 9.2, 13 and 14.1 | Compare the existing portability principle with the observed Cloudflare bindings. Recommend ports/adapters, but do not claim Docker/multi-cloud equivalence without runtime conformance evidence. |
| UX architecture | Sections 4.2, 5 and 8; [UX architecture](../domains/UX/ux-architecture.md) remains the detailed UX reference. | Maps channel and product surfaces. Existing component/token/accessibility rules remain linked source guidance and must be checked for each future UI change; this ADD does not restate their component catalog. |
| Application architecture (Screener and API/MCP) | Sections 3, 4.2, 5, 7, 8 and 12; source routes and service homes in section 14. | Maps Worker/API, domain services, MCP, Workflows and platform adapters; detailed route contracts remain in their application documents. The root index references consolidated application work under #1449; its current ownership/status is not assumed. |
| Agentic architecture and agentic UX | Sections 3, 4, 5.1-5.3, 8, 10.4-10.5 and 13; existing agentic documents are inventoried in section 14. | Separates reasoning, deterministic tools, durable task state, workflow orchestration, channels and evaluations. The index's agentic subdocuments include doors/layers, SDK conformance, Think-vs-DO, multi-turn workflows, lifecycle, agent-as-a-service, and social/scheduled pipelines; they remain linked reference material, not decision premises. Agentic UX protocols are not assumed live merely because they appear in the index; the index's #3082/#3142 references are historical tracking context to revalidate. |
| Integration architecture | Sections 4.2, 5, 7, 8 and 14. | Maps providers, MCP/A2A, OAuth, email, Slack, browser and payment integrations; the root index marks consolidated integration architecture as pending under #1449. Ownership, contracts and environment readiness remain validation items. |
| Data architecture | Sections 2.2, 5, 6, 7, 8, 12 and 13. | Defines D1-first structured authority, R2 object content, derived indexes, DO exceptions and migration proof. The root index references #1451; it is not treated as an accepted target decision. |
| Security architecture | Sections 5, 6, 7, 8, 10, 11 and 13; detailed security sources are catalogued in section 14. | Maps identity, authorization, secrets, tenant boundaries, network trust, approvals, audit and data lifecycle. The root index references consolidation under #1450; no compliance assertion or owner assignment is inferred. |
| Infrastructure architecture | Sections 2.2, 3.2, 5, 7, 8 and 12. | Maps current bindings and proposes a Worker/D1/Workflow/Queue/R2 deployment boundary; the index references infrastructure issue #1453, but live deployment health is not inferred. |
| Packaging and deployment, including container/portability guidance | Sections 3.2, 5, 7, 8, 9.2, 12 and 13. | The root index states per-layer containers, Workers+Docker, a D11 portability rule, Hono/Zod/Jose/Chanfana/Drizzle portability, optional API Shield, exclusion of `@cloudflare/workers-oauth-provider` for the shared-server role, and one API/MCP server at `https://api.openaimp.com/api` and `https://mcp.openaimp.com/mcp` (ADR 0034/D12). These are existing-document claims to verify, not adopted decisions. Any public endpoint or runtime packaging target requires current route/DNS/CI evidence and owner confirmation. Container shape is referenced there under #5277. |
| Networking architecture | Sections 3.1, 5, 7, 8 and 13; existing network sources are catalogued in section 14. | Covers ingress, outbound provider calls, WebSockets, webhook verification, SSRF/rate-limit controls and deployment-specific route validation. The root index references a consolidated network view under #1454; current ownership/status is not assumed. |
| Product architecture | Sections 4, 5, 8, 11 and 14. | Maps implemented product surfaces to business capability, application boundary, platform and data; product entitlement, ownership and launch status remain to be validated. |
| Standards conformance | Sections 9-11 and this section. | Maps the existing standard families to design/application evidence and explicit gaps; no blanket framework compliance or maturity score is claimed. |
| Diagrams | Sections 3.1-3.3 plus the layer/platform/Workflow tables. | Provides system context and container/runtime views; diagrams represent the proposed target unless labelled observed. |
| Changelog and document governance | Changelog at the end of this file; root index changelog updated to link this ADD. | Each document maintains its own history. Changes to the index and its links are recorded in the root index changelog. |

## 3. System context and runtime views

### 3.1 System context

```mermaid
flowchart LR
  Human[Customer / member / approver]
  Operator[Platform operator]
  Channels[Web UI / chat / voice / Slack / webhooks]
  API[Worker API and channel ingress]
  Agent[Thin PortThink reasoning host]
  Services[Deterministic Worker services]
  Workflow[Cloudflare Workflows]
  Queue[Cloudflare Queues and DLQs]
  D1[(D1: application system of record)]
  R2[(R2: binary artifacts)]
  Index[AI Search / Vectorize projections]
  CF[Cloudflare bindings: AI, Browser, Email, flags, telemetry]
  External[Broker / market-data / payment / identity providers]

  Human --> Channels --> API
  Operator --> API
  API --> Services
  Services --> Agent
  Services --> Workflow
  Services --> Queue
  Workflow --> Services
  Queue --> Services
  Services <--> D1
  Services --> R2
  Services --> Index
  Services --> CF
  Services <--> External
  Agent --> Services
```

**Boundary:** Channels authenticate and validate ingress; Worker application services own deterministic business behavior and authorization; the agent returns bounded reasoning/proposals; Workflows own durable orchestration; D1 owns application records. External providers and Cloudflare services are adapters behind explicit ports. The diagram is a target proposal, not a claim that the current code already has each seam.

### 3.2 Container and deployment view

| Container/boundary | Current implementation evidence | Proposed responsibility |
|---|---|---|
| Browser/client | `src/client/`, Vite, React, UI primitives | Presentation only: render state, capture user intent, submit typed commands, display progress/artifacts/approvals. Never own trusted identity, payment, trading, or agent authority. |
| Edge Worker | `src/server.ts`, `src/server/routes/`, `src/agents/routes/` | One ingress/composition boundary for APIs and channels; authenticate, validate, rate-limit, authorize, dispatch bounded services, and return a response. |
| Application services | `src/services/`, `src/trading/`, `src/data/`, security and payment modules | Deterministic business rules, provider-independent policy, calculations, persistence ports, and idempotent commands. |
| PortThink runtime | Current `PortThink` subclasses in `src/agents/` | Reasoning and tool selection only. No canonical domain state, credential store, independent scheduler, or business transaction authority. |
| Workflow runtime | Five configured Workflow classes in `wrangler.jsonc` | Long-running orchestration, waits, retry/recovery, compensation, and progress. Domain rules remain in Worker services. |
| Queue runtime | Three queue/DLQ pairs | Backpressure, independent event delivery, fan-out, and retry isolation; messages carry identifiers/versioned contracts, not the canonical business record. |
| D1 | `AGENT_DB` | Canonical structured application/business/agent state and audit records. |
| R2 | `REPORTS_BUCKET` / `iros` | Large immutable/versioned report and binary artifacts; D1 stores metadata, ownership, retention, and checksums. |
| Search indexes | `AI_SEARCH`, `VECTOR_MEMORY` | Derived, scoped, rebuildable indexes. D1 remains authoritative for source and access policy. |
| External services | Broker/data/payment/identity adapters and platform bindings | Provider-specific protocol translation, credentials and failure mapping behind ports. |

### 3.3 Runtime interaction patterns

| Pattern | Target flow | Work kept out of the synchronous request |
|---|---|---|
| Interactive request | Channel → Worker auth/validation → D1 read/write → bounded domain service → optional PortThink proposal → response | Deep research, bulk fan-out, provider retry loops, report rendering, and long waits. Return a run/task identifier and progress when work is asynchronous. |
| Durable job | Worker command → idempotency record in D1 → Queue and/or Workflow → bounded Worker service steps → D1 outcomes / R2 artifacts → channel notification | No unbounded loop or open HTTP request; enforce configured per-step work, concurrency, retry, and deadline budgets. |
| Human approval / trade | Worker creates immutable proposal and policy snapshot in D1 → approval tied to proposal version → `TradingTradeWorkflow` waits → Worker revalidates exact proposal and authority before provider call → D1 outcome/audit | The model cannot place or amend an order directly. Changed proposal/version requires new approval. |
| Schedule firing | D1 schedule definition and due state → Worker Cron dispatcher claims due work atomically → Queue/Workflow run with schedule ID and idempotency key → D1 completion/next-fire state | No per-user schedule catalogue or business ledger in an agent DO alarm. Keep a DO alarm only if a proven platform requirement cannot be met with Worker Cron + D1 leasing. |

## 4. Business and product architecture

### 4.1 Business capability map

The capability names below describe behavior evidenced in source/configuration, not an approved organizational operating model or a claim that every capability is commercially launched.

| Business capability | Value delivered | Primary responsibilities |
|---|---|---|
| Market intelligence and research | Timely market context and evidence for decisions | Provider ingestion, market data, research, search, screening, analysis, provenance. |
| Portfolio and trading decision support | Human-controlled, auditable trade proposals and execution | Account/broker access, quotes, risk checks, previews, approval, execution, reconciliation. |
| Agent-assisted work | Conversational task intake and synthesis | Chat/NLQ, bounded reasoning, tool selection, task/run tracking, human handoff. |
| Scheduled analysis and job delivery | Repeatable, recoverable research/screening/report runs | Schedule definitions, due-work dispatch, job pipeline, retries, notifications, outcomes. |
| Monetization and payment | Metered/paid product actions and payment evidence | Entitlements, payment gates, x402/MPP, payment workflow, usage/compensation records. |
| Identity, authorization, privacy, and audit | Trusted tenant/user access and accountable actions | OAuth/session lifecycle, policy enforcement, channel identity, audit, retention/export/erasure. |
| Knowledge and artifacts | Reusable, attributable research outputs | Search/index projection, report/document creation, artifact metadata, storage and retrieval. |
| Platform operations and governance | Safe operation, diagnosis, controlled change | Queue/DLQ management, telemetry, config, feature flags, maintenance, incident and change controls. |

### 4.2 Product and feature mapping

| Product surface/feature | Business capability | Current implementation evidence | Target application boundary |
|---|---|---|---|
| Chat, NLQ, agent panels | Agent-assisted work; market intelligence | `src/client/` chat/agent surfaces; `OrchestratorAgent`; MCP and messaging routes | Channel UI + Worker chat/task API; PortThink only for reasoning; task, context references, budgets, and results in D1. |
| Stock/options research and screening | Market intelligence | `OptionsResearchPanel`, `ETradeTradingHub`, screener/research agents, screening Workflow and market-data routes | Worker screening/research services; Workflow for staged/long jobs; D1 results/ledger, R2 larger reports. |
| Broker, portfolio, and trade flows | Trading decision support | Trading UI/routes/services, `TradingAgent`, `TradingTradeWorkflow`, provider adapters | Worker policy/risk/proposal/execution services; human approval and exact proposal version in D1; Workflow for durable approval/execution. |
| Jobs, schedules, and run status | Scheduled analysis and delivery | `AsyncJobsPanel`, schedule routes, `ScheduledAgent`, job pipeline Workflow, queues | D1 schedule/run/task records; Cron dispatcher and Workflows; Worker services; no application state in schedule DO. |
| Payments, wallet, billing, usage | Monetization and payment | Payment UI/routes/services, `PaymentsAgent`, `PaymentWorkflow`, paid `OptionsScannerMCP` | Worker payment/entitlement services; Workflow for durable charge/compensation; D1 ledger; x402/MCP transport is an adapter. |
| Reports and generated artifacts | Knowledge and artifacts | Report routes, `ReportAssetAgent`, `REPORTS_BUCKET` | Worker artifact service; D1 ownership/metadata/retention; R2 content; Workflow only for long generation/delivery. |
| Browser/search/knowledge | Market intelligence; knowledge | `BrowserAgent`, `AiSearchAgent`, Browser Rendering, AI Search, Vectorize, search routes | Worker adapters; indexes are rebuildable and policy-filtered; no dedicated stateful agent DO for simple service calls. |
| Slack, webhooks, voice, WebSocket | Agent-assisted work; delivery and approvals | Messaging/webhook handlers, Slack agent, voice-related routes, `src/api/wsRoutes.ts`, ticker WebSocket | Worker channel adapters with shared identity/policy; retain DO connection hub only if hibernation/single-writer behavior is required. |
| MCP and A2A tools | Integration and agent-assisted work | `src/mcps/`, `src/a2a/`, 26 filenames matching the `*Commands.ts` inventory pattern | One governed API/MCP surface and shared authorization/policy; avoid per-capability resident MCP DOs absent a runtime need. |
| Tenant/admin/API-key/queue controls | Platform operations and governance | Platform, identity, billing, admin, queue, audit and maintenance routes/panels | Worker control-plane services; authorization and audited changes in D1; queues/workflows for long maintenance. |

**Inventory caveat:** product code includes route families and client panels, but this assessment does not assert that every route is navigable, enabled, documented, tenant-safe, or production-ready. Route-to-journey acceptance and feature entitlement are explicit validation work.

## 5. Target architecture by dimension

This section is the target architecture every unit conforms to, or
carries a time-boxed dispensation against, under the amended fleet goal
gate: `docs/architecture/solution/suprahub-solution.md` section 1.1.3
(one home, pointer only, #9177).

The dimensions below are intentionally separate views of the same system. A capability must link across them; no single runtime or layer owns all concerns. The summary matrix is an index; section 5.4 gives every dimension its own boundary, platform mapping, quality concern, and implementation/validation direction.

| Dimension | Current placement observed | Proposed placement / boundary | Primary platform mapping | Principal gap or owner question |
|---|---|---|---|---|
| **Presentation and channels** | React UI, HTTP/API, WebSocket, Slack/webhooks, voice-related handlers, MCP/A2A code | Thin channel adapters; all identity and authorization resolved at Worker ingress; shared typed command/query contracts | Static assets, Worker, WebSocket/DO only if hibernation is required | Verify per-channel authentication, tenant context, feature availability, and end-to-end journey coverage. |
| **Business architecture** | Research, screening, trading, payments, schedules, artifacts, platform administration | Capability/value-stream boundaries; domain services own rules, not channel agents | Worker services, D1, Workflows, Queue, R2 | Name accountable business/data owners and service boundaries. |
| **Product architecture** | Multiple panels, APIs, MCP commands and integrations | Product capability catalog maps each journey to contract, entitlement, data, owner, evaluation and support | React, Worker API, D1, AI/search bindings | Reconcile implemented surfaces with customer-visible product/entitlement and product support model. |
| **Application architecture** | Worker routes plus extensive DO agent classes and service modules | Worker composition root; modular domain services behind ports; bounded adapters; no domain logic in DO | Workers, Hono, bindings | Reduce cross-layer access and ensure requests have explicit work budgets and idempotency. |
| **Agentic architecture** | 12 PortThink classes, MCP/A2A, task and reasoning functions | Thin reasoning host; deterministic Worker policy/tool services; explicit capability registry, budgets, approvals and evaluations | AI binding/model adapter; PortThink DO only if SDK/runtime requires it | Prove actual SDK runtime needs; separate prompt/transient context from durable task state and authority. |
| **Workflow and event architecture** | Five Workflows; three queue/DLQ pairs; Cron and DO schedules/alarms | Workflow for durable long-running orchestration; Queue for decoupling/backpressure; Cron dispatches due records; Worker services perform bounded steps | Cloudflare Workflows, Queues, Worker Cron, D1 | Specify deadlines, retries, idempotency, compensation, message schema/version, poison handling and concurrency budgets per flow. |
| **Data architecture** | D1 plus DO SQLite/storage and R2; numerous persistence adapters | D1 authoritative for structured business, identity, schedule, task, run, payment, audit and artifact metadata. R2 only for large object content; indexes are derived. | D1, R2, AI Search, Vectorize | Classify each persisted record, migrate DO data safely, define D1 query/index/retention and restore strategy. |
| **Integration architecture** | Provider-specific adapters, MCP, A2A, OAuth, email, Slack, Browser Rendering | Ports at domain boundary; adapters translate protocols, classify failure/retry, and redact secrets; contract tests per provider | Worker service bindings, outbound HTTPS, Browser, Email, MCP | Inventory provider owners, rate limits, credential scopes, contracts and environment readiness. |
| **Security and identity** | IAAA/security modules, OAuth/session store, webhook guards, API/MCP routes | One identity/policy decision path at ingress and each privileged action; least-privilege service identities; fail closed; immutable approval and audit trail | Worker middleware, D1, secret bindings, platform edge controls | Verify complete route/MCP/A2A/Workflow tenant isolation, key lifecycle, revocation and secret/key management. |
| **Network and edge** | Cloudflare Worker routes, DO stub RPC, outbound APIs, webhook ingress, WebSockets | Public ingress only through governed Worker routes; outbound through allowlisted provider adapters and timeouts; no direct public DO exposure | Cloudflare edge, Workers, service bindings, HTTPS/WebSocket | Validate deployed routes, DNS, rate limits, egress/SSRF rules and websocket origin controls per environment. |
| **Infrastructure and platform** | Wrangler-declared D1, R2, Queues, Workflows, DO, AI/search/flags/telemetry | IaC/config defines bindings, migrations and per-environment limits; portability is through ports, not a claim that Cloudflare-specific bindings are portable | Cloudflare Workers platform; local workerd/test harness where supported | Reconcile cloud-agnostic packaging guidance with current platform-specific dependencies and operational constraints. |
| **Observability and AOP** | Structured logging, OTel packages/modules, Analytics Engine, outcome ledgers and configuration aspects | Correlated traces/logs/metrics/events across request → workflow → queue → provider; redacted tenant-scoped fields; one outcome and alert path | OTel instrumentation, Analytics Engine, configured OTLP/export destination | Confirm production exporter/alerts, trace propagation, cardinality, retention, alert ownership and cost budgets. |
| **Operations and service management** | Maintenance routes, Cron watchdogs, queues/DLQs, operational docs, GitHub delivery controls | Service ownership, runbooks, SLO/error budgets, change/incident/problem, replay/reconciliation, backup/restore and retirement plans | Worker admin endpoints, Workflows, Queues, D1, GitHub CI/CD, telemetry | Define service catalog, support coverage, recovery objectives, operator access and owner-approved SLOs. |
| **Code and design** | Monorepo with TypeScript services, route modules, adapter sets, client, agents and workflows | Cohesive modules, explicit ports, typed contracts, composition root, pure deterministic core, small platform adapters | TypeScript, Hono, Zod, Drizzle, Agents SDK, Vitest/workerd | Measure boundary conformance through tests and review; no principle-name-based compliance claim. |
| **Privacy and information lifecycle** | Session/token, audit, messages, reports and market/user data in multiple stores; privacy routes/docs exist | Data classification, purpose/retention, minimization, export/erasure propagation, index deletion, access logging and tenant-scoped retrieval | D1, R2 lifecycle, search-index deletion/rebuild, secret bindings | Establish data inventory/classification, jurisdiction, legal bases, retention and deletion evidence with owners. |
| **Quality attributes and risk** | Tests and telemetry exist; this review has no production baseline or verified SLOs | Scenarios, measurable budgets and failure tests per capability; stage gates before migration/decommission | Vitest/workerd, CI, OTel/Analytics Engine, Cloudflare limits | Establish measured baseline and owner-approved thresholds before asserting improvement or compliance. |

### 5.1 Agent reasoning and state boundary

| Concern | Target owner | Durable? | DO use |
|---|---|---:|---|
| User intent, conversation transcript, task/run identity and tenant | D1 through Worker service | Yes | No. Load only scoped context needed for a turn. |
| Agent plan/version, dependencies, budget, checkpoint, result, tool call record, approval and audit | D1 through Worker service; Workflow journal for orchestration recovery | Yes | No. No private DO SQLite as an alternate source of truth. |
| Model/prompt evaluation and version references | Versioned configuration/registry; D1 run records reference exact version | Yes | No. Secret material is not stored here. |
| Reasoning/model invocation and transient working context | Thin PortThink adapter/Worker model adapter, bounded by configured policy | No, except an explicitly persisted checkpoint | Only if the installed Think runtime requires DO semantics; demonstrate with a runtime test. |
| Deterministic calculation, identity, authorization, payment, trade, schedule and provider execution | Worker domain services | As records require | No. Agent output is an input to validation, never authority. |
| WebSocket connection lifecycle and broadcast routing | Worker channel service; minimal TickerAgent DO only if hibernation/single-writer proof requires it | Connection state is ephemeral; durable subscriptions/preferences in D1 | Conditional exception for Cloudflare's DO WebSocket hibernation/serialization primitive. |
| Durable wait, retry, compensation, fan-out and resume | Cloudflare Workflow with business checkpoints/outcomes in D1 | Yes | No. Use Workflow state, not a long-lived agent object. |

**Answer to “agent logic and state where?”** Reasoning may execute through a thin PortThink host if required by the runtime. Durable agent/task state belongs in D1; deterministic policy and action logic belongs in Worker services; multi-step execution belongs in Workflows. A DO must not own business truth or an independent agent loop.

### 5.2 Durable Object disposition and replacement map

The exception rule for every retained DO is: identify the required platform primitive, prove that a Worker/D1/Workflow/Queue alternative cannot meet that requirement, keep its code/state boundary minimal, and define an exit/review condition. No DO is retained merely because a class already exists.

| Current class | Current role evidenced in registry/source | Proposed disposition | Required DO primitive and boundary / alternative |
|---|---|---|---|
| `OrchestratorAgent` | Conversational turns, MAS/tool surface, NLQ and goal/chain execution; currently associated with `mas_*` records | **Retain only as a thin reasoning host if SDK requires it; otherwise Worker-hosted reasoning adapter.** Move deterministic orchestration, task ledger and authorization to Worker/D1/Workflow. | Only SDK-required PortThink turn semantics. No domain state or ledger in its storage. Prove against a stateless Worker model adapter. |
| `ResearchAgent` | Discovery, source gathering, synthesis and optional publication | **Replace resident domain agent with Worker research services + Workflow for durable research runs.** Reuse the thin reasoning host for bounded synthesis if needed. | No unique DO primitive identified. Browser/search/provider calls are Worker adapters; long research is Workflow. |
| `TradingAgent` | Quotes, previews and human approval; starts trade Workflow | **Replace domain DO with Worker trading services and `TradingTradeWorkflow`.** Keep reasoning limited to proposal/explanation. | No unique DO primitive identified. Provider call, risk, approval and exact order validation remain deterministic. |
| `PaymentsAgent` | DID-attested drafts and x402/MPP payment legs | **Replace domain DO with Worker payment/entitlement services and `PaymentWorkflow`.** | No unique DO primitive identified. Ledger, idempotency and compensation in D1/Workflow. |
| `ScreenerAgent` | Stock/options screen execution and Workflow steps | **Replace execution DO with Worker screening services and `ScreenerScreenWorkflow`.** A reasoning facade is optional, not an execution owner. | No unique DO primitive identified. Queue/Workflow handles load and durable stages. |
| `ScheduledAgent` | Schedule catalogue/goal runs, callbacks, heartbeat/alarm and pending-approval state | **Replace as application scheduler.** Keep schedule definitions/leases/outcomes in D1; dispatch through Worker Cron + Queue/Workflow. | DO alarm is not justified for a catalogue when Cron + D1 claims can provide dispatch. Retain only after a measured platform constraint and explicit owner exception. |
| `ReportAssetAgent` | R2 blobs with metadata in DO storage | **Replace with Worker artifact service, D1 metadata, and R2 object content.** | No unique DO primitive identified. R2 is the object primitive; Workflow may render/deliver long-running reports. |
| `BrowserAgent` | Browser Rendering fetch, inspect and screenshot | **Replace with Worker BrowserRenderer adapter.** Use Workflow only for durable/long browser tasks. | Browser Rendering is already a binding; no per-agent DO primitive identified. |
| `SlackAgent` | Slash commands, events, interactions and approval buttons | **Replace with Worker Slack/webhook channel adapter.** | No unique DO primitive identified. Shared Worker identity, signature verification, idempotency and D1 approval state. |
| `AiSearchAgent` | AI Search namespace and MCP search paths | **Replace with Worker search adapter and derived-index services.** | No unique DO primitive identified. AI Search/Vectorize are service bindings, not canonical data stores. |
| `TickerAgent` | Shared ticker instance broadcasts quotes over WebSocket; scheduled ticks | **Conditional retain as a minimal WebSocket hub.** Move business feed policy and durable subscription/preferences to Worker/D1. | Retain only if connection hibernation or per-hub serialization is a required runtime primitive. Alternative: Worker/WebSocket service without hibernation or managed streaming; compare load/cost first. Keep quote cache ephemeral and bounded. |
| `SandboxAgent` | Routes to `SandboxService`; Wrangler has the class binding, while container execution is documented/configured as unavailable in the inspected setup | **Do not use the DO as an execution sandbox.** A Worker control service may dispatch to a separately isolated container/sandbox only when that capability is provisioned and enabled. | DO isolation is not a substitute for process/container isolation. No container binding/owner-approved image was verified; do not claim shell execution is live. |
| `SessionStore` | Plain DO storing sessions, OAuth/broker tokens, channel identity mappings and audit-related data | **Replace with Worker session/identity service and D1 repositories.** Encrypt sensitive persisted token material; keep encryption keys in secret/KMS bindings. | No unique DO primitive identified. D1 transactional/tenant-scoped records and Worker secret management replace DO SQLite. Define migration, rollback, revocation and retention before cutover. |
| `OptionsScannerMCP` | Paid options-scanner MCP server using `McpAgent`, x402 and orchestrator audit/run paths | **Replace with a stateless Worker-hosted MCP route/service and shared payment/policy adapters.** | No per-MCP DO primitive identified. The actual class is `OptionsScannerMCP extends McpAgent<Env>`; the issue's “MCPAgent” is assessed as this resident MCP server, not a separate class of that name. |

**No data migration is implied by this table.** Each replacement requires a separately approved implementation slice, data inventory, idempotent migration, negative isolation tests, rollback/retention plan, and a point-in-time proof that no consumer still depends on the old DO.

### 5.3 Workflow disposition

| Workflow | Target status | What belongs in the Workflow | What remains in Worker/D1 |
|---|---|---|---|
| `TradingTradeWorkflow` | Keep | Approval wait, durable execution stages, retries and final outcome | Risk rules, authorization, order construction, provider adapters and ledger. |
| `ScreenerScreenWorkflow` | Keep | Feed/gather/analyze/store/deliver stage coordination, recovery and progress | Screening calculations, provider access, persistence and delivery policy. |
| `PaymentWorkflow` | Keep | Per-run payment gate, durable payment state transitions and compensation boundary | Entitlements, charge authorization, ledger writes, idempotency and exact payment adapter. |
| `CrossDomainSagaWorkflow` | Keep | Cross-domain child coordination, waits, compensation and journey completion | Each domain's deterministic decision and transaction rules; D1 is business truth. |
| `JobPipelineWorkflow` | Keep | Configured stage graph progression, retry/resume and durable run coordination | Stage implementation, validation, tenant policy and durable records. |

Use Workflows only where durable orchestration adds value: waiting, retry/resume, compensation, multi-stage execution, or sustained execution beyond one request. Keep low-latency reads, short bounded mutations, pure calculations, and ordinary provider adapters in Worker services. Do not hide business logic inside generic workflow callbacks.

### 5.4 Dimension-specific architecture views

These are independent architecture views, not separate deployables. Cross-view contracts are explicit: product journeys call application services through channel contracts; application services use data and integration ports; security/privacy rules apply at every trust boundary; operations and telemetry span every runtime. Cohesion is within a business capability; coupling across capabilities is through versioned contracts, persisted identifiers, and asynchronous events rather than shared resident state.

#### 5.4.1 Presentation and channels

**Boundary:** React/web UX renders accessible state and captures intent; chat, webhooks, voice, WebSocket, Slack, MCP/A2A, and HTTP are channel adapters. Adapters authenticate/verify ingress, normalize typed requests, enforce size/rate/deadline limits, and pass commands to the Worker application layer. They do not hold business policy, authoritative session state, payment/trading authority, or independent agent memory. Webhooks additionally require signature validation, replay protection, idempotency, and explicit acknowledgement behavior; voice-provider state and transcripts follow consent and retention rules.

**Platform and quality:** Cloudflare static assets and Worker routes are the default ingress; a DO is conditional for WebSocket hibernation only. UI accessibility, usability, latency, channel parity, confidentiality, and failure transparency are acceptance scenarios. Reuse the repository's existing UI primitives and React dependencies; evaluate `axe-core` as an optional automated accessibility test aid, not a substitute for keyboard/screen-reader review or WCAG conformance evidence.

#### 5.4.2 Business and product architecture

**Boundary:** Map each product journey and entitlement to a business capability, application use case, versioned contract, D1 data owner, platform dependency, evaluation, support owner, and runbook. Product capability boundaries should follow value and ownership, not the current DO class tree. Feature flags govern rollout and kill switches, not authorization.

**Platform and quality:** React, Worker APIs, D1, existing feature-flag binding, Workflows, and R2 support the mapped capabilities. Product discoverability, relevance, convenience, effectiveness, and affordability are measured against customer and owner needs. Use existing schemas/contracts and capability inventory where they fit; do not add a separate product-catalog service without a proven ownership or discovery gap.

#### 5.4.3 Application and domain architecture

**Boundary:** Keep a cohesive modular monolith at the Worker application boundary: channel controllers call use-case services; use cases call domain policy and narrow persistence/provider ports; adapters own Cloudflare and vendor SDK details. Synchronous execution is bounded and returns either a complete result or a durable run reference. Workflows coordinate long-lived cases without becoming a second domain layer.

**Platform and quality:** Worker modules, D1, Queue, Workflow, and R2 are selected per use case. Cohesion, correctness, idempotency, debuggability, testability, and evolvability are protected by module/import boundaries, contract tests, failure-injection tests, and explicit budgets. Reuse existing TypeScript, Hono/Zod, Drizzle, and Vitest capabilities when present and supported; do not introduce a second router, ORM, validation framework, or dependency-injection container. The owning docs are the [API model and stack](../domains/application/api-model-stack.md) (one schema, one door, one docs page), the [API adapter contract](../domains/application/api-adapter-contract.md), the [API/MCP](../domains/application/api-mcp.md) view, and the [supraway](../../supra/supraway.md) for building APIs, MCPs, services, and routes.

#### 5.4.4 Agentic architecture

**Boundary:** Channel ingress establishes identity and intent. A thin PortThink/model adapter performs bounded reasoning and proposes typed actions. Worker services independently validate authorization, policy, entitlement, data, risk, approval, and idempotency before effects. D1 owns durable tasks, run references, context links, checkpoints, action proposals, approvals, outcomes, and audit; Workflows own wait/retry/resume. Model output never grants authority or self-approves an action.

**Platform and quality:** Use the existing agent runtime/model binding only after SDK capabilities are proven; use D1/Worker/Workflow for state and action execution. Bound autonomy, tool loops, tokens, CPU, provider calls, and deadlines from externalized policy. Measure correctness, safety, fidelity, relevance, accountability, and recoverability with independent evaluations and adversarial tests. Do not add a competing agent framework or persistent agent store.

#### 5.4.5 Data architecture

**Boundary:** D1 is the default authoritative store for structured business, identity, product, schedule, task/run, approval, payment, audit, and artifact metadata. R2 holds binary/object content. AI Search/Vectorize are access-controlled, rebuildable projections. Queue messages and Workflow journals support delivery/orchestration, not business truth. DO storage is an exception only for a documented DO-specific primitive, with export, retention, tenant, recovery, and retirement controls.

**Platform and quality:** Use D1 transactions/indexes and measured query/transaction budgets; use R2 lifecycle policies and derived-index deletion/rebuild. Data quality includes accuracy, precision, consistency, integrity, lineage, timeliness, durability, and deletion completeness. Validate each through domain constraints, reconciliation, concurrency tests, restore drills, and privacy lifecycle evidence; do not introduce another production database to avoid D1 design work.

#### 5.4.6 Integration architecture

**Boundary:** Each broker, market-data, payment, email, identity, browser, MCP/A2A, and messaging connection is an adapter behind a domain-owned port. Version contracts; classify retryable/permanent outcomes; set timeouts, quotas, circuit/degradation behavior, idempotency and redaction at the adapter. Keep vendor schemas and credentials out of domain policy. Do not equate an implemented client with an enabled or licensed production integration.

**Platform and quality:** Worker outbound HTTPS/service bindings, Queue, Workflow, secrets, and provider-specific contracts are the integration substrate. Interoperability, compatibility, interchangeability, fidelity, failure transparency, and auditability require contract/conformance tests and provider-specific operational evidence. Reuse existing adapters and open standards; no additional integration framework is recommended absent a demonstrated gap.

#### 5.4.7 Security and identity architecture

**Boundary:** Authenticate at channel ingress and authorize again at data/action boundaries. Resolve tenant/subject/capability from trusted context, fail closed, scope credentials narrowly, validate webhook signatures/replay, and require explicit approval for high-impact actions. Use one identity/authorization decision path; agent reasoning is untrusted input. Audit records are append-oriented, access-controlled, and separate from ordinary diagnostic logs.

**Platform and quality:** Worker middleware/services, D1 repositories, secret bindings, and platform edge controls implement the boundary. Confidentiality, integrity, availability, safety, securability, accountability, and vulnerability reduction require threat models, abuse cases, negative isolation tests, key-rotation/revocation tests, and dependency review. Reuse existing IAAA/PDP/audit modules; evaluate OPA only if policy complexity demonstrates a gap and a Worker-compatible, bounded evaluation can be proven. Do not add a parallel auth framework or policy authority.

#### 5.4.8 Privacy and information lifecycle

**Boundary:** Every data domain declares purpose, classification, minimization, tenant scope, retention, access, export, correction, erasure, legal hold, and downstream projection behavior. Keep only the context required for a task; separate source records from derived indexes and telemetry. Data deletion and subject export must propagate across D1, R2, AI Search/Vectorize, queues, backups, and eligible observability data according to approved policy.

**Platform and quality:** D1/R2 lifecycle, index rebuild/delete jobs, and redacted telemetry form the implementation boundary. Privacy, confidentiality, transparency, traceability, accuracy, and accountability are demonstrated by a data catalog, retention/deletion tests, access review, and auditable execution evidence. Jurisdiction and legal basis remain counsel/privacy-owner decisions; this ADD does not claim legal compliance.

#### 5.4.9 Network and edge architecture

**Boundary:** Public ingress terminates at the governed Worker/API and channel routes. No public direct DO interface is assumed. Outbound calls use provider adapters with destination policy, TLS, timeout, response-size, redirect, DNS/SSRF, and retry controls. WebSocket origins, webhook signatures, CORS, rate limits, and service-binding trust are path-specific and deny by default where identity/policy is absent.

**Platform and quality:** Cloudflare edge, Workers, service bindings, and HTTPS/WebSocket provide transport. Availability, responsiveness, confidentiality, interoperability, failure isolation, and predictability require deployed-route/DNS checks, egress/SSRF tests, origin tests, rate-limit evidence, and dependency-failure exercises. Network controls are not presumed complete because a Worker is edge-hosted.

#### 5.4.10 Infrastructure architecture

**Boundary:** Versioned Wrangler/IaC configuration declares environments, bindings, migrations, limits, routes, secrets, telemetry exporters, and rollout controls. Build once and promote artifacts with environment-specific configuration; never silently substitute a missing production capability. Changes to bindings, migrations, schedules, queues, and secrets have owners, rollback/forward-recovery plans, and evidence.

**Platform and quality:** Cloudflare Workers, D1, R2, Queues, Workflows, Cron, AI/search bindings, and CI are the evidenced platform; actual environment readiness must be separately verified. Deployability, installability, reproducibility, affordability, stability, and recoverability need clean-build/deploy evidence, migration checks, config validation, restore/rollback drills, and cost/resource measurements.

#### 5.4.11 Platform architecture

**Boundary:** Platform capabilities are consumed behind typed ports and capability-specific adapters. Cloudflare-specific bindings remain at the composition/deployment edge; domain contracts must not pretend that platform services are interchangeable when semantics differ. D1 remains authoritative; Workflows/Queues handle durability and backpressure; DOs require an approved primitive exception; R2 handles object content.

**Platform and quality:** Prefer the current Cloudflare platform because it is the observed target, not because portability is assumed. Test portable domain logic separately from Cloudflare adapters. Portability, compatibility, composability, distributability, elasticity, and scalability are evaluated capability-by-capability through conformance tests and load/capacity evidence, not by claiming cloud equivalence.

#### 5.4.12 Workflow and event architecture

**Boundary:** Requests and Cron create bounded, idempotent commands; queues decouple dispatch and enforce backpressure; Workflows own long-running waits, retries, compensation, and recovery; Worker services own deterministic steps; D1 records business outcomes. Events are versioned facts/commands with identifiers and tenant context, not copies of mutable authoritative state.

**Platform and quality:** Use the five existing Workflows and three Queue/DLQ pairs before proposing new systems. Reliability, durability, ordering where required, repeatability, reproducibility, timeliness, recoverability, and fault tolerance are tested with duplicate delivery, interruption, poison messages, replay authorization, bounded retry, and compensation scenarios. No FOSS orchestration replacement is recommended while hosted Cloudflare Workflows is the required runtime; compare alternatives only if a validated portability or capability gap warrants it.

#### 5.4.13 Observability and cross-cutting aspects (AOP/OTel)

**Boundary:** One correlation context links request, user/tenant-safe identifiers, task/run, Queue, Workflow, provider, and terminal outcome. Apply cross-cutting concerns at composition boundaries: structured/redacted logging, metrics, tracing, coded errors/outcomes, externalized configuration, authorization, idempotency, and transaction boundaries. Keep audit evidence distinct from diagnostic telemetry; apply retention and cardinality controls.

**Platform and quality:** Reuse the existing OTel dependencies, structured logger, outcome catalog/aspects, and Analytics Engine where configured; verify actual OTLP export and downstream alerting. Observability, analyzability, inspectability, debuggability, failure transparency, and operability require end-to-end trace tests, dashboard/alert checks, redaction tests, and runbook exercises. An OTel Collector is an optional FOSS export gateway outside the Worker runtime if a measured routing/processing gap exists; it must not duplicate the existing logger or replace the audit funnel. The owning docs are [OBSERVABILITY](../domains/observability/observability.md) and the [Grafana Cloud OTLP](../domains/observability/grafana-cloud-otlp-5164.md) setup; the AOP implementation is the [cross-cutting aspects](../domains/code/14-cross-cutting-aspects.md) inventory.

#### 5.4.14 Operational architecture

**Boundary:** Every service/capability has an accountable owner, support boundary, SLI/SLO proposal, runbook, alert route, incident/problem/change process, access model, replay/reconciliation procedure, backup/restore test, and retirement plan. Operators use bounded, audited controls; destructive or externally consequential actions require explicit authorization. On-call and automation must expose stuck work and terminal outcomes.

**Platform and quality:** GitHub CI/CD, Worker control-plane routes, D1, Queues/DLQs, Workflows, telemetry, and operational documentation are the control surface. Administrability, manageability, operability, serviceability, repairability, autonomy, proactivity, and self-sustainability require ownership, drills, actionable alerts, least privilege, and measured toil/recovery. ITIL/COBIT/SRE are governance lenses, not claims of deployed process maturity.

#### 5.4.15 Compliance and assurance architecture

**Boundary:** Maintain a control/evidence register mapping applicable obligations to data, processing purpose, owner, system boundary, test/control, evidence location, exception, and review date. Determine legal/regulatory scope with counsel and accountable control owners. Separate control design, operating evidence, and independent assurance; do not infer compliance from packages, standards references, or passing tests alone.

**Platform and quality:** D1/R2/identity/audit, CI, security testing, telemetry, and documented approvals provide evidence inputs. Standards compliance, provability, transparency, accountability, confidentiality, and traceability need owner-approved applicability, control tests, evidence retention, exception management, and review. NIST/OWASP/WCAG/ISO/COBIT references are lenses unless formally adopted and scoped.

#### 5.4.16 Open-source and supply-chain architecture

**Boundary:** Reuse a working repository capability before introducing a new FOSS component. For each dependency, verify OSI-approved license and transitive terms, maintenance/security posture, Workers compatibility, bundle/CPU/memory impact, data egress, SBOM/provenance, update path, and accountable owner. FOSS is not automatically safer, cheaper, or suitable; hosted Cloudflare platform services remain proprietary dependencies and must be recorded as such.

**Recommendations (candidates, not adoptions):** continue existing TypeScript/React/Zod/Drizzle/Vitest/OTel and route/logger/outcome capabilities where they satisfy the need; evaluate [`axe-core`](https://github.com/dequelabs/axe-core) for automated accessibility checks; evaluate [`Syft`](https://github.com/anchore/syft) for SBOM generation and [`OSV-Scanner`](https://github.com/google/osv-scanner) for known-vulnerability checks in CI; consider [`Open Policy Agent`](https://www.openpolicyagent.org/) only behind the existing authorization decision point if policy complexity proves that need; consider the [OpenTelemetry Collector](https://github.com/open-telemetry/opentelemetry-collector) only as an external OTLP gateway if an export/processing gap is measured. These candidates are independently proposed from inspected source/configuration and the stated constraints, not inherited from prior ADR/survey recommendations. They require an issue-scoped fit/license/security/runtime review and are not instructions to add dependencies now. Do not add a second logger, auth framework, ORM, database, agent framework, scheduler, or message broker. Confirm exact current license and project maintenance at adoption; this ADD is not a license audit.

#### 5.4.17 Code architecture and engineering quality

**Boundary:** Keep domain code cohesive and deterministic; use SOLID/GRASP selectively, explicit ports, narrow interfaces, versioned schemas, a composition root, and tests at module/contract/integration boundaries. Platform APIs are isolated in adapters. Avoid broad shared utilities, cyclic dependencies, layer bypasses, and one-class-per-capability DOs without a runtime reason.

**Platform and quality:** TypeScript, existing test/build tooling, Worker/workerd tests, CI, and repository import conventions provide enforcement. Modularity, simplicity, understandability, analyzability, debuggability, maintainability, modifiability, reusability, orthogonality, testability, and reproducibility are evidenced by dependency-boundary checks, focused tests, reproducible builds, and reviewable changes. FOSS additions must pass section 5.4.16. The operational home for code standards is [docs/architecture/domains/code/](../domains/code/README.md) (01–15 + README); the design bar is [12-design-principles](../domains/code/12-design-principles.md) (SOLID, GRASP, GoF, 15-factor) and the AOP inventory is [14-cross-cutting-aspects](../domains/code/14-cross-cutting-aspects.md).

#### 5.4.18 Sustainability and resource efficiency

**Boundary:** Bound CPU, memory, payload, fan-out, retries, retention, egress, model/tool calls, and idle residency per workload class; prefer asynchronous execution for long work and keep derived data rebuildable. Include operational labor, provider charges, storage growth, and migration/retirement cost in lifecycle decisions. Do not optimize one workload by creating an unbounded load on D1, queues, or external providers.

**Platform and quality:** Worker resource ceilings, D1/R2/Queue/Workflow consumption, AI/provider usage, and OTel cost/resource metrics inform decisions. Efficiency, affordability, sustainability, self-sustainability, scalability, elasticity, and effectiveness require measured resource baselines, quotas, retention policies, and owner-approved budgets; no carbon or cost improvement is claimed without comparable data.

#### 5.4.19 Quality attributes and guarantees

**Boundary:** Section 10.6 inventories every quality attribute in the user's reference and maps groups to architecture views and evidence. A guarantee is made only when a stakeholder scenario has an owner, measurable acceptance threshold, test/operational control, and evidence. The Wikipedia list is a broad, explicitly maintenance-flagged inventory, not a normative standard or a requirement that every attribute be maximized.

**Platform and quality:** Use section 10.3 scenarios, the section 10.6 attribute map, and owner-approved risk/priority decisions. Some characteristics conflict (for example confidentiality vs. convenience, portability vs. platform-specific performance, consistency vs. availability, and robustness vs. cost); resolve through explicit scenarios and trade-offs, not blanket claims of “fully secure,” “fully scalable,” or simultaneous maximum quality.

## 6. Data architecture and placement rules

### 6.1 System-of-record policy

| Data class | Canonical location | Rules |
|---|---|---|
| Identity, memberships, sessions, channel mappings, encrypted OAuth/provider credentials | D1; encryption keys in platform secrets or managed KMS | Enforce tenant and subject scoping in repository contracts. Never persist plaintext credentials or put key material in D1. Token refresh/revocation is an explicit lifecycle. |
| Tasks, agent runs, schedules, job definitions, run outcomes, workflow references, approvals, payment/usage ledgers, audit and operational control records | D1 | Use transactional constraints, tenant keys, idempotency keys, versioning and retention. Keep source records authoritative. |
| Reports, PDFs, exported files and other large binary content | R2 | D1 stores owner, tenant, type, content hash, object key, lifecycle/retention and access metadata. Apply least-privilege and deletion propagation. |
| Search, retrieval, embeddings and document indexes | AI Search / Vectorize as derived indexes | Rebuild from authorized source records; scope retrieval by tenant/policy; deletion from source must trigger projection deletion/rebuild. Not a system of record. |
| Request-local scratch values, model prompt assembly, ephemeral connection data | Worker memory or minimal runtime-owned DO state | No durability or correctness dependency on process memory. Discard safely on isolate restart. |
| Durable orchestration resume journal | Cloudflare Workflow managed runtime | Keep only execution mechanics there; business state, outputs, approvals and audit are persisted in D1. |
| Logs/metrics/traces | OTel/exporter and Analytics Engine where configured | Redact secrets and minimize personal data; telemetry is not a substitute for audit or business records. |

**DO data exception:** application data may stay in DO storage only when an owner-approved, measured requirement depends on a DO-specific primitive such as atomic per-object serialization or hibernated WebSocket session state and cannot be met with D1/Workflow/Queue. The exception must be narrowly scoped, non-authoritative where possible, tenant-safe, documented with retention and export/deletion behavior, and reviewed for retirement. Current inventory does not establish that general application records require DO storage.

### 6.2 D1 transition safeguards

Before any store migration, the implementation plan must:

1. Inventory each read/write site, schema, retention class, tenant key, sensitive field, downstream consumer, and external recovery dependency.
2. Define D1 indexes, unique/idempotency constraints, transaction boundary, query budget, migration ordering, concurrency, and backup/restore behavior.
3. Encrypt sensitive tokens before persistence and separate key rotation/revocation from record migration.
4. Migrate with a replayable, verifiable path; compare counts/hashes and owner-visible behavior before cutover. Avoid unbounded dual writes and specify one authority at every phase.
5. Test tenant isolation, concurrent updates, duplicate events, partial failures, retries, export/erasure and rollback. Keep the old source until the owner-approved retention/rollback window closes.
6. Load-test the target D1 path using representative access patterns before retiring DO persistence. D1-first is not permission to move unbounded synchronous scans into a request.

## 7. Cloudflare and SupraHub platform capability maps

| Platform capability | Current binding/evidence | Target use | Boundary / caution |
|---|---|---|---|
| Workers | `src/server.ts`, `wrangler.jsonc`, routes and services | All ingress, deterministic domain/application logic, policy enforcement, persistence adapters and bounded synchronous work | Default compute; externalize workload limits and use async path for work that exceeds them. |
| Durable Objects | 14 configured classes | Thin reasoning/runtime adapter or conditional hibernated WebSocket hub only | No default application data store, scheduler, service layer, or resident workflow. Require a written exception and exit condition. |
| D1 | `AGENT_DB` → `agentdb` | Authoritative structured business and agent/task data | Define per-query/transaction/concurrency budgets; use indexes and async offload, not unlimited request work. |
| Workflows | Five configured bindings/classes | Durable multi-stage process, waits, retries, resume and compensation | D1 owns business truth. Workflow state is platform-managed orchestration state. |
| Queues + DLQs | Three event/job queues and three DLQs | Backpressure, independent dispatch, fan-out and retry isolation | Version messages, deduplicate, bound retries, monitor poison messages and provide authorized replay. |
| R2 | `REPORTS_BUCKET` → `iros` | Binary report/artifact content | D1 metadata and authorization remain authoritative. Ensure lifecycle and privacy deletion alignment. |
| Workers AI | `AI` binding | Model inference through a model/provider port | Model output is untrusted proposal data; version prompts/models and record evaluation/reference metadata. |
| Browser Rendering | `BROWSER` binding | Headless browsing behind a bounded, policy-aware adapter | Guard against SSRF, unsafe navigation, excessive page work and sensitive data exposure. |
| AI Search | `AI_SEARCH` namespace `default` | Derived document/search projection | Tenant filtering and deletion propagation; not an authoritative store. |
| Vectorize | `VECTOR_MEMORY` binding | Derived vector retrieval where justified | Version embeddings, scope by access policy, rebuild/delete from canonical source. |
| Feature flags | `FLAGS` binding | Controlled exposure/kill switches | Externalize flag definitions and defaults; fail behavior must be explicit and observable. |
| Analytics Engine | `OBSERVABILITY` dataset | Operational/event measures where configured | Avoid sensitive payloads and high-cardinality uncontrolled dimensions; do not call it a canonical ledger. |
| Email | `EMAIL` binding | Outbound notification adapter | Idempotent notification events and delivery outcome records in D1/Workflow. |
| Cron | `wrangler.jsonc` trigger(s) | Small periodic dispatcher/maintenance entrypoint | Query due D1 work in bounded batches; enqueue/launch durable runs. Avoid a logic-heavy cron loop. |
| Worker/WebSocket | `src/api/wsRoutes.ts`, ticker route/agent | Interactive channels and live quote delivery | Use DO only if hibernation/per-hub serialization is a verified requirement; business state stays in D1. |
| Secrets/configuration | Wrangler/environment configuration and existing secret accessors | Credentials and environment-specific operational settings | No committed secrets; secrets are not D1 plaintext. Configuration/defaults must be externalized and validated. |

### 7.1 Logical, ownership, and runtime boundaries

The three maps are orthogonal:

- **SupraLab** is the company and **SupraHub** is its product/capability boundary; SupraHub is not an extra capability or runtime executor.
- **SupraStack** is the federated executive/domain platform and accountability axis described in [`hubs/README.md`](../../supra/hubs/README.md).
- **Cloudflare** is the currently observed deployment/platform substrate. Workers, D1, R2, Queues, Workflows, and conditional DO primitives realize capabilities; they are not themselves the SupraStack organization.

The fifteen names and non-edges below follow [`supralab.md`](../../supra/supralab.md); owner/platform labels follow `hubs/README.md` and the currently proposed capability map in `config/brand.json`. This ADD uses those files because the user explicitly requested the crosswalk. It does not treat their support labels as independent runtime verification or silently adopt unrelated architectural decisions.

**Execution invariant:** SupraFlo is the one logical executor for durable jobs. SupraTik decides when to dispatch; SupraQue carries event signals; neither executes jobs. SupraExe is a domain capability that performs broker-order side effects as an authorized step within a SupraFlo run—it is not a second job/workflow engine. A target implementation uses the shared JobPipelineControl/stage model with Cloudflare Workflows as the durable R2 host and Worker services for deterministic stage logic; current configured Workflow classes must converge on shared execution semantics rather than becoming separate engines. R1/DO residency is not the target default.

### 7.2 SupraHub capability-to-runtime and owner crosswalk

“Documented support” is copied from `supralab.md` §4 and `config/brand.json`; it describes repository documentation/UI state only. It is not a production-readiness assertion. Platform/owner assignments are proposed mappings, not approved delegation of authority.

| SupraHub capability | SupraStack platform / proposed owner | Current product surface | Cloudflare / application placement | Documented support and boundary |
|---|---|---|---|---|
| **SupraFlo** — durable workflow execution | Technology platform / CTO; shared Generic workflow capability (#3700) | Workflows | `JobPipelineControl` + common stage runner; Cloudflare Workflows as durable host; Worker services implement domain steps; D1 owns business records and run ledger. | **Available** in `supralab.md`; validate current end-to-end residency. The only job executor; not a business-rule owner. |
| **SupraTik** — temporal scheduling | Operations platform / COO | Schedules | Schedule definitions/leases in D1; bounded Worker Cron claims and dispatches to SupraFlo; Queue may carry dispatch. | **Available**; validate missed-fire/recovery behavior. Decides when; the existing ScheduledAgent/DO mechanism is replaceable, not the scheduling capability. |
| **SupraQue** — events, queues, DLQs | Technology platform / CTO | No dedicated surface | Cloudflare Queues/DLQs with versioned contracts, bounded retries and authorized replay; consumers start SupraFlo runs or deliver events. | **Partial**; carries signals only and never executes. |
| **SupraTap** — data ingestion and access | Data & knowledge platform / CDO | DataHub | Worker provider adapters; Queue for decoupled ingest; D1 for structured canonical records and R2 for larger/raw artifacts; indexes are derived. | **Partial**; point-in-time feature store is documented as incomplete. Does not evaluate strategies. |
| **SupraBox** — research and hypotheses | Research platform / Chief Research Officer | Research | Worker research services and bounded reasoning; Workflow for durable research; D1 metadata and R2 research artifacts. | **Partial**; isolated sandbox is documented as unavailable. Does not authorize capital or orders. |
| **SupraSim** — strategy evaluation/simulation | Research platform / Chief Research Officer with CIO | Options Screener | Bounded Worker computation; Workflow for long simulations; D1 run/results metadata and R2 artifacts. Independent evaluation is SupraAud. | **Partial**; tick-level market replay is documented as unavailable. Does not allocate or execute capital. |
| **SupraKno** — reports, search, institutional memory | Data & knowledge platform / CDO | Docs & Reports; Search | Worker retrieval/document services; D1 metadata and access policy; R2 content; AI Search/Vectorize are rebuildable projections. | **Partial**; unified knowledge graph is documented as incomplete. Does not judge performance. |
| **SupraAud** — performance evaluation/alpha-decay audit | Risk platform / CRO and independent Chief Quality/Evaluation function | Track Record; Audit & Vault | Independent evaluator and protected test inputs; D1 verdict/provenance records; OTel supplies operational signals, not investment truth. | **Partial**; continuous alpha-decay auditing is documented as incomplete. Judges; does not allocate capital or execute. |
| **SupraSyn** — tool/code synthesis | AI, agent & improvement platform / CAIO with CTO, CISO, and independent evaluator gates | No dedicated surface | **No production runtime capability proposed.** Candidate generation may occur only in an isolated, authorized build/test pipeline with review, signing, staged promotion, rollback, and no secret access. | **Not available** as a controlled capability. No prompt-driven production self-modification or privilege creation. |
| **SupraExe** — broker order execution | Operations/trading platform / COO; CIO mandate plus CRO/Compliance controls | Fast Order Ticket; Autopilot | Worker broker adapter and deterministic command validation; SupraFlo/Workflow coordinates approval and lifecycle; D1 records orders/fills/reconciliation. | **Partial**, documented as paper-first. Does not size positions or set risk limits; live authority remains separately controlled. |
| **SupraCap** — capital and position allocation | Investment platform / CIO; CFO supports corporate-finance context | Portfolio & Holdings | Deterministic Worker allocation service; D1 portfolio/position/allocation records; explicit versioned mandate and limit inputs. | **Partial**; dynamic multi-strategy allocation is documented as incomplete. Allocates; does not place orders or conflate corporate cash with trading capital. |
| **SupraPre** — risk limits and safety invariants | Risk platform / CRO | Autopilot | Deterministic Worker guard at pre-execution and relevant real-time boundaries; D1 versioned limits/refusals and auditable outcomes. | **Partial**; full deterministic risk engine is documented as incomplete. Enforces hard safety invariants; not a discretionary trading-policy engine and cannot be bypassed by an agent. |
| **SupraLin** — ledger, audit, lineage, observability | Data & knowledge platform / CDO for lineage; CRO/audit for independent evidence | Run Ledger; Audit & Vault; Observability | D1 business/run/audit/lineage records; OTel traces/metrics/logs and Analytics Engine where configured; correlated identifiers across all capabilities. | **Partial**; end-to-end lineage is documented as incomplete. Observes and records; never executes or substitutes telemetry for audit. |
| **SupraSec** — identity, access, policy, trust | Security & trust platform / CISO | SecurityHub | Shared Worker identity/policy enforcement across every channel, service, workflow, queue replay and data access; D1 for non-secret policy state, secret bindings for key material. | **Partial**; threat detection/containment is documented as incomplete. Guards every capability; security controls cannot be overridden by business or agent output. |
| **SupraExp** — the UX platform (Experience) | Experience platform / CPO | UX platform (GUI, Chat, Voice, Notifications) | Standalone UX Worker (#6946, in progress); today the client bundle is served from the single Worker via ASSETS with session injection for `/` and `/index.html`. | **Partial** in `supralab.md` (#6947); standalone deployment is documented as in progress. Renders and gathers; executes nothing. |

### 7.3 SupraStack ownership map from `hubs/README.md`

Logical platforms may share deployments and runtime components. Owners below govern outcomes and reserved decisions; they do not imply that each role has an agent, separate service, or currently staffed function. The source document's framework assignments remain recommendations, not automatically adopted controls.

| Platform / role in `hubs/README.md` | SupraHub and architecture mapping | Reserved boundary / assurance |
|---|---|---|
| CEO — organization and strategy | Enterprise objectives, strategy map, portfolio dependencies across all capabilities | Reserved organizational decisions stay with authorized humans; no runtime agent grants itself authority. |
| CBO — business architecture and commercial | Commercialization, business model, partnerships, revenue and market-facing capabilities; no dedicated SupraHub capability today | Commercial value does not approve data use, investment risk, security exceptions, or live trading. |
| CPO — product and experience | Product journeys, entitlements, UX and surfaces across the capability map | Owns product outcomes/release acceptance; Worker authorization remains independent. |
| COO — operations and service delivery | SupraTik; SupraExe operational execution/reconciliation; runbooks, service ownership, queue/workflow operations | Runs approved processes; does not replace CIO investment mandate, CRO risk independence, or CISO authority. |
| CTO — technology and engineering | Shared SupraFlo engine (#3700), SupraQue, Workers/Workflow/D1/R2 adapters, CI/CD and technical controls | Owns shared runtime engineering; domain services keep business rules and records under domain ownership. |
| CDO — data and knowledge | SupraTap, SupraKno, SupraLin lineage; data contracts, canonical stores, quality and lifecycle | Owns data definitions/lineage, not independent investment-risk verdicts or authorization. |
| CAIO — AI, agent and improvement | Agent/model lifecycle, bounded reasoning, evaluations, and proposed SupraSyn | Candidate generation is separate from independent validation and production promotion. |
| CFO — finance and capital | Corporate finance, cost attribution, budgeting, accounting controls; supports SupraCap financial context | Corporate cash/accounting is not trading capital allocation, portfolio policy, or broker custody. |
| CLO — legal and obligations | Legal interpretation, contracts, preservation, obligation register across SupraSec/SupraExe/SupraCap/SupraPre/SupraLin | Qualified human/legal review remains necessary; no agent makes legal determinations. |
| CIO — investment and portfolio | Mandates, portfolio construction and SupraCap allocation; works with SupraSim and SupraExe | Investment proposals and allocation remain within approved mandate and independent CRO controls. |
| CRO — enterprise/investment/model risk | SupraPre hard risk invariants and independent risk challenge; partners with SupraAud | Independent challenge cannot be controlled by the builder or overruled by the agent being evaluated. |
| CISO — security and trust | SupraSec and cross-cutting identity, security, threat, response, and secure SDLC controls | Security findings and stop conditions are protected from release/autonomy pressure. |
| CCO — compliance and market integrity | Applicability/control register and monitoring spanning SupraExe, SupraCap, SupraPre, SupraLin, and SupraSec | Legal applicability and recordkeeping are owner/counsel decisions; no dedicated SupraHub capability is invented. |
| Chief Research Officer / Chief Scientist | SupraBox and SupraSim research, hypotheses, reproducibility and experiment history | Research produces evidence; final strategy validation and live authorization remain independent. |
| Chief Quality / Evaluation Officer | Independent SupraAud evaluation, protected acceptance suites and quality evidence | Candidate builders do not define or alter final passing criteria. |
| Chief People / Workforce Officer | Human-agent handoffs, reviewer capacity, competency, training and change management across all channels | Employment and workforce decisions remain with authorized humans; this is an operating-model concern, not a new runtime service. |

### 7.4 Architecture-dimension crosswalk to SupraHub and SupraStack

This table ties each independently documented view in section 5.4 to the Supra capability boundary and accountable platform. The hub and capability definition is [SupraHub](../../supra/suprahub.md). Cross-cutting capabilities intentionally recur: SupraSec guards all; SupraLin observes/records all; SupraAud independently evaluates relevant outcomes; SupraFlo executes durable jobs.

| Architecture view | SupraHub alignment | SupraStack alignment | Cloudflare / application realization |
|---|---|---|---|
| Presentation and channels | SupraFlo entry surfaces; SupraTik schedule UI; SupraSec guards; SupraLin records | CPO product/experience; COO operations; CTO channel/runtime | Static assets, Worker routes/webhooks/voice/MCP/A2A/WebSocket, D1 task/approval state; DO only for proven connection primitive. |
| Business and product | Product journeys span capabilities; no capability is a product by itself | CEO strategy; CBO commercial; CPO product | Product/capability contracts, entitlements and feature flags; Worker APIs and D1 records. |
| Application and domain | Capability use cases execute as bounded Worker steps under SupraFlo when durable | CTO shared application/runtime; each domain owner governs rules | Worker modules/ports; Workflow host; D1; Queue; R2. |
| Agentic | SupraBox/SupraSim reasoning; SupraSyn only after governance; SupraAud evaluates; SupraSec guards | CAIO shared agent lifecycle plus domain owners | Thin model/PortThink adapter; Worker policy/actions; D1 task state; Workflow lifecycle. |
| Data | SupraTap, SupraKno, SupraLin lineage | CDO | D1 authority, R2 artifacts, derived AI Search/Vectorize; controlled migration from DO SQLite. |
| Integration | SupraTap providers, SupraExe broker, SupraKno retrieval, SupraSec identity and all other adapters | CTO integration/runtime; CDO data contracts; domain owners own provider semantics | Worker ports/adapters, HTTPS/service bindings, Queue/Workflow for durable delivery, secrets. |
| Security and identity | SupraSec everywhere; SupraPre guards trading invariants | CISO with CRO for independent risk | Worker identity/policy checks, D1 memberships/non-secret policies, secrets, audit and negative tests. |
| Privacy and lifecycle | SupraTap/SupraKno/SupraLin/SupraSec across data and evidence | CDO, CISO, CLO/privacy owner | D1/R2 lifecycle, index/queue deletion and redacted telemetry; owner-approved retention and export/erasure. |
| Network and edge | SupraSec policy across ingress/egress; SupraQue internal delivery | CTO and CISO | Cloudflare edge/Worker, outbound adapters, webhook validation, origin/SSRF/egress controls. |
| Infrastructure | SupraFlo/Tik/Que runtime dependencies and all capability bindings | CTO; COO for service readiness | Wrangler/config, Cloudflare deployment, migrations, secrets, CI/CD, limits, rollback and restore. |
| Platform | SupraHub capability boundary, not an infrastructure tier | CTO shared platform plus federated domain owners | Cloudflare services and platform adapters; capability-by-capability portability evidence. |
| Workflow and events | SupraFlo executes; SupraTik dispatches; SupraQue transports | CTO owns shared engine; COO owns schedule/service operation | One shared JobPipelineControl semantics; Cloudflare Workflows, Cron, Queues/DLQs, Worker stage services, D1 business outcomes. |
| Observability/AOP/OTel | SupraLin observes/records; SupraAud judges performance independently | CTO telemetry; CDO lineage; CRO/Chief Quality evaluation | OTel correlation, coded outcomes, structured redacted logs, metrics/traces; D1 audit distinct from Analytics Engine. |
| Operations | SupraTik/Flo/Que run services; SupraExe operational workflow; SupraLin evidence | COO service delivery with CTO platform support | Bounded dispatch/replay, dashboards, runbooks, alerts, incident/change/recovery controls. |
| Compliance and assurance | SupraSec/SupraPre/SupraLin/SupraAud supply controls/evidence; no synthetic compliance capability | CLO/CCO, CISO, CRO, Chief Quality | Applicability/control register, evidence retention, human approvals, negative tests and independent assurance. |
| Open-source and supply chain | SupraSyn is not available; FOSS dependencies support the shared runtime and domain capabilities | CTO/CISO/CAIO, with legal/license review | Reuse-first libraries and gated CI tools from section 5.4.16; no runtime capability is inferred from a FOSS package. |
| Code and engineering | All capabilities; SupraFlo has the shared execution contract; SupraSyn remains gated | CTO; CAIO for agent/tool lifecycle | Cohesive TypeScript modules, ports, contracts, tests, CI and reproducible builds. |
| Sustainability/resources | SupraFlo/Tik/Que dispatch and all compute/data capabilities | COO service efficiency; CTO runtime budgets; CFO cost attribution | Configured CPU/time/concurrency/retention budgets; measured D1/R2/Workflow/Queue/model/provider costs. |
| Quality and guarantees | Every capability owner; SupraAud independent evaluation; SupraLin evidence; SupraSec/SupraPre controls | Domain owners plus CRO/Chief Quality/CISO | Scenario-based acceptance and tests from sections 10.3/10.6; no blanket guarantee from mapping alone. |

**Coverage gaps visible in this crosswalk:** CBO commercial, CFO corporate-finance, CLO legal, CCO compliance, CPO product, CEO strategy, and workforce responsibilities are cross-cutting business/operating platforms, not missing SupraHub runtime capabilities. SupraSyn, sandbox research isolation, tick replay, continuous alpha-decay review, full dynamic allocation, complete risk engine, and end-to-end lineage remain documented capability gaps; no extra Supra name or platform is invented to hide them.

## 8. Fit/gap analysis

| Area | Evidence and current fit | Gap / risk and quality-attribute impact | Recommendation and transition direction | Dependency / validation |
|---|---|---|---|---|
| Request work boundaries | Worker entry and typed service modules exist; Workflow/Queue support exists. | No repository-wide measured per-request CPU/latency baseline or common workload budget is established by this document. Heavy synchronous work risks tail latency, errors and cost. | Define configurable per-route/per-step budgets; keep requests bounded; return run IDs and hand long work to Queue/Workflow. | Owner SLOs, runtime measurements, representative load tests. |
| Durable state ownership | D1 and R2 are bound; data layer contains both D1 and DO SQLite adapters; `SessionStore` directly uses DO SQL. | Multiple persistence authorities complicate recovery, privacy deletion, migration, and consistent tenant enforcement. | D1-first structured system of record; migrate one data class at a time with validation and rollback. | Schema census, credential/key lifecycle, D1 load/restore validation. |
| Agent DO footprint | Twelve PortThink agent classes are configured. | Several roles perform deterministic service, storage, scheduling, or integration work that does not require resident objects. Increases state, deployment, lifecycle and test complexity. | Retain only reasoning runtime and proven connection coordination; move deterministic work to Worker services and Workflows. | Verify SDK/runtime capabilities and per-agent consumers before binding retirement. |
| Session and credentials | `SessionStore` is configured and holds session/identity/broker-token responsibilities. | DO-specific durable state and sensitive credential lifecycle are coupled to a general-purpose actor. | Worker session service + D1 repositories; encrypted credentials; secret/KMS key boundary; explicit migration/rollback. | Security/privacy owner, encryption/key rotation, integration and revocation tests. |
| MCP paid scanner | `OptionsScannerMCP` is an `McpAgent` subclass and has x402 scanner logic. | Paid tool hosting is coupled to a resident DO and its audit/run state dependencies. | Stateless MCP Worker route/service using common x402/payment/policy adapters; D1 payment/audit records. | Verify canonical MCP ingress and x402 middleware/settlement contract. |
| Scheduling | `ScheduledAgent` has a DO alarm/heartbeat, while source also defines D1 unified schedule ports and Worker Cron. | Duplicate durable scheduling mechanisms risk overlapping ownership and difficult due-work recovery. | D1 schedule authority + bounded Cron dispatcher + Queue/Workflow execution; retain DO only with measured primitive requirement. | Reconcile consumers, leases, schedule semantics, missed-fire and migration behavior. |
| Workflow boundaries | Five Workflows and Queues/DLQs exist. | Workflow control logic and domain business logic can drift into long callbacks; operational contracts are not consolidated here. | Keep orchestration in Workflows; move rules to Worker; standardize idempotency, retries, compensation, limits and outcome records. | Per-workflow SLOs, load/concurrency tests, failure-injection. |
| Product/channel traceability | UI, API, MCP/A2A, Slack, WebSocket and voice-related source surfaces exist. | Current source inventory does not prove each journey is documented, enabled, secured and owned consistently. | Capability registry links product journey → contract → service → data → platform → owner/evaluation/runbook. | Product and channel owners validate live feature/entitlement inventory. |
| Sandbox isolation | `SandboxAgent` and `SandboxService` exist; source states execution is unavailable without a container; container binding is not active in inspected configuration. | A class registration may be confused with real isolated code execution. | Do not claim or expose execution as available until the separately isolated runtime, policy, resource limits and failure behavior are provisioned and verified. DO is not the sandbox. | Platform/security owner and threat-model/runtime proof. |
| Security and privacy | Dedicated security/privacy modules and routes exist; several stores and indexes hold user-related state. | This assessment does not prove complete tenant isolation, retention/deletion propagation, export coverage, or every channel's auth. | Apply identity/policy at every boundary; canonical D1 access policy; data lifecycle tests across D1/R2/indexes/telemetry. | Threat model, data classification and owner-approved retention/legal requirements. |
| Observability/AOP | OTel dependencies, structured logging, Analytics Engine, outcome and aspect modules exist. | Presence does not establish complete correlation, export, alerting, redaction, cardinality controls, or operator workflows. | Propagate trace/run/task IDs through Worker → Queue → Workflow → provider; standardize coded outcomes, redaction and alerts. | Verify configured exporter/destination, dashboards, alert ownership and retention. |
| Platform portability | Existing docs discuss containers/portability; source uses Cloudflare bindings and SDKs directly at some seams. | Deployment portability may be overstated if runtime-specific state, SDK or bindings leak into core modules. | Put platform dependencies behind ports; distinguish portable domain core from Cloudflare deployment adapters; test workerd/container paths only where supported. | Validate actual target runtime and avoid promising multi-cloud equivalence without conformance tests. |
| Architecture governance | Many architecture docs and standards exist; root ADD is a link container. | Guidance is distributed and some inventories conflict; recommendations could be mistaken for approved decisions. | This ADD is proposal only; use owner review and new/superseding ADRs for accepted consequential decisions, then implementation issues/PRs. | Owner acceptance, document owner and change-control review. |

### 8.1 One-authority rule

“One of everything” means one authoritative implementation per business capability, state machine, policy decision, canonical schema, durable record, and execution engine. It does **not** mean one protocol, provider, channel, report template, or test adapter: those may remain plural where contracts or semantics genuinely differ, but they must delegate to the same application capability and must not create parallel business rules or sources of truth.

An alias may remain during a controlled migration only when it maps to one canonical operation, has an owner and deprecation/compatibility policy, and emits enough telemetry to prove when it can be retired. A compatibility route is not permission to keep two implementations. The register below is a source-grounded assessment and candidate backlog, not an approved deletion list or decision record.

### 8.2 Consolidation and overlap register

| Family and current evidence | Single-authority target | Disposition and guard |
|---|---|---|
| **API routes and path aliases.** `src/api/openApiDrift.ts` lists three quote REST paths and three WebSocket spellings, plus multiple NLQ and payment webhook paths. `src/config/restTwinsModes.ts` identifies the batch quote REST/WS twins as identical branches; it also documents that some route pairs intentionally differ. | One Worker/API ingress and one route/contract catalogue; one application operation behind any supported path. | Keep one canonical path per operation. Treat other spellings as compatibility adapters only after tracing each to the same handler and contract; retire or redirect them through an owner-approved migration. Do not infer that similarly named webhook paths have identical behavior. Preserve E*TRADE's per-user OAuth and freshness requirements rather than collapsing them into public quote semantics. |
| **Inbound MCP hosting.** `src/server/routes/platform.ts` forwards `/mcp` and `/api/mcp` to the primary agent registry, but dispatches `/mcp/scanner` to `OPTIONS_SCANNER_MCP`; `src/mcps/scanner/cloudflareWalletsScanner.ts` implements that separate `McpAgent`/DO server. `src/mcps/openaimp/` contains the shared tool registry and command implementations. | One canonical inbound MCP endpoint, registry, permission contract, and capability catalogue, hosted as a stateless Worker adapter over application services. | Fold the paid scanner into the shared capability registry and apply x402/payment policy at the tool boundary; preserve its price, payment verification, audit, and job semantics. Retire the separate DO/server only after client cutover and settlement/runtime tests. `/api/mcp` may be a temporary compatibility path. `PublicMcpClient` and `PublicTradingMcpClient` are outbound integration clients, not duplicate inbound servers. |
| **REST/MCP command logic.** `src/agents/routes/restToolBridge.ts` executes registered commands for reduced REST handlers; payment routes also use `executeMCPTool`. This proves reuse for those operations, not complete parity across all REST, MCP, UI, webhook, and A2A capabilities. | One application/use-case service per capability, called by thin REST, MCP, UI, webhook, voice, and A2A adapters. | Preserve route-specific authentication, validation, status codes, and response envelopes in adapters. The target is shared application logic, not REST making a network call to MCP or MCP command classes becoming the business-service layer. Inventory remaining route/tool pairs by behavior and caller before consolidation. |
| **Strategy discovery, recommendation, and ranking.** Current source includes `src/trading/options/panelPipeline.ts`, `strategyEngine.ts`, `recommendationAgent.ts`, `opportunityScanner.ts`, `llmIdeas.ts`, and `llmComparison.ts`; `src/services/discoveryService.ts`, `researchDiscovery.ts`, and `recommendationBundle.ts`; and `src/trading/options/unifiedOptionsService.ts`. Their names and call sites indicate overlapping candidate construction/ranking surfaces, but do not prove that every path has identical product semantics. | One recommendation/discovery application capability with one candidate/result contract, one final ranking authority, and explicit versioned candidate builders or scoring policies behind it. | Reconcile caller graphs, outputs, persistence, and product acceptance before merging. Distinct goal discovery, quant ranking, and an LLM explanation/overlay may remain separate stages only when they have non-overlapping responsibilities and cannot silently replace the canonical result. Keep client modeling as presentation/interaction logic, not an engine of record. |
| **Strategy weighting and promotion.** The historical catalog lists parallel weighting and self-modification pipelines. Current source includes `src/services/strategyWeightsV2.ts` and `championChallenger.ts`; the catalog's listed `src/services/strategyWeights.ts`, `candidateEvaluation.ts`, `promotionGate.ts`, and `stagedPromotion.ts` are not present at those paths. | One authoritative weight policy/store and one governed promotion state machine, with auditable versions and explicit approval transitions. | Do not assume the catalog's counts or its proposed “winner” are current, and do not infer that V2 or champion/challenger is approved. Re-inventory current callers, tables, and behavior; choose through owner review and replay/backtest evidence. Preserve human approval, rollback, and audit controls in any transition. |
| **Report and PDF generation.** The source contains `src/trading/screenerReportPdf.ts`, `src/trading/optionsReportPdf.ts`, `src/trading/researchReportPdf.ts`, and `src/services/unifiedReportPipeline.ts`. | One report/artifact pipeline for generation, storage, indexing, and lifecycle, with named report templates/renderers. | Consolidate shared mechanics and artifact ownership, not distinct report content or format-specific presentation. Verify all consumers and stored asset/index semantics before removing a generator. |
| **Portfolio repair.** The catalog names position-level repair proposals and strategy-composition repair operators as parallel implementations. | One portfolio/repair application boundary with explicit operation types and shared risk/validation policy. | These are different structural levels, not duplicates merely because both “repair.” Keep them as distinct operations if product contracts remain distinct; eliminate only repeated rules, persistence, or execution paths. |
| **Market-data providers and quote routes.** Multiple provider adapters exist alongside quote path aliases. The quote twin module documents identical batch-route branches, while broker-specific paths carry distinct credential and freshness rules. | One provider-agnostic `MarketDataService` and quote contract, with provider adapters selected by explicit policy/configuration. | Keep Alpaca, E*TRADE, and other providers as adapters, not competing business services. Consolidate duplicate normalization, cache policy, and source selection; preserve provider-specific authorization, rate-limit, and data-freshness semantics. |
| **Scheduling and durable execution.** The source/configuration includes a `ScheduledAgent` alarm, D1 unified-schedule ports, Worker Cron, Workflows/Queues, and separate goal/task schedule surfaces. | One schedule authority and lifecycle (D1-backed), one dispatcher/scheduling capability (SupraTik), one durable job execution engine (SupraFlo/Cloudflare Workflows), and Queue only for transport/backpressure. | Different schedule product types may remain records under the shared lifecycle; they must not maintain competing due-time authorities or duplicate dispatch engines. Reconcile missed-fire, lease, cancellation, retry, and migration behavior before retiring alarms or legacy schedule paths. |
| **Agent DO state and data stores.** `SessionStore` uses DO SQL; several agents access actor-local SQL; the data layer also exposes D1 and DO-SQLite adapters. | D1 as the canonical structured system of record and Worker services as the default deterministic logic host; retain only a specifically justified DO primitive for reasoning/runtime coordination. | Move session, business, schedule, and job truth out of DO storage in staged migrations. Keep R2 for blob objects and in-memory adapters for tests; neither is a competing relational source of truth. A DO-local cache/coordination record requires an owner, consistency contract, expiry/recovery rule, and evidence that D1/Worker/Workflow cannot satisfy the need. |
| **Identity, authorization, payments, and security gates.** Security responsibilities span `src/security/`, route handlers, and MCP permission ports; session/API-key, OAuth, webhook-signature, broker, and x402 credentials have different protocols. `src/services/agenticPayments.ts` contains legacy payment integration, while verified-payment logic belongs to the separate `cfpay` repository. | One identity resolution and authorization decision contract, one policy/obligation/audit path, and one verified-payment authority; protocol-specific credential verifiers remain adapters. | Do not treat multiple security modules or credential types as proof of multiple policy engines. Route every action through the shared decision boundary; remove independent allow/deny rules only after gate/caller coverage is mapped. `cfagent` must not duplicate `cfpay` settlement verification; integrate through its contract and preserve x402/MPP as protocol adapters where behavior differs. |
| **Schemas, outcomes, and observability.** API route inventories, request/MCP schemas, OpenAPI, coded outcomes, structured logs, OTel signals, and audit records are represented in separate modules. | One canonical contract/schema source per capability; derive protocol schemas/specs where possible. One instrumentation/export contract and coded outcome mapping; one audit authority. | Generated JSON Schema/OpenAPI/MCP representations are adapters, not competing definitions. Logs, metrics, traces, and audit records are distinct evidence types and must not be collapsed into one store; eliminate duplicate formatters/export paths and conflicting outcome catalogs. |

The older [`multiple-implementations.md`](../../compliance/multiple-implementations.md) is a discovery lead, not a live implementation count or a source of this ADD's decisions: it cites historical paths and recommends survivors that this independent assessment does not adopt. The path checks above found some listed files absent at their old locations while other report and strategy modules remain. Before any consolidation issue is authorized, refresh the inventory against current symbols/callers, schemas and durable data; record the chosen authority, behavior differences, migration/rollback, owner, and measurable exit evidence. Existing route aliases and adapter plurality must not be counted as duplicate business implementations without that proof.

### 8.3 Consolidation acceptance gates

- Each capability has one named product owner, application-service owner, canonical contract, state authority, and execution path.
- Every remaining variant is explicitly classified as a protocol/provider/channel adapter, a versioned policy within the canonical engine, a compatibility alias with a retirement condition, or an owner-approved exception.
- Search and call-graph evidence identifies all callers, persistent tables/blobs, APIs/tools, scheduled triggers, tests, and operational dependencies before a path is removed.
- Parity, authorization, tenant isolation, idempotency, privacy lifecycle, rollback, observability, and resource-bound tests pass for the behavior being migrated.
- A stale inventory, naming similarity, or target-architecture preference alone is not sufficient evidence to delete or select an implementation.

## 9. Architecture principles and alternatives

### 9.1 Target principles

1. **D1 is the default structured system of record.** Exceptions are narrow, explicit, measured and reviewable.
2. **Worker is the default location for application and deterministic domain logic.**
3. **Workflow is the durable orchestration engine, not the domain service or data authority.**
4. **Queue is a transport/backpressure boundary, not the source of truth.**
5. **DOs require a named primitive and evidence.** An existing class, library default, or convenience is not sufficient.
6. **Agent outputs are untrusted proposals.** Worker policy and human approvals control external actions.
7. **Every operation is bounded.** CPU/work, duration, fan-out, provider calls, concurrency, memory, retries, and payload size are configurable and observable for its route/step class.
8. **Contracts and ownership cross layers explicitly.** Ports/adapters isolate platform and provider concerns; product and data owners are named before risky migration.
9. **Failures are observable and recoverable.** Idempotency, retry, cancellation, compensation and reconciliation are designed rather than implied.
10. **Do not claim compliance or maturity from documentation alone.** Evidence is test results, runtime behavior, owner review and measured operational outcomes.

### 9.2 Alternatives considered

| Alternative | Benefits | Trade-offs | Assessment |
|---|---|---|---|
| DO-centric business logic and state | Per-object serialization and actor-local storage can simplify some single-writer interactions. | Spreads business truth and code across resident actors; increases migrations, runtime coupling, observability and consistency work; does not by itself bound request or agent work. | Reject as the default. Use only a specific DO primitive with a documented exception. |
| Worker + D1 first, Workflows for durable work, thin DO exceptions | Clear authority boundaries, bounded request processing, durable orchestration and smaller DO footprint; aligns with explicit user constraints. | Requires disciplined D1 schema/transactions, migration, workflow contracts, and SDK/runtime proof; may move hotspots to D1 if poorly indexed. | **Preferred proposal**, conditional on measured capacity and migration proof. |
| Per-capability mixed runtime | Can preserve a specialized platform primitive where it is genuinely valuable. | Without one shared boundary, invites ad hoc state and repeated platform patterns. | Use only as a constrained form of the preferred design: exceptions must meet the same evidence/owner gate. |

## 10. Design standards and quality attributes

### 10.1 Fifteen-factor profile

Factor numbering follows this section (§10.1), which is the numbering authority consolidated 2026-12-22 (factor 15 = authentication/authorization). This is a proposed design mapping, not a compliance audit or certification.

| # | Factor | Target application | Evidence/gap to verify |
|---:|---|---|---|
| 1 | One codebase, one application | Define Worker/API, client and any independently deployed runtime boundaries inside the monorepo. | Verify build/release ownership and avoid treating each DO class as an application by default. |
| 2 | API first | Version typed contracts for HTTP, MCP, A2A, webhook, queue and workflow inputs/outputs before dependent consumers. | Contract coverage differs across route families; validate public and internal schemas. |
| 3 | Dependency management | Lock, inventory, review and pin runtime/build dependencies; keep platform SDK use behind adapters. | Reconcile documented runtime/agent counts and actual package/binding use. |
| 4 | Design/build/release/run | Build immutable assets; deploy config and migrations with the release; test the same artifact before promotion. | Verify environment promotion, migration ordering and rollback mechanisms. |
| 5 | Configuration/credentials/code | Externalize limits, defaults and environment policy; store secrets in protected secret bindings/KMS, never source or D1 plaintext. | Inventory inline defaults, key rotation, secret ownership and config resolution. |
| 6 | Logs | Emit structured, redacted, coded logs linked to request/run/task/provider outcome. | Prove redaction and correlation across async boundaries; avoid claims from package presence. |
| 7 | Disposability | Support isolate restart, cancellation, Workflow resume, Queue redelivery and compensating actions. | Failure-injection and recovery tests for every durable path. |
| 8 | Backing services | Access D1, R2, AI/search, providers and queues through explicit ports/adapters. | Identify modules that import platform SDKs or bind directly to persistence. |
| 9 | Environment parity | Keep TEST/PROD/local behavior explicit and configuration-driven; surface unavailable bindings. | Test actual feature flags, provider mocks, database migrations and runtime differences. |
| 10 | Administrative processes | Run maintenance, migrations, retention and replay as versioned, authorized, bounded processes. | Add ownership, audit, dry-run/confirm and recovery semantics where absent. |
| 11 | Port binding | Treat Worker entrypoints and platform bindings as the deployment interface; keep domain logic transport-independent. | Document one route/composition boundary and avoid inventing a listener contract for Worker internals. |
| 12 | Stateless processes | Do not depend on Worker isolate memory; durable state is D1/Workflow or an approved runtime exception. | Remove hidden canonical state from DO storage and test restart/replay paths. |
| 13 | Concurrency | Bound requests, Workflow steps, Queue consumers and provider calls; enforce tenant fairness and idempotency. | Set limits from measurements/configuration; current config contains workflow concurrency controls but no system-wide budget proof. |
| 14 | Telemetry | Correlate outcome, dependency, resource and error telemetry through all layers. | Verify configured exporter, dashboards, SLOs, alert paths and cardinality controls. |
| 15 | Authentication/authorization | Authenticate and authorize at channel ingress and again at privileged action/data boundaries; default-deny across tenants. | Negative tests needed for every route, MCP/A2A operation, Workflow input and replay path. |

### 10.2 SOLID, GRASP and GoF application

| Framework | Applied target pattern | Example in this architecture | Review evidence |
|---|---|---|---|
| SOLID - Single responsibility | Separate channel adaptation, domain policy, persistence and orchestration. | Worker route validates/dispatches; trading service applies deterministic rules; Workflow coordinates waits. | Module responsibilities and change reasons remain cohesive. |
| SOLID - Open/closed | Add provider/channel adapters behind stable ports rather than editing domain rules. | DataProvider, Broker, BrowserRenderer, Payment and object-store ports. | Contract tests for the port and each adapter. |
| SOLID - Liskov substitution | Adapters honor the same success, error, idempotency and security contract. | Test providers with capability declarations; no fake implementation that silently weakens behavior. | Conformance suite and explicit unsupported-operation response. |
| SOLID - Interface segregation | Define small capability interfaces, not a universal provider/agent interface. | Read quotes, place orders, deliver artifacts and authorize actions are distinct ports. | Each consumer depends only on methods it needs. |
| SOLID - Dependency inversion | Domain rules depend on ports; Cloudflare SDK and external APIs stay at edges. | Composition root resolves D1/Workflow/Queue/provider adapters. | Import-boundary and unit tests without platform bindings. |
| GRASP | High cohesion, low coupling, Information Expert, Controller, Creator, Pure Fabrication, Indirection, Protected Variations and Polymorphism guide assignment. | D1 repositories own persistence mapping; Worker application services control use cases; adapters absorb platform variation. | Per-slice design review records the chosen responsibility and alternatives. |
| GoF | Use patterns where they simplify variation, not as mandatory classes. | Adapter (provider/platform), Strategy (provider/policy), Command (typed actions/stages), State (Workflow lifecycle), Observer (events), Factory (composition), Facade (channel/API boundary). | Avoid duplicate frameworks, service locators and long-lived singleton state; test seams. |

No percentage score is assigned to these principles. A future implementation slice should record the applicable principle, concrete module/test evidence, and remaining gaps. Mechanical checks should test structural boundaries, not assert their own compliance conclusion.

### 10.3 Quality-attribute scenarios

| Attribute | Scenario and desired response | Measurement required before setting target |
|---|---|---|
| Performance and boundedness | A request whose work exceeds its configured route budget is rejected or converted to an asynchronous run before it consumes unbounded CPU/time. | Route-level CPU, duration, payload, fan-out and dependency baselines; owner-approved budget per workload class. |
| Reliability and recoverability | A Worker restart, provider timeout, duplicate queue event or Workflow interruption does not lose or duplicate a business outcome. | Failure-injection tests, idempotency/reconciliation results and recovery objectives. |
| Security and tenant isolation | A user or replayed job cannot read or mutate another tenant's record, approval, credential or artifact. | Negative tests for route, repository, Workflow, queue, MCP/A2A and artifact paths. |
| Availability and graceful degradation | A noncritical provider/index outage produces an explicit degraded result without invalid or unauthorized action. | Dependency SLOs, failover policy and production dependency/error data. |
| Maintainability and changeability | A provider/platform replacement changes an adapter without rewriting domain policy or UI contract. | Contract/conformance tests and change-coupling review. |
| Observability and operability | An operator can trace a request/task through queue, Workflow and provider to a coded terminal outcome without exposing secrets. | End-to-end trace proof, dashboards, alert tests and runbook exercise. |
| Privacy and auditability | A subject/tenant export or deletion is traceable across D1, R2, derived indexes and permitted telemetry. | Data inventory, retention rules, deletion tests and owner/legal review. |
| Cost efficiency | Repeated work, retries and idle residency have bounded, attributable resource consumption. | Current per-route/per-workflow resource and provider-cost baseline; no cost saving is claimed by this document. |

Use ISO/IEC 25010 and FURPS as quality-attribute prompts, and reliability/availability/security/resilience models as scenario lenses. Section 10.6 maps the complete attribute inventory from the user's reference into system-specific quality families. Do not publish a maturity score, target percentage, RTO/RPO or SLA without measured evidence and accountable owner approval.

### 10.4 Framework and approach register

These are methods and review lenses selected for the architecture views they help produce. They are not certifications, blanket mandates, or proof that the current system conforms. Existing repository documents are pointers to the landscape; the target recommendations above come from source/configuration evidence and the user's constraints.

| Framework / approach | How this ADD uses it | Evidence or limitation |
|---|---|---|
| TOGAF ADM | Organizes baseline → target → gap → transition → governance and traceability. | This ADD is an assessment/target proposal, not a TOGAF-conformance claim or a complete ADM cycle. |
| C4 model | System-context and container views, with runtime interaction flows; component diagrams can be added when a migration slice needs them. | Section 3 diagrams are target-state views, clearly labelled; no generated C4 model is claimed. |
| ArchiMate | Optional notation to keep business, application, data and technology layers traceable in a future architecture repository. | No ArchiMate model/tool is required to accept this document. |
| BIZBOK / BABOK / BPM CBOK | Capability/value-stream mapping, requirements/acceptance, and process ownership respectively. | Business capability names in section 4 are implementation-evidence groupings, not an approved business operating model. |
| Product architecture | Connect user journey and product feature to capability, contract, service, data, entitlement, owner and evaluation. | Product and launch ownership remains an explicit validation item. |
| DDD + hexagonal / ports-and-adapters | Keep domain services cohesive and isolate Cloudflare/provider variation behind ports; use bounded contexts where ownership and consistency boundaries justify them. | A modular monolith is the default proposal; this ADD does not recommend microservices merely to create more deployables. |
| SOLID / GRASP / GoF | Guide responsibilities, dependency direction, variation seams and selective use of Adapter, Strategy, Command, State, Observer, Factory and Facade. | Section 10.2 gives concrete target use and review evidence; patterns are not mandatory class inventories. |
| 15-factor application methodology | Applies the repository's factor numbering to deployability, API contracts, config, backing services, statelessness, bounded concurrency, telemetry and identity. | Section 10.1 maps all 15 factors; no whole-system compliance score is asserted. |
| Multi-dimensional architecture (#1069) | Architecture of record for multiplicity: tenants, users, memberships, workspaces, roles, principals, services, providers, connections, external accounts, environments, agents, models, workflows, commercial plans, entitlements, usage, and approvals — each classified per #1069 §10 as supported now, extension-ready, planned, or out of scope. One of everything: exactly one implementation per capability; reuse over reinvent. | Pointer only — dimensions, classifications, and the acceptance test live in #1069; the hard requirements live in gitops. No content duplicated here. |
| AOP / cross-cutting aspects | Apply exception handling, coded outcomes/messages, structured/redacted logging, externalized configuration, security, and transaction management consistently at composition boundaries. | Verify each aspect end-to-end; a module or package existing is not evidence that every route/workflow is covered. |
| DAMA-DMBOK / data governance | Use domain ownership, definitions, lineage, quality, lifecycle, retention, access and stewardship to make D1 records governable. | D1 is the proposed structured system of record; the catalog, owners and retention decisions still need acceptance. |
| Contract-first, API-native, composability, enterprise integration patterns | Version HTTP/MCP/A2A/webhook/queue/Workflow contracts; use idempotency, correlation, adapter, outbox/inbox or saga patterns where failure semantics require them. | Do not introduce an outbox or a new message broker without demonstrating a delivery gap; existing Queues/Workflows are assessed first. |
| Zero-trust security and IAAA | Verify identity and policy at channel ingress and privileged data/action boundaries; least privilege, default deny, tenant scoping, revocation and auditable approvals. Use RBAC where role scope fits; evaluate task/resource-scoped policy for run-bound grants without claiming an existing TBAC implementation. | Threat model and negative tests are required; no certification or complete coverage is claimed. |
| NIST CSF, NIST AI RMF, OWASP ASVS/API Security/LLM Top 10 | Structure security, AI-risk, API and model/tool misuse reviews around applicable threats and controls. | Applicability and control owners must be agreed; this is not a compliance attestation. |
| Privacy by Design / privacy engineering | Minimize and classify data, define purpose/retention, prove export/erasure propagation, and separate identity from derived indexes where appropriate. | GDPR, CCPA/CPRA and other legal obligations require counsel/privacy-owner applicability decisions; source presence does not establish compliance. |
| ITIL 4 | Structure service ownership, incident/problem/change, service continuity, request fulfillment and continual improvement. | The ADD identifies required operational artifacts; it does not assert an ITIL service-management implementation. |
| COBIT 2019 | Frame decision rights, risk, benefits, control ownership and assurance; connect owner approval to ADR/release gates. | No COBIT maturity or control score is assigned. |
| SRE and quality-attribute engineering | Define SLIs/SLOs, error budgets, recovery and availability targets from measured service behavior; exercise failure and replay paths. | Targets are deliberately unset until owner-approved baselines exist. |
| Zero-touch operations | Automate repeatable, reversible, low-risk operational steps with scoped identity, audit, limits, and a human gate for high-impact/destructive actions. | Automation is not authority to deploy, alter production, delete data or execute trades without the required approval. |
| OpenTelemetry and operational telemetry | Correlate trace/log/metric/event context across request, Queue, Workflow and provider boundaries; redact and constrain cardinality. | OTel packages/bindings are not proof of configured export, complete spans or working alerts. |
| CNCF Cloud Native Maturity Model and cloud-neutral Well-Architected reviews | Use as readiness/quality prompts for automation, resilience, observability, security, cost and platform fit. | Assess applicable capabilities; do not claim maturity or substitute a vendor-specific reference architecture for this target. |
| WCAG 2.2 AA and the existing UX architecture | Keep channel changes accessible and consistent with the repository's UX component/token guidance. | This ADD maps channel responsibilities; it does not certify the current UI. |
| Protocols: OIDC/OAuth, MCP, A2A, ACP-commerce and UCP | Treat identity and protocol versions as adapter contracts; map a protocol only when source/config proves use, otherwise label it proposed or unverified. | MCP/A2A code is present; canonical deployment and ACP-commerce/UCP use must be validated before describing them as live. |
| Semantic layer and distributed learning/data pipelines | Keep canonical domain meaning and source records in governed services/D1; treat search/embedding/analytics as projections; promote model/strategy improvements through evaluation and review. | Do not introduce a new semantic platform or claim autonomous learning from names or documentation alone. |
| Quality lenses: FURPS, RASUI, RASR, ACID, RAMS, and “ilities” | Apply the relevant characteristics to concrete scenarios: functionality, usability, reliability, performance, supportability, resilience, security, consistency, maintainability and agility. ACID informs transaction boundaries; RAMS is used only if a safety/reliability-critical domain is identified. | The existing index lists these lenses without tailored definitions or targets; owner/standards review must settle applicability and measurement before scoring. |

### 10.5 Agentic execution approaches

| Agentic concern/pattern | Target rule | Current-state interpretation |
|---|---|---|
| Perception and ingress | Channels normalize and authenticate requests before reasoning. | HTTP, webhook, Slack, WebSocket, voice-related and MCP/A2A surfaces are present; per-surface coverage needs validation. |
| Reasoning and planning | PortThink/model calls produce bounded proposals with a recorded model/prompt reference and configured budget. | Agent classes exist; this ADD does not infer a runtime capability or quality score from class registration. |
| Goal orientation and orchestration | The application service or Workflow owns the plan's durable execution and dependencies; use a coordinator only where multi-step delegation benefits the user. | Orchestrator and Workflow capabilities exist; separate ownership of reasoning vs deterministic orchestration is a target gap. |
| Memory and state | D1 owns durable tasks, run references, context links, checkpoints, approvals, outcomes and audit; indexes are derived. | DO SQLite/storage exists; source inventory and migration must establish each record owner. |
| Action and tools | Worker services validate schemas, tenant policy, entitlements, approval and idempotency before any external effect. | MCP/A2A/provider tools exist; each action must be checked at the execution boundary, not trusted because an agent selected it. |
| ReAct / tool loops | Use only bounded steps, provider calls, token/CPU budgets, deadlines and stop conditions. | Do not assume every current loop is bounded; verify per workload. |
| Supervisor-worker / delegation | Use explicit task IDs, dependencies, budgets, ownership, cancellation and evaluator criteria; avoid unbounded decentralized swarm execution. | Existing delegation patterns are inventoried; exact production allocation remains to be validated. |
| Reflection / self-correction | Permit only bounded re-evaluation under explicit criteria; never let a model approve its own external action or bypass a human approval gate. | Evaluation datasets and independent evaluators are required before promotion. |
| Adaptation, learning and RSI | Capture outcomes and propose changes through offline evaluation, issues/PRs, owner review and rollback; no runtime self-modification or privileged capability creation from prompts. | Current strategy/RSI surfaces require an explicit governance boundary and measured evidence. |

### 10.6 Quality-attribute inventory and evidence map

The inventory below covers every named attribute in the user's [reference list](https://en.wikipedia.org/wiki/List_of_system_quality_attributes), plus **performance** because it appears in the cited FURPS subset. The reference page itself flags citation/maintenance issues; it is used only as a vocabulary checklist, not as a normative standard, exhaustive ontology, or acceptance specification. Attributes are grouped where they share evidence; each name is explicitly retained for traceability. Applicability, priority, threshold, and assurance owner must be decided per product/service scenario.

| Quality family and attributes in scope | Architecture dimensions and target response | Evidence needed for a guarantee |
|---|---|---|
| **Channel experience:** accessibility, convenience, familiarity, interactivity, intuitiveness, learnability, localizability, mobility, seamlessness, ubiquity, usability | Presentation/channels and product. Provide accessible, consistent channel contracts and progressive disclosure; preserve parity where product intent requires it, while respecting channel-specific capability and consent. | WCAG/accessibility tests plus manual assistive-tech review, journey/task testing, localization checks, and channel-specific acceptance. |
| **Trust and governance:** accountability, auditability, credibility, demonstrability, inspectability, provability, standards compliance, transparency, traceability | Product, security, privacy, operations, compliance, data. Attribute user-visible outcomes to an actor, purpose, policy, version, and evidence trail; keep audit distinct from diagnostic logs. | Immutable/append-oriented audit tests, evidence retention/access checks, decision and provenance records, reproducible review, and owner sign-off. |
| **Data quality and integrity:** accuracy, correctness, durability, fidelity, integrity, precision, relevance | Data, application, agentic, integration. Enforce domain invariants, provenance, tenant scope, versioned schemas, authoritative D1 records, and rebuildable projections. | Constraint/property tests, reconciliation against authoritative sources, duplicate/concurrency tests, restore verification, provenance and index deletion/rebuild checks. |
| **Security, privacy, and safety:** confidentiality, safety, securability, vulnerability | Security, privacy, network, agentic, operations, compliance. Minimize data/exposure, fail closed, isolate tenants, protect secrets, validate external effects, and treat model/tool output as untrusted. Vulnerability is a condition to reduce, not a quality to maximize. | Threat model, abuse/negative tests, dependency and secret scans, penetration/security review where scoped, privacy lifecycle checks, approval and incident evidence. |
| **Control and service operation:** administrability, autonomy, configurability, discoverability, manageability, observability, operability, process capabilities, proactivity, serviceability (supportability) | Platform, operations, product, code. Make controls explicit/configurable, actions scoped and auditable, capabilities discoverable through governed contracts, and operations owner-backed; autonomous behavior remains bounded by policy and stop conditions. | Admin/API authorization tests, configuration validation, capability catalog, actionable alert/runbook drills, recovery/repair exercises, and service ownership. |
| **Changeability and composition:** adaptability, agility, analyzability, compatibility, composability, customizability, debuggability, evolvability, extensibility, flexibility, interchangeability, interoperability, maintainability, modifiability, modularity, orthogonality, portability, reusability, simplicity, tailorability, testability, understandability, upgradability | Application, integration, platform, code, infrastructure. Use cohesive modules, narrow versioned ports, explicit adapters, stable data/API contracts, and isolated platform edges; portability is proven per capability, not assumed. | Import/dependency-boundary checks, contract/conformance suites, build/deploy compatibility tests, migration tests, change-coupling review, and supported-runtime matrix. |
| **Dependability and recovery:** availability, degradability, determinability, dependability, failure transparency, fault-tolerance, predictability, recoverability, redundancy, reliability, repairability, repeatability, reproducibility, resilience, robustness, stability, survivability | Application, data, Workflow/event, platform, infrastructure, network, operations. Bound work; make retry/replay idempotent; expose degraded states; isolate failures; preserve business truth in D1; recover from tested backups and checkpoints. | Owner-approved SLI/SLO and recovery objectives, load/fault-injection tests, duplicate/replay tests, restore drills, dependency-outage behavior, and incident exercises. |
| **Performance and scale:** distributability, effectiveness, efficiency, elasticity, performance, responsiveness, scalability, timeliness | Channels, application, data, Workflow/event, infrastructure, sustainability. Bound CPU, latency, fan-out, concurrency, payload, retries, provider/model calls, D1 query budgets, and queue lag; offload long work. | Representative baselines and workload tests; tail latency/CPU/error/throughput/queue-lag/D1/provider-cost telemetry; thresholds approved by accountable owners. |
| **Delivery and lifecycle:** affordability, deployability, installability, producibility, self-sustainability, sustainability | Product, code, infrastructure, platform, operations, open-source/supply chain. Minimize operational/dependency burden, produce traceable builds, promote configuration safely, and manage resource/retention lifecycle. | Reproducible build and release evidence, dependency/SBOM/license review, deployment/rollback drills, owner-approved cost/resource budgets, and lifecycle/retirement records. |

**Common subsets and interpretation:** use RASUI (reliability, availability, serviceability, usability, installability) and FURPS (functionality, usability, reliability, performance, supportability) as prompt groupings; functionality is verified against product contracts and acceptance tests. Agility's cited group is debuggability, extensibility, portability, scalability, securability, testability, and understandability; RASR (reliability, availability, scalability, recoverability) frames data-store evaluation; ACID (atomicity, consistency, isolation, durability) applies to transaction boundaries and must be proven with transaction/concurrency tests; RAMS (reliability, availability, maintainability, safety) applies only if an owner identifies a safety-critical domain. Treat dependability/security as related properties, not substitutes for a threat model. These subsets help organize scenarios; they do not prove conformance.

**Guarantee rule:** No architecture can maximize all listed qualities simultaneously. Every accepted guarantee must identify its actor/workload/data, preconditions, failure model, measurable threshold, verification method, owner, and review trigger. Until then, the ADD states a target direction and required evidence, not a guarantee or conformance claim.

## 11. Strategy, blueprint, roadmap, and governance artifacts

These are different artifacts with different decision rights; this ADD is the initial assessment/target proposal, not a substitute for each.

| Artifact | Purpose and contents | Owner / approval | Lifecycle and update trigger |
|---|---|---|---|
| Architecture strategy | Outcomes, principles, business drivers, constraints, risk appetite, investment themes and sequencing policy. | Executive/business owner with architecture and security input. | Revisit on product strategy, platform constraint, risk or operating-model change. |
| Architecture blueprint / target architecture | Stable business, product, application, data, technology and operating boundaries; system views, capabilities, contracts and key exceptions. | Enterprise/solution architecture owner; domain owners approve their records. | Version when a boundary or approved target changes; link accepted ADRs rather than embedding ungoverned decisions. |
| Transition architecture | Interim states and controls that make a safe migration possible, including dual-run/cutover/rollback conditions. | Domain data/service owners with security and operations approval. | Required for each store/runtime migration; retire only after proof and rollback-window closure. |
| Roadmap | Dependency-ordered epics/slices, enabling capabilities, risks, gates and measurable outcomes. | Product/engineering portfolio owners. | Reprioritize when evidence, capacity, dependencies or risk changes; implementation work receives its own issues. |
| Architecture Decision Record | One consequential decision, alternatives, context, chosen option, consequences, owner and supersession link. | Accountable decision owner. | Record before implementation of irreversible/high-risk boundaries; supersede, do not erase. |
| Capability and product map | Product feature ↔ business capability/value stream ↔ service/API/agent ↔ data ↔ platform ↔ owner/evaluation. | Product and business capability owners. | Update with each feature introduction, rename, deprecation or ownership change. |
| Data catalog and lifecycle register | Entity/field classification, source of truth, purpose, tenant scope, retention, lineage, export/deletion and index projections. | Data/security/privacy owners. | Update on schema, provider, retention, or privacy change. |
| Service catalog / runbook set | Service owner, support boundary, dependencies, SLOs, dashboards, alerts, incident, backup/restore and rollback. | Service owner / operations. | Validate at release and incident/postmortem; keep operational evidence current. |
| Security/privacy threat and control artifacts | Threat model, trust boundaries, identity/action controls, data-protection impact, supply-chain and verification evidence. | Security/privacy accountable owners. | Update on new channel, data class, external action, model/tool or trust boundary. |
| Delivery evidence | Issue, tests, CI, review, change record, rollout, telemetry and post-deploy verification. | Change owner per repository GitOps policy. | Per implementation PR and release; this ADD does not satisfy implementation evidence. |

**Framework fit:** use TOGAF ADM as a lifecycle/traceability structure; C4 for system context/container/component/runtime views; BIZBOK for capability/value-stream framing; BABOK for requirements and acceptance; ABoK-style repository for reusable architecture knowledge; ITIL 4 for service design/operation/incident/problem/change/continuity; COBIT for decision rights, controls, risk and assurance; ISO/IEC 25010 for product quality; NIST CSF and AI RMF plus OWASP guidance for security/AI risk; OTel for telemetry contracts. Apply only relevant practices proportionately. This document does not claim certification, formal framework adoption, regulatory applicability, or conformance.

## 12. Transition roadmap proposal

Phases are dependency ordered, not dated. The parent tracking issue [#6777](https://github.com/Qunsultant/cfagent/issues/6777) already exists. Before creating additional issues, the repository was searched for existing work; the table below maps the roadmap to those issues to avoid duplicate tracking. No implementation is authorized by this ADD.

| Phase | Outcome and candidate scope | Exit evidence / gate | Dependencies and risk |
|---|---|---|---|
| 0. Accept the boundary and baseline | Confirm service/data owners, current channels, DO/Workflow consumers, environment differences, runtime SDK constraints, sensitive data classes, resource baselines and owner-approved SLO/budget process. | Approved principles/decision record; reviewed system and data inventories; measured baseline and unresolved assumptions explicitly assigned. | Parent assessment: [#6777](https://github.com/Qunsultant/cfagent/issues/6777). Existing business/security assessment tracks: [#1025](https://github.com/Qunsultant/cfagent/issues/1025) and [#1012](https://github.com/Qunsultant/cfagent/issues/1012). Precedes all migration. |
| 1. Establish D1 authority and safe data ports | Standardize D1 repositories/contracts and schema ownership; prioritize SessionStore identity/session/token data; classify DO SQLite and DO-storage records; define credential encryption, retention, export/erasure, backup/restore and migration tooling. | Representative records migrate and validate; dual authority ends at cutover; tenant isolation, rollback, revocation and deletion tests pass. | Related open work: [#5868](https://github.com/Qunsultant/cfagent/issues/5868) (SessionStore/D1 decision), [#6181](https://github.com/Qunsultant/cfagent/issues/6181) (IAAA privilege state), [#1532](https://github.com/Qunsultant/cfagent/issues/1532) (shared D1 evaluation), and data architecture assessment [#1005](https://github.com/Qunsultant/cfagent/issues/1005). Requires security/privacy/data owner approval and D1 capacity/load tests. |
| 2. Bound request work and extract deterministic logic | Move deterministic functions from agent DOs to cohesive Worker services; set configurable budgets for request/step, provider calls, fan-out and concurrency; add idempotent async handoff. | Route/step tests prove synchronous bounds and correct async status/progress; resource telemetry captures outcomes. | Related architecture/conformance work: [#6494](https://github.com/Qunsultant/cfagent/issues/6494) (multi-worker evaluation) and [#3515](https://github.com/Qunsultant/cfagent/issues/3515) (ADD/standards conformance program). Depends on service boundaries and request/resource baseline. |
| 3. Standardize durable orchestration | Reuse the five Workflows for long-running work; define input/version/idempotency, cancellation, retries, compensation, approval and terminal outcomes; use D1/Cron/Queue for schedule dispatch. | Failure/replay tests, duplicate-event tests, DLQ replay controls, and runbook/dashboards validated. | Existing scheduler work: [#3121](https://github.com/Qunsultant/cfagent/issues/3121) and [#3122](https://github.com/Qunsultant/cfagent/issues/3122). Depends on D1 authority and Worker service extraction. |
| 4. Retire unnecessary DOs and resident MCP state | Migrate and retire SessionStore, `OptionsScannerMCP`, schedule/business agents, report/browser/search/channel DOs where no primitive is required; retain only approved reasoning and conditional ticker exceptions. | Every class has zero required consumers; data exported/retained per policy; bindings/migrations updated through PR; rollback window and owner sign-off complete. | MCP extraction is already tracked by [#6765](https://github.com/Qunsultant/cfagent/issues/6765) and its full-stack slices [#6768](https://github.com/Qunsultant/cfagent/issues/6768), [#6769](https://github.com/Qunsultant/cfagent/issues/6769), [#6770](https://github.com/Qunsultant/cfagent/issues/6770), [#6771](https://github.com/Qunsultant/cfagent/issues/6771), [#6772](https://github.com/Qunsultant/cfagent/issues/6772), [#6773](https://github.com/Qunsultant/cfagent/issues/6773), [#6774](https://github.com/Qunsultant/cfagent/issues/6774), and [#6775](https://github.com/Qunsultant/cfagent/issues/6775). SessionStore/D1 is tracked by [#5868](https://github.com/Qunsultant/cfagent/issues/5868) and [#6181](https://github.com/Qunsultant/cfagent/issues/6181). Requires phases 1-3 and installed-SDK/WebSocket runtime proof. |
| 5. Optimize and continuously govern | Rebaseline cost, CPU, errors, latency, throughput, queue lag, recovery and privacy outcomes; tune config; maintain capability/data/service catalogs and retirement ledger. | Owner-approved quality targets supported by production telemetry; operational evidence and recurring architecture review established. | Related operations/observability work includes [#4145](https://github.com/Qunsultant/cfagent/issues/4145), [#6019](https://github.com/Qunsultant/cfagent/issues/6019), and [#3515](https://github.com/Qunsultant/cfagent/issues/3515). Ticker-specific idle residency work is [#2443](https://github.com/Qunsultant/cfagent/issues/2443). No numeric target is assumed here. |

### 12.1 Required proof for each runtime/data migration

- Before: source inventory, consumer graph, data sample/schema, measured workload and rollback procedure.
- During: bounded backfill/cutover, one authoritative writer at each step, metrics and stop conditions.
- After: parity and isolation evidence, no stale consumer, recovery/restore test, cost/error/latency comparison, deletion/retention confirmation, runbook update and owner acceptance.
- Retirement: remove binding/class only after user-facing and operational verification, migration safety window, and repository DO migration policy are satisfied.

## 13. Decisions and facts requiring owner validation

1. Does the installed Cloudflare Think/Agents SDK require a DO for each reasoning session, or can one thin reasoning host/Worker adapter serve the required interaction semantics? Verify by a minimal runtime test against the actual installed package and deployed features.
2. Does the ticker product require hibernated WebSockets or per-hub serialization? If not, compare a Worker-hosted WebSocket/managed streaming option before retaining `TickerAgent`.
3. What identity/session/token records are canonical, encrypted, retained, exported, erased, or shared across channels? Name the data/security/privacy owners and approve key management before SessionStore migration.
4. What route/job classes and resource budgets are acceptable, based on measured Cloudflare limits, user experience, cost and provider quotas? Do not infer these from this document.
5. Which channels and product features are enabled in each environment, and which route families are supported customer journeys versus internal/admin surfaces?
6. Which external providers are production-authorized, what are their rate limits/retry semantics, and which failure modes require Workflow compensation?
7. Is the Sandbox capability intended to be enabled? If so, which isolated runtime, image owner, code policy, egress boundary, resource limit, audit and approval gate are approved?
8. What are the required data residency, privacy, retention, deletion, backup/restore and recovery objectives?
9. Which existing architecture guidance must be formally superseded or retained? In particular, reconcile D1/Worker-first recommendations with documents describing DO persistence and Cloudflare-independent deployment before implementation.
10. Who owns each business capability, application service, D1 data domain, Workflow, channel, platform binding, dashboard, alert and runbook?

## 14. Source inventory and traceability references

The following source paths are the primary evidence locations inspected for this ADD. A path is a starting point for verification, not a certification of all behavior in it.

| Concern | Primary source paths |
|---|---|
| Runtime/platform bindings | `wrangler.jsonc`, `src/server.ts`, `src/server/exports.ts`, `src/types.ts`. |
| Agent and Workflow registry | `src/agents/registry.ts`, `src/agents/`, `src/workflows/`, `src/server/exports.ts`. |
| Worker/API/channel routes | `src/server/routes/`, `src/agents/routes/`, `src/api/`, `src/a2a/`, `src/mcps/`. |
| Consolidation evidence and canonical route/tool reuse | `src/api/openApiDrift.ts`, `src/config/restTwinsModes.ts`, `src/server/routes/platform.ts`, `src/agents/routes/restToolBridge.ts`, `src/mcps/openaimp/`, and `docs/compliance/multiple-implementations.md` (historical lead only). |
| SupraHub/SupraStack naming and surface map | `docs/supra/supralab.md`, `docs/supra/hubs/README.md`, `config/brand.json`, `src/config/brand.ts`, `src/client/CapabilityMapView.tsx`. |
| Current identity/session boundary | `src/security/sessionStore.ts`, `src/security/`, `src/data/createSessionPorts.ts`, `src/data/createTokenPorts.ts`. |
| Persistence/platform adapters | `src/data/`, `src/data/schemaComponent/`, `src/agents/social/`, `src/security/`, `src/trading/`. |
| Scheduling and jobs | `src/agents/scheduled-agent.ts`, `src/agents/scheduledTasksPipeline.ts`, `src/workflows/`, `src/services/scheduleWatchdog.ts`, `src/data/createUnifiedSchedulePorts.ts`. |
| MCP paid scanner | `src/mcps/scanner/cloudflareWalletsScanner.ts`, `src/mcps/openaimp/`, `src/services/agenticPayments.ts`. |
| Ticker and WebSocket | `src/agents/ticker-agent.ts`, `src/api/wsRoutes.ts`, `src/server.ts`. |
| Reports/search/browser/sandbox | `src/agents/report-asset-agent.ts`, `src/agents/aiSearchAgent.ts`, `src/agents/browserAgent.ts`, `src/agents/sandbox-agent.ts`, `src/services/sandboxAgent.ts`. |
| Client/product surfaces | `src/client/`, including chat, options, trading, quotes, scheduled-job, search, billing, API-key, and agent panels. |
| Architecture/technology documents | `docs/architecture/enterprise/ADD-guidelines.md`, `docs/architecture/standards/standards.md`, `docs/architecture/domains/code/12-design-principles.md`, `docs/architecture/domains/code/14-cross-cutting-aspects.md`, `docs/architecture/domains/code/README.md`, `docs/architecture/foundations/technology/tech-stack.md`, `docs/architecture/domains/product/product-architecture.md`, `docs/architecture/foundations/technology/tech-standards.md`, `docs/agents/skills.md`, `docs/architecture/domains/agentic/agentic-architecture.md`, `docs/architecture/solution/agentic-product-solution.md`, `docs/architecture/solution/ux-solution.md`, `docs/supra/hubs/README.md`, `docs/architecture/domains/application/api-model-stack.md`, `docs/architecture/domains/application/api-adapter-contract.md`, `docs/architecture/domains/application/api-mcp.md`, `docs/supra/supraway.md`, `docs/supra/suprahub.md`, `docs/architecture/domains/observability/observability.md`, `docs/architecture/domains/observability/grafana-cloud-otlp-5164.md`. |

### 14.1 Existing guidance and conflict handling

Existing docs include a DO persistence standard, previous agentic/platform target material, and cloud/container portability guidance. They are useful for locating owners and understanding the document estate, but this independent assessment does not use their unrelated decisions as its evidence or rationale. For the user-requested crosswalk, `supralab.md` supplies canonical SupraHub names/edges and documented support labels; `hubs/README.md` supplies the federated platform/owner taxonomy; `config/brand.json` supplies the proposed UI/owner mapping. These inputs establish vocabulary and traceability, not verified deployment state or accepted delegation of authority. The proposed D1/Worker boundaries are therefore **not yet repository decisions**. Owner review must determine which guidance remains binding and, where necessary, create a new ADR that explicitly supersedes rather than silently edits an older decision. Historical documents should remain intact and accurately labelled.

## 15. Review checklist for acceptance

- [x] Observed current state, proposed target, assumptions and owner decisions are labelled separately.
- [x] Business, product, application, data and platform mappings are separate and traceable.
- [x] Presentation/channels, integration, security, network, infrastructure, operations/observability/AOP, code, privacy and agentic dimensions each have a placement and gap.
- [x] Presentation/channels, product/business, application, agentic, data, integration, security, privacy, network, infrastructure, platform, workflow/event, observability/AOP/OTel, operations, compliance, open-source/supply-chain, code, sustainability, and quality/guarantees each have a separate architecture view.
- [x] All fifteen SupraHub capabilities map to proposed SupraStack owners, product surfaces, Cloudflare/application placement, documented support status, and non-goals.
- [x] All architecture dimensions crosswalk to SupraHub capabilities and the `hubs/README.md` owner taxonomy; cross-cutting control and executor boundaries are explicit.
- [x] Every attribute in the user-linked quality-attribute inventory is mapped to architecture dimensions and evidence; no blanket conformance or unmeasured guarantee is claimed.
- [x] FOSS candidates are explicitly non-adopted recommendations with reuse-first, license, security, runtime-fit, and no-duplication gates.
- [x] System context, container, runtime patterns, and Cloudflare platform capabilities are mapped.
- [x] D1-first, Worker-first, Workflow and DO exception boundaries are explicit.
- [x] All 14 configured DO classes are dispositioned; SessionStore, `OptionsScannerMCP`/`McpAgent`, and the conditional Ticker exception are addressed.
- [x] All five configured Workflow classes are dispositioned.
- [x] Fit/gap rows include evidence, risk/quality impact, recommendation/transition direction and dependencies or validation.
- [x] The consolidation register distinguishes verified aliases/shared execution from candidate engine overlap and intentional provider/channel plurality; stale catalog entries are not treated as current facts or approved retirements.
- [x] TOGAF, ITIL, COBIT, ABoK/BIZBOK/BABOK, C4, 15-factor, SOLID, GRASP, GoF and quality/security frameworks are mapped proportionately without claiming certification.
- [x] Strategy, blueprint, transition architecture, roadmap and supporting artifact purposes/owners/triggers are distinguished.
- [x] Existing ADRs/surveys are not used as decision premises; conflicts and owner approval gates are explicit.
- [x] This document makes no code, migration, infrastructure or production change.

## 16. Consolidated target architecture: governance, views, planes, verification

Consolidated 2026-12-22 from the former overall target-architecture
document in the agentic-organization folder (archived path-mirrored
under `archive/`). Document types are split by kind: this document is
the overall architecture — structure, components, planes,
relationships, and flow. Enforceable rules live in the aspect
standards (`docs/architecture/standards/standards.md` catalogue).
Design documents live in `docs/architecture/solution/`, never as
sections of an architecture document. The specifically agentic
structure — agent and capability architecture, task execution and
coordination, and the improvement control plane — lives in
`docs/architecture/domains/agentic/agentic-architecture.md` §11, not in the
agentic standard, which holds only the enforceable rules.

The governing principle is **evidence**: frameworks guide decisions,
but implemented controls, tests, independent reviews, and observed
outcomes establish whether requirements are met. This section defines
a proposed target and architecture policy — not a claim that the
current repository already conforms to it.

### 16.1 Document status and implementation boundary

| Field | Value |
|---|---|
| Purpose | Target architecture and architecture governance |
| Primary coordinator | CTO |
| Co-owners | CAIO, CDO, CISO, COO |
| Independent verification | Evaluation and designated reviewers |
| Governing documentation | Existing `docs/documentation/impact-and-synchronization.md` |
| Status | Proposed target; current-state claims require evidence |

Begin with repository inspection. Reuse sound components and migrate incrementally.

Logical boundaries below do not require separate microservices.

### 16.2 Architecture objectives

Provide:

- Multi-tenant isolation.
- Multi-user collaboration.
- Fine-grained authorization.
- Durable agent execution.
- Deterministic control.
- Secure tool access.
- Evidence-backed outcomes.
- Governed recursive improvement.
- Observable operation.
- Controlled release and recovery.

Prefer a modular architecture until measured needs justify distributed deployment.

### 16.3 Architecture views

Maintain:

1. Business/capability view.
2. System-context view.
3. Application/container view.
4. Data and lineage view.
5. Runtime interaction view.
6. Deployment view.
7. Security/trust-boundary view.
8. Improvement-control-plane view.

Use C4 concepts where useful; do not generate every possible diagram merely for completeness. [c4model](https://c4model.com/diagrams)

Separate current, approved target, and transition states.

### 16.4 Logical platform structure

```mermaid
flowchart TB
    U[Users and approved clients] --> I[Identity and session boundary]
    I --> P[Policy enforcement]
    P --> A[Application API]

    A --> C[Control plane]
    A --> E[Execution plane]

    C --> T[Tenants, memberships and entitlements]
    C --> R[Capability and policy registries]

    E --> O[Durable coordinator]
    O --> AG[Bounded agent workers]
    O --> DW[Deterministic workers]

    AG --> G[Tool gateway]
    DW --> G
    G --> X[Approved external systems]

    O --> S[Task, artifact and evidence stores]

    S --> M[Improvement plane]
    M --> V[Independent evaluation]
    V --> H[Authorized promotion]
    H --> R
```

Trust boundaries must be documented in a dedicated security view; proximity in this diagram does not imply shared trust.

### 16.5 Plane responsibilities

| Plane | Responsibilities |
|---|---|
| Experience | User interfaces, APIs, notifications, accessible controls |
| Control | Identity, tenants, membership, policy, entitlements, approvals |
| Execution | Task graphs, scheduling, delegation, tools, recovery |
| Data | Operational records, artifacts, knowledge, lineage, retention |
| Improvement | Hypotheses, candidates, experiments, outcome learning |
| Assurance | Independent evaluation, security review, promotion evidence |
| Operations | Telemetry, alerts, incidents, releases, continuity |

Do not permit the improvement plane to bypass the control or assurance planes.

### 16.6 Fifteen-factor profile

The tailored fifteen-factor profile and its numbering authority are
§10.1 of this document. Stateful agent runtimes are a deliberate
adaptation: persistent state belongs in managed, recoverable storage,
not undocumented process-local assumptions.

### 16.7 Contracts and integration

Use approved formats as applicable:

- OpenAPI for HTTP APIs.
- JSON Schema for structured payloads.
- AsyncAPI where useful for asynchronous contracts.
- Explicit event envelopes.
- Versioned tool schemas.

Events include identity, version, tenant scope, correlation, and idempotency information where appropriate.

### Emerging protocols

Evaluate MCP for tool/data integration and agent-to-agent protocols only when interoperability is needed.

MCP connectivity does not replace application authorization. Authentication is distinct from delegated resource authorization; integrations stay narrowly scoped.

Pin supported protocol versions and test compatibility.

### 16.8 Aspect standards (enforceable rules, by aspect)

The former overall document's aspect sections are not restated here;
each aspect's enforceable rules live in its one standard, and the
unique structural points are recorded with the pointer:

| Aspect | Normative standard | Structural point preserved |
|---|---|---|
| Identity, authorization, accountability | `docs/architecture/standards/identity-security-standard.md`; agentic structure in `docs/architecture/domains/agentic/agentic-architecture.md` §11.4 | Policy decision and enforcement across APIs, tools, jobs, retrieval, and storage; telemetry context is not an authorization credential |
| Data | `docs/architecture/standards/data-standard.md` | Authoritative stores separated from derived representations; conversation history, durable task state, business records, agent memory, knowledge, artifacts, evaluation data, and audit evidence are distinct asset classes, each with owner, tenant scope, retention, deletion, backup, recovery, and permitted learning use |
| Reliability and service management | `docs/architecture/standards/operations-release-standard.md` | Incident restoration, problem investigation, change authorization, release, deployment, and continual improvement are distinct; service indicators/objectives, recovery objectives, error budgets, degraded modes, and continuity exercises are defined per service |
| Observability and audit | `docs/architecture/standards/observability-standard.md` | Instrument request, tenant/workspace, task, agent run, tool call, approval, candidate, evaluation, and release; audit evidence stays distinct from diagnostic logs, with defined behavior when mandatory audit persistence fails |
| Secure engineering and supply chain | `docs/architecture/standards/supply-chain-standard.md` | Generated code is untrusted until reviewed and verified; authorized adversarial testing requires scope, methods, limits, stop conditions, and data-handling rules |
| Release, migration, rollback | `docs/architecture/standards/operations-release-standard.md` | Record source revision, artifact digest, configuration, schema/migration, prompt/model/tool versions, evaluation evidence, approval, environment, and recovery target; code rollback does not by itself reverse data changes or external actions |
| Quality assurance | `docs/architecture/standards/quality-assurance-standard.md` | Verification evidence by area is §16.10 |
| Agentic AI | `docs/architecture/standards/agentic-ai-standard.md` | Agentic structure is `docs/architecture/domains/agentic/agentic-architecture.md` §11 |
| UX and accessibility | `docs/architecture/standards/ux-accessibility-standard.md` | UX structure is `docs/architecture/domains/UX/ux-architecture.md`; UX design is `docs/architecture/solution/ux-solution.md` |
| Privacy and regulatory | `docs/architecture/standards/privacy-regulatory-standard.md` | — |
| Application and integration | `docs/architecture/solution/suprahub-solution.md` | Contracts are §16.7 |
| Enterprise architecture | `docs/architecture/standards/enterprise-architecture-standard.md` | This document is the overall architecture |

### 16.9 Emerging technology adoption gate

Evaluate new technologies through a bounded experiment.

| Candidate | Adopt only when it addresses |
|---|---|
| Graph-based orchestration | Explicit dependencies or adaptive branching |
| Sandboxed execution | Approved generated-code or untrusted-workload needs |
| Vector/hybrid retrieval | Demonstrated retrieval requirements |
| Policy engine | Meaningful policy complexity and consistent enforcement |
| Durable workflow runtime | Recovery and long-running coordination |
| MCP/agent protocols | Actual integration or interoperability requirements |
| Specialized models | Measurable quality, latency, or cost needs |

Document maturity, licensing, security, portability, cost, operational burden, and exit strategy.

“Emerging” is not a reason to bypass assurance.

### 16.10 Architecture verification

Required evidence depends on the change:

| Area | Evidence |
|---|---|
| Function | Unit/integration/end-to-end tests |
| Agent quality | Task-specific evaluations |
| Tenancy | Cross-tenant negative tests |
| Delegation | Scope and approval enforcement |
| Persistence | Integrity and recovery tests |
| Concurrency | Ownership, duplication, and stale-worker tests |
| Migration | Compatibility and rollback/compensation |
| Operations | Monitoring and recovery exercises |
| Performance | Controlled measurements |
| Documentation | Text, diagrams, contracts, and implementation agree |

Support accepted, rejected, blocked, and inconclusive outcomes.

### 16.11 Documentation and governance integration

Apply `docs/documentation/impact-and-synchronization.md` to every task.

Maintain canonical:

- Strategy and roadmap links.
- Architecture views.
- ADRs.
- Contracts.
- Agent registry.
- Security model.
- Data lineage.
- Runbooks.
- Evaluation and outcome records.

Update relevant text and Mermaid source together. Syntax checks must still be paired with semantic review.

Historical decisions remain historical. Supersede rather than silently rewrite them.

### 16.12 Implementation sequence

| Stage | Deliverable | Gate |
|---|---|---|
| 0 | Repository baseline and document reconciliation | Current state understood |
| 1 | Identity, tenant, policy, and data ownership | Boundaries verified |
| 2 | One durable hybrid workflow | Recovery and permissions demonstrated |
| 3 | Independent evaluation and evidence | Bad candidate rejected |
| 4 | Controlled release and observation | Actual outcomes verified |
| 5 | Bounded adaptation | Budgets, audit, stop controls pass |
| 6 | Architecture-improvement candidates | Non-domain capability improved |
| 7 | Governed meta-improvement | Protected criteria remain intact |

Do not enable later-stage autonomy merely because its code exists.

### 16.13 First assignment to the agent fleet

> Read `AGENTS.md`, the existing `docs/documentation/impact-and-synchronization.md`, `docs/architecture/solution/agentic-product-solution.md` and `docs/architecture/solution/ux-solution.md`, and `docs/architecture/enterprise/ADD.md` and `docs/architecture/domains/agentic/agentic-architecture.md`. Assess current implementation against them and return a requirement-to-evidence matrix.
>
> Identify conflicts, missing decisions, and the smallest useful vertical slice. Produce issue-sized work with named owners, acceptance criteria, evaluations, risks, and recovery plans.
>
> Implement only after required authorization. Keep canonical documentation synchronized in the same PR. Independent issues may proceed in parallel on separate branches; complete each issue’s merge and required verification before marking that issue Done.
>
> Do not change governance, expand privileges, weaken evaluations, or claim conformance from documentation alone.

***

### 16.14 Companion acceptance rule

These documents are successfully adopted when agents can demonstrate one complete, authorized improvement cycle:

> A real problem produces a versioned hypothesis; a bounded candidate is implemented; independent evidence accepts or rejects it; authorized rollout is observed; and the result informs the next decision—with the design, architecture, roadmap, and improvement record accurately synchronized under `docs/documentation/impact-and-synchronization.md`.

## Changelog

- 2026-12-22 — Consolidated the former overall target-architecture document into §16 (governance, views, logical structure, planes, contracts, aspect-standard pointers, adoption gate, verification, sequence, acceptance); agentic structure moved to the agentic architecture §11; fifteen-factor numbering authority is §10.1. Documentation reorganization slice 4 (#8051).

- 2026-12-11 — Standards conformance names #1069 as the multi-dimensional architecture of record, with the one-of-everything rule and reuse over reinvent. Pointer only: #1069 holds the dimensions and the acceptance test; gitops holds the hard requirements. (#1069 §10 asks for this requirement to be added to the architecture documents.)

- 2026-11-29 — Added the one-authority rule and a source-grounded consolidation register for API/MCP surfaces, shared commands, recommendation and report engines, market data, scheduling, DO state, security, payment, schemas, outcomes, and observability. Marked the existing duplicate catalog as historical evidence rather than a live count or decision source.
- 2026-11-29 — Added the full SupraHub/SupraStack crosswalk: fourteen capabilities, proposed owners from `hubs/README.md`, product surfaces, Cloudflare/application placement, documented support status, and a view-by-view mapping for every architecture dimension. Distinguished SupraFlo job execution from SupraExe broker effects and labeled documented status as unverified runtime evidence.
- 2026-11-29 — Expanded the target into separate dimension views for channels, product/business, application, agentic, data, integration, security, privacy, network, infrastructure, platform, workflows/events, observability/AOP/OTel, operations, compliance, open source, code, sustainability, and quality guarantees. Added a complete map of the user's quality-attribute reference and gated FOSS candidates; no blanket conformance is claimed.
- 2026-11-29 — Added a section-by-section crosswalk to the existing architecture index and expanded the framework register, including AOP, agentic execution approaches, protocols, governance, security, privacy, UX, operations, and quality lenses. Legacy decisions and endpoint/portability claims are explicitly treated as items to verify, not premises.
- 2026-11-29 — Created the independent future-state enterprise ADD for issue #6777. Inventory and proposed Worker/D1/Workflow boundaries are based on inspected source/configuration; existing architecture decisions remain subject to owner review.
