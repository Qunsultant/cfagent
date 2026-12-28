# SupraHub Platform Terminology Standard

| Document control         | Detail                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Status                   | Initial version — published 2026-12-28; capability-count reconciliation (§20) open                                       |
| Classification           | Normative terminology standard                                                                                           |
| Accountable hub          | GRCHub                                                                                                                   |
| Independent verification | SupraIVV                                                                                                                 |
| Scope                    | Platform documentation, code, generated surfaces, user-interface copy, operational records, and organisational reporting |
| Related standard         | Naming form is governed separately by `docs/architecture/standards/naming-standard.md`                                   |

## 1. Purpose, scope, and conventions

### 1.1 Purpose

This standard establishes one canonical meaning for each platform term. It prevents synonym drift, preserves search and reporting consistency, and ensures that architecture, implementation, generated surfaces, and operational evidence use the same vocabulary.

### 1.2 Scope

This standard applies to capability and hub names, architecture concepts, generated-surface terminology, delivery and proof terminology, neutral technology terms, trading and asset terminology, document categories, and organisational-performance terminology.

### 1.3 Exclusions

This standard does not define naming form, capability ownership, capability counts, vendor implementation detail, or dated evidence. Those subjects remain governed by their respective authoritative homes.

### 1.4 Normative references

| Subject                        | Authoritative home                                |
| ------------------------------ | ------------------------------------------------- |
| Naming form                    | `docs/architecture/standards/naming-standard.md`  |
| Platform definition            | `docs/architecture/solution/suprahub-solution.md` |
| Operating execution            | `docs/supra/supraops.md`                          |
| Capability ownership and count | `docs/supra/suprahub.md`                          |
| Singularity operating model    | `docs/supra/supraone.md`                          |
| Deprecation decisions          | `docs/architecture/adr/deprecations/`             |

### 1.5 Interpretation

A term not defined in this standard takes its meaning from its owning document. This standard records the single approved meaning and prohibited synonyms; it does not create a second definition.

## 2. Terminology governance rules

### 2.1 Mandatory rules

1. Use the canonical term. Banned synonyms appear only in archive, historical
   changelog, or a deprecation record naming what they were replaced by.
2. Vendor names live only in `docs/architecture/technical/` and code/config.
   Architecture and solution documents use the neutral term.
3. A new platform term is added here in the same PR that introduces it, with
   its owning document named. No term is defined in two places.
4. Deprecated is a claim, never proof: a deprecated term/surface stays
   "deprecated" until archived with evidence (SupraOne, below).

## 3. Platform concepts

### 3.1 Canonical platform terms

| Term          | Meaning                                                                                                                                                                                                                                                                | Banned / replaced                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| SupraHub      | The platform and the product. Deterministic core, thin agentic layer over it.                                                                                                                                                                                          | cfagent as product name (repo name only); SupraStack (older collective name for the capabilities — resolve to SupraHub/capability) |
| SupraPod      | The named base platform product: exactly the base capabilities a consumer gets as-is, extensions as add-ons. Not a hub, not a capability. `docs/supra/suprapod.md`.                                                                                                    | base stack, core platform (unqualified)                                                                                            |
| capability    | One ownable unit of platform function, owned by one hub, home `src/supra/<slug>/`, doc `docs/supra/<slug>.md`. 34 ownable; count lives only in `docs/supra/suprahub.md`.                                                                                               | module, service, component (for a capability)                                                                                      |
| hub           | Accountability grouping of capabilities under one executive owner. 11 hubs (below). A hub owns capabilities; it is not itself a capability.                                                                                                                            | pillar, area, domain (for a hub)                                                                                                   |
| substrate     | Shared capabilities every capability consumes through ports (SupraSec, SupraReg, SupraSet, SupraRec, SupraWho).                                                                                                                                                        | common library, utils                                                                                                              |
| SupraOne      | Singularity of everything: one implementation proven. Operating model: one implementation, proven not asserted. Create on reuse proof, Survivor on evidence, Deprecate on proof better-or-equivalent, Archive on evidence. `docs/supra/supraone.md`. Not a capability. | —                                                                                                                                  |
| SupraWay      | Catalogue of operating patterns (suprahub-SW-*). Not a capability.                                                                                                                                                                                                     | best practices (as its name)                                                                                                       |
| SupraOps      | How work is built/verified/delivered/released/operated/automated. `docs/supra/supraops.md` executes; `docs/architecture/solution/suprahub-solution.md` defines.                                                                                                        | DevOps (as its name)                                                                                                               |
| singularity   | One of everything: one engine, scheduler, gateway, registry, ledger, codebase, compiler. Extraction is a move, never a copy.                                                                                                                                           | single source of truth (vague; name the one home)                                                                                  |
| deterministic | Logic whose output is fixed by input and rules; never agent-decided. Arithmetic, authorization, gates are deterministic.                                                                                                                                               | hard-coded (different: a value in code instead of config)                                                                          |
| thin agent    | Agent carrying judgment and delegation only — no logic, data, schema, or state of its own. Anything an agent can do is doable without it.                                                                                                                              | autonomous service                                                                                                                 |
| Autopilot     | Governed autonomous execution mode: scheduled/policy-bound runs with honesty verdicts, human authorization gates for live/promotion. Distinct from Copilot (conversational) and thin agent.                                                                            |
| SupraKit      | Toolkit capability: reusable kits/scaffolds generated from capability definitions.                                                                                                                                                                                     |
| SupraLab      | Experimentation and laboratory capability.                                                                                                                                                                                                                             |
| RSI           | Recursive self-improvement: governed loop, independent evaluation against criteria fixed before judging, promotion only on verified net benefit.                                                                                                                       | self-modifying (unqualified)                                                                                                       |

## 4. Hubs

### 4.1 Hub register

Ownership is recorded in `docs/supra/suprahub.md`, which prevails in the event of conflict. Each hub is listed in its own subsection.

#### 4.1.1 OrgHub

| Attribute    | Detail                              |
| ------------ | ----------------------------------- |
| Owner        | CEO                                 |
| Capabilities | none of the 32; steward of SupraWay |

#### 4.1.2 BizHub

| Attribute    | Detail                       |
| ------------ | ---------------------------- |
| Owner        | CBO                          |
| Capabilities | SupraSoc, SupraMkt, SupraSku |

#### 4.1.3 ExpHub

| Attribute    | Detail   |
| ------------ | -------- |
| Owner        | CPO      |
| Capabilities | SupraExp |

#### 4.1.4 OpsHub

| Attribute    | Detail                                           |
| ------------ | ------------------------------------------------ |
| Owner        | COO                                              |
| Capabilities | SupraTik, SupraExe, SupraSrv, SupraDoc, SupraPub |

#### 4.1.5 TekHub

| Attribute    | Detail                                                             |
| ------------ | ------------------------------------------------------------------ |
| Owner        | CTO                                                                |
| Capabilities | SupraFlo, SupraQue, SupraVia; substrate steward SupraSet, SupraReg |

#### 4.1.6 WisHub

| Attribute    | Detail                                 |
| ------------ | -------------------------------------- |
| Owner        | CDO                                    |
| Capabilities | SupraTap, SupraKno, SupraLin, SupraRec |

#### 4.1.7 RSIHub

| Attribute    | Detail             |
| ------------ | ------------------ |
| Owner        | CAIO               |
| Capabilities | SupraSyn, SupraRSI |

#### 4.1.8 FinHub

| Attribute    | Detail                       |
| ------------ | ---------------------------- |
| Owner        | CFO                          |
| Capabilities | SupraPay, SupraRev, SupraSub |

#### 4.1.9 GRCHub

| Attribute    | Detail                       |
| ------------ | ---------------------------- |
| Owner        | CLO                          |
| Capabilities | SupraPre, SupraAud, SupraIVV |

#### 4.1.10 InvHub

| Attribute    | Detail                                 |
| ------------ | -------------------------------------- |
| Owner        | CIO                                    |
| Capabilities | SupraCap, SupraRes, SupraSim, SupraBox |

#### 4.1.11 SecHub

| Attribute    | Detail             |
| ------------ | ------------------ |
| Owner        | CISO               |
| Capabilities | SupraSec, SupraWho |

## 5. Capabilities

### 5.1 Capability register

Each capability is listed in its own subsection. Each capability record is maintained in `docs/supra/<slug>.md`.

#### 5.1.1 SupraFlo

The one engine/executor: durable execution of every job family as data.

#### 5.1.2 SupraTik

The one scheduler: owns when work starts, nothing else.

#### 5.1.3 SupraQue

Event transport: queues, events, dead-letter; executes nothing.

#### 5.1.4 SupraVia

Ingress discipline: the one gateway (below), fail-closed unmatched paths.

#### 5.1.5 SupraReg

The one registry: registered identities, canonical resolution.

#### 5.1.6 SupraSet

The one configuration: canonical values, one resolution path.

#### 5.1.7 SupraRec

The one ledger: run/stage records. Never duplicated by lineage.

#### 5.1.8 SupraWho

Execution-context carrier: validated actor/tenant/task/run/trace.

#### 5.1.9 SupraSec

Security and trust: identity, access, policy enforcement.

#### 5.1.10 SupraPre

Pre-execution limits; its product is the refusal, by name.

#### 5.1.11 SupraAud

Verdicts and audit records after execution.

#### 5.1.12 SupraIVV

Independent verification & validation: proof independent of the builder, proposer ≠ approver.

#### 5.1.13 SupraTap

Market-data ingestion and normalization.

#### 5.1.14 SupraKno

Institutional memory: reports, search, stored knowledge.

#### 5.1.15 SupraLin

Lineage/observability over SupraRec records; never owns the ledger.

#### 5.1.16 SupraDoc

The one document-generation capability.

#### 5.1.17 SupraPub

One delivery/publishing path for run outputs (push).

#### 5.1.18 SupraSrv

One serve path for run outputs (pull).

#### 5.1.19 SupraExp

Experience platform: human-facing surface, schema-generated UI.

#### 5.1.20 SupraExe

Broker order execution, as a step inside a SupraFlo run.

#### 5.1.21 SupraCap

Capital/position allocation; sizes, never places an order.

#### 5.1.22 SupraRes

Screening and research: screens, hypotheses, discovery runs.

#### 5.1.23 SupraSim

Strategy evaluation/simulation before capital is risked.

#### 5.1.24 SupraBox

Isolated sandbox compute.

#### 5.1.25 SupraPay

One payments path: gate, charge/cover, verify, receipt, reconcile. Metering is a real gate: no payment/subscription, no usage.

#### 5.1.26 SupraRev

Revenue reporting.

#### 5.1.27 SupraSub

Billing servicing: subscriptions, invoices, refunds.

#### 5.1.28 SupraSoc

Referrals and social.

#### 5.1.29 SupraMkt

Marketing: ads, partner marketplace, sponsorships.

#### 5.1.30 SupraSku

Products as managed items: master, codes, lifecycle.

#### 5.1.31 SupraSyn

Tool and code synthesis.

#### 5.1.32 SupraRSI

Agentic lifecycle, tools, skills, channels, MCP client; model access by configuration behind one port.

#### 5.1.33 SupraKit

Reusable kits and scaffolds generated from capability definitions.

#### 5.1.34 SupraOps

Build, verification workflow, delivery, release, operation, and automation mechanism. SupraOps executes process and does not render the independent verdict.

## 6. Capability definitions and generated surfaces

### 6.1 Gateway and generated surfaces

| Term                  | Meaning                                                                                                                                                                                         | Banned / replaced                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| gateway               | The one Hono middleware gateway. One capability definition registers through it; validation, tenant/user/broker checks, limits, rate limit, audit, error format happen once, in middleware.     | door, doors, hand-built route, NLQ (all deprecated/archived)      |
| defineSurface         | Declaration of a generated surface (API/MCP/UI/client/test) derived from capability definition; surfaces never hand-built.                                                                      |
| operation             | Named action on an entity, `verb_entity`, declared once with one schema. Generates API, MCP, OpenAPI, client, UI, tests, catalogue.                                                             | endpoint (for the definition), tool (for the definition), command |
| capability definition | The one declaration (identity, schema, permission, service) every surface derives from.                                                                                                         | catalogue entry, registry row (hand-written)                      |
| canonical name        | Generated name derived from the definition: API `api_<slug>_<operation>`, MCP `mcp_<slug>_<operation>`, identical remainder. Authored override is rejected; grandfathered names are violations. | legacy name, alias                                                |
| generated             | Produced by the one generator from definitions; regenerated, never hand-edited. Generated proof/output is gitignored and generated in CI.                                                       | hand-maintained copy                                              |
| census                | Derived count of a surface (operations, names, residency), produced by generation. Proves singularity; never hand-kept.                                                                         | manual pin, hand count                                            |
| pin                   | A test asserting an invariant. Generated where generation covers it; a pin failure is a design question first — never flip a pin to match behavior contradicting the design.                    | —                                                                 |
| port / adapter        | Port: the contract a capability exposes/consumes. Adapter: the replaceable implementation behind it (vendor lives here).                                                                        | interface layer, wrapper (unqualified)                            |
| barrel                | The one `index.ts` export surface of a capability. No deep imports past it.                                                                                                                     | —                                                                 |
| residency             | Code living in its capability home `src/supra/<slug>/` (`config/ core/ ports/ adapters/`).                                                                                                      | —                                                                 |
| consumer              | Code that calls a capability through its port/gateway. Consumers are rerouted in the same change that moves a surface.                                                                          | caller (acceptable in code prose, not a role name)                |
| MCP                   | Model Context Protocol. Agents consume capabilities only via MCP client → MCP server over the protocol — never HTTP, never in-process. API serves non-agents via the gateway.                   | direct call, in-process tool                                      |
| Copilot               | The conversational agent surface; consumes via MCP like every agent.                                                                                                                            | chatbot                                                           |

## 7. Delivery and proof

### 7.1 Delivery, closure, and proof terms

| Term           | Meaning                                                                                                                                                                                                                                                               | Banned / replaced                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| merge queue    | The only merge path. Queue builds merge branch + main, runs required checks, squash-merges (rebase allowed, merge commits refused).                                                                                                                                   | merge window (abolished), manual merge               |
| required check | A check named in enrollment config; green by name on the current head. Advisory checks never block enrollment, and their root cause is still fixed.                                                                                                                   | CI is green (unqualified)                            |
| Policy Gate    | Mechanical PR-body/scope/generation/doc-sync gate. Fix the change to comply; never amend the gate to accommodate a change.                                                                                                                                            | —                                                    |
| doc-sync       | Code change updates its mapped owning-capability docs in the same PR, distinct content per doc or a named no-change reason. Identical stamp paragraphs across docs are a defect.                                                                                      | stamp                                                |
| supersede      | A successor PR declares `Supersedes #<old>` and absorbs it; closure is proven against the successor merge tree. Never `Closes #<old PR>`.                                                                                                                             | replace (for PRs), close as duplicate                |
| proof-close    | Closing a superseded PR only on reproduced proof: successor merged first, unabsorbed = 0 vs fresh main, declarations complete, different approver where sensitive, stayed-closed verified. Generated/evolved delta is not work loss; proof compares source/generator. | force-close, close on local PASS                     |
| stayed-closed  | Read-back after closure (and watchdog) showing the PR remains closed. Closed ≠ stayed-closed until verified.                                                                                                                                                          | —                                                    |
| reconform      | Fixing an existing PR in place to current direction. Same PR by default; successor only when same-PR is genuinely impossible and named.                                                                                                                               | rewrite PR, new PR for the same work                 |
| PR zero        | No open PRs for the lane, reached by merge or proof-close, and it stays zero.                                                                                                                                                                                         | —                                                    |
| merged ≠ live  | Merge proves code on main, not deployment. Live is proven only by running it (Docker, controlled browser verification, MCP/Scalar/UI).                                                                                                                                | done (for merged), shipped (for merged)              |
| proof in code  | Call-proving tests assert invocation, dispatch, resolution, stored output. Live testing only confirms deployment.                                                                                                                                                     | paper alignment: naming ports/docs as if implemented |
| archive        | Deprecated surface moved path-mirrored under `archive/`, content preserved, zero live implementation. Deprecated content is preserved.                                                                                                                                | delete, remove (for deprecated code)                 |
| deprecate      | Mark in place with the successor named, then archive on evidence. Decisions live only in `docs/architecture/adr/deprecations/`.                                                                                                                                       | sunset, retire (unqualified)                         |

## 8. Data and runtime terminology

### 8.1 Neutral terms

| Term               | Meaning                                                                                                                                                                              | Vendor term → neutral            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| platform database  | Managed relational store behind adapter; authoritative for deterministic data.                                                                                                       | D1                               |
| object storage     | Managed blob store behind adapter.                                                                                                                                                   | R2                               |
| stateful actor     | Single-threaded stateful component behind adapter; agentic/reasoning only, no application data, no deterministic logic.                                                              | Durable Object                   |
| runtime            | Serverless execution environment behind adapter.                                                                                                                                     | Workers                          |
| deployment tooling | CLI/config that deploys the runtime.                                                                                                                                                 | Wrangler                         |
| vendor home        | `docs/architecture/technical/`, the only place vendor names live in docs.                                                                                                            | —                                |
| authoritative      | The one store whose record decides. Deterministic data: platform database. No dual-reads, no legacy aliases, no data migration from stateful actors — logic/schema move, data never. | source of truth (name the store) |
| externalized       | Every variable value in config, never hardcoded in code or gates.                                                                                                                    | magic number, threshold in code  |

## 9. Trading and asset terminology

### 9.1 Trading terms

| Term                          | Meaning                                                                                                                                                  | Banned / replaced                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| tenant / user / broker        | Three different things: tenant = customer scope; user = person; broker = execution venue. Never conflated.                                               | "Alpaca tenant"                               |
| paper                         | Simulated trading mode. Paper-first; live trading and automatic order placement/promotion need separate human authorization.                             | test mode (for paper)                         |
| queued / filled / unavailable | Honesty contract: FILLED only on explicit success signal; queued is queued; absent/ambiguous status is STATUS UNAVAILABLE, never a fabricated reference. | submitted (for queued), success (for unknown) |
| equity                        | The equity hub and surfaces use Equity terminology only.                                                                                                 | StockHub, stocks (as hub naming; retired)     |
| OODA                          | Observe-orient-decide-act loop, conformant on SupraFlo, scheduled by SupraTik, zero stateful-actor dependency.                                           | —                                             |

## 10. Architecture vocabulary

### 10.1 Architecture terms

| Term       | Meaning                                                                                  | Banned synonyms                         |
| ---------- | ---------------------------------------------------------------------------------------- | --------------------------------------- |
| domain     | Structural view of the whole system.                                                     | area, pillar                            |
| solution   | Capability architecture conforming to enterprise/domain (`docs/architecture/solution/`). | design (legacy folder name)             |
| foundation | Input constraining design before it exists (`docs/architecture/foundations/`).           | —                                       |
| bootstrap  | The one word for starting a system/process up.                                           | genesis, initialization (for bootstrap) |

## 11. Document boundaries

### 11.1 Included and excluded content

- Belongs: term meanings, banned synonyms, neutral-term mapping.
- Does not belong: naming form (naming-standard), capability counts or
  ownership changes (suprahub.md), domain architecture, vendor specifics
  (`docs/architecture/technical/`), dated evidence.

### 11.2 Business value and failure mode

Value: everyone means the same thing by the same word; search works;
synonyms cannot drift into architecture. Consumer: every author and
reviewer. Failure without it: doors/NLQ/stock-era terms keep re-entering
live surfaces under new names.

## 12. Technology inventory by architecture domain (identified from the platform package manifest)

Vendor and product names in this section are the sole exception to the neutral-term rule:
this inventory names the technology so its neutral term is unambiguous.
In all other architecture and solution documents, the neutral term is mandatory;
vendor detail lives in `docs/architecture/technical/` and code/config.
Purpose states the function performed for the platform. Relationship states the connected capability, surface, or mechanism.

### 12.1 Database

Database terminology and technology are governed separately from runtime.

#### 12.1.1 Database technologies

| Technology                        | Neutral term      | Purpose                                                       | Relationship                                             |
| --------------------------------- | ----------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| Cloudflare D1                     | platform database | Authoritative deterministic data (ACID)                       | Behind Drizzle adapter; SupraRec ledger home             |
| Cloudflare R2                     | object storage    | Blobs: reports, artifacts, generated output                   | SupraDoc/SupraPub/SupraSrv delivery                      |
| libSQL client                     | database client   | Local/remote SQL access path                                  | Adapter under Drizzle                                    |
| Drizzle ORM / Kit / Zod / GraphQL | data layer        | Schema, migrations (generate-only), schema-derived validation | One schema → DB + Zod; field-level Zod is the one schema |

### 12.2 Runtime

Runtime terminology and technology are governed separately from database.

#### 12.2.1 Runtime technologies

| Technology              | Neutral term       | Purpose                                                                          | Relationship                                                                |
| ----------------------- | ------------------ | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Cloudflare Workers      | runtime            | Serverless execution of gateway, API, and MCP server                             | Hosts the gateway application; bindings reach database, storage, and actors |
| Durable Objects         | stateful actor     | Agentic and reasoning state only; no application data and no deterministic logic | Agents only; never a data home                                              |
| Wrangler                | deployment tooling | Deployment and configuration of runtime and bindings                             | Code and configuration only                                                 |
| Docker / docker-compose | local environment  | Local execution and live verification                                            | Operational verification                                                    |

### 12.3 API

API terminology and technology are governed separately from MCP and identity.

#### 12.3.1 API technologies

| Technology                                        | Neutral term           | Purpose                                                                                             | Relationship                                    |
| ------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Hono (+ cloudflare-workers, node-server adapters) | gateway framework      | The one middleware gateway: validation, tenant/user/broker checks, limits, audit, error format once | Registers every capability definition           |
| @hono/zod-openapi, @hono/zod-validator            | contract validation    | Schema-first routes and request validation                                                          | Zod schema → OpenAPI + validation               |
| Zod                                               | schema                 | The one schema language: definitions, config, UI generation                                         | Feeds gateway, MCP, OpenAPI, client, UI, tests  |
| OpenAPI + Scalar                                  | API contract/reference | Generated contract and live reference UI                                                            | Derived from definitions; live POSTs via Scalar |
| openapi-typescript / openapi-fetch                | generated client       | Typed client from generated contract                                                                | Never hand-written                              |
| OpenTelemetry (api/sdk/otlp, @hono/otel)          | observability          | Traces, metrics, logs (ADD.md AOP/OTEL)                                                             | SupraLin over SupraRec records                  |
| cockatiel                                         | resilience             | Retry/circuit-breaker policies                                                                      | Adapter-level, externalized config              |
| croner                                            | scheduling primitive   | Cron expression evaluation                                                                          | Under SupraTik, the one scheduler               |
| big.js                                            | decimal arithmetic     | Deterministic money/quantity math                                                                   | Never agent-decided arithmetic                  |

### 12.4 MCP

MCP is a separate architecture domain governing agent protocol consumption. Agents consume capabilities only through the MCP client-to-server protocol.

#### 12.4.1 MCP technologies

| Technology                         | Neutral term   | Purpose                                        | Relationship                                                    |
| ---------------------------------- | -------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| MCP SDK (client/server), @hono/mcp | agent protocol | Protocol-only capability consumption by agents | Agent to MCP server to gateway-registered capability definition |

### 12.5 Identity

Identity is a separate architecture domain governing actor, tenant, user, execution context, and policy.

#### 12.5.1 Identity technologies

| Technology         | Neutral term              | Purpose                                      | Relationship                          |
| ------------------ | ------------------------- | -------------------------------------------- | ------------------------------------- |
| jose, oauth4webapi | identity tokens and OAuth | Token signing, verification, and OAuth flows | Execution context and security policy |

### 12.6 Agentic and artificial intelligence

| Technology                                                      | Neutral term  | Purpose                                                | Relationship                          |
| --------------------------------------------------------------- | ------------- | ------------------------------------------------------ | ------------------------------------- |
| AI SDK (ai, @ai-sdk/*)                                          | model port    | One configurable model access path, provider by config | SupraRSI; never hard-route a provider |
| Cloudflare Agents SDK (agents, ai-chat, think, voice, computer) | agent runtime | Thin agents: judgment/delegation only                  | Consume via MCP; hold no capability   |
| workers-ai-provider                                             | model adapter | One provider adapter behind the model port             | Replaceable by config                 |
| LiteLLM (intended)                                              | model router  | Intended router/gateway for model access               | Behind the same one port              |

### 12.7 Experience

| Technology                                | Neutral term     | Purpose                               | Relationship                         |
| ----------------------------------------- | ---------------- | ------------------------------------- | ------------------------------------ |
| React / React DOM                         | UI runtime       | Human-facing surfaces                 | SupraExp; UI consumes API, never MCP |
| Fluent UI                                 | design system    | Components/tokens; UI primitives only | Schema-generated UI                  |
| TanStack Table                            | data grid        | Tables over generated data            | SupraExp surfaces                    |
| react-jsonschema-form (rjsf)              | schema form      | Forms generated from Zod/JSON schema  | No hand-built duplicate forms        |
| lightweight-charts                        | charting         | Market/equity charts                  | InvHub surfaces                      |
| pdf-lib, xlsx, csv-stringify, postal-mime | document formats | Report/asset generation and parsing   | SupraDoc engine formats              |

### 12.8 Payment

Payment is governed separately from external services and data providers.

#### 12.8.1 Payment technologies

| Technology                  | Neutral term     | Purpose                    | Relationship                    |
| --------------------------- | ---------------- | -------------------------- | ------------------------------- |
| x402 (core/evm), viem, mppx | agentic payments | Pay-per-use metering rails | SupraPay gate; metering is real |

### 12.9 External services and data providers

External services and data providers are governed separately from payment. A data provider supplies market or reference data for normalisation; a broker venue executes orders. The two roles are not interchangeable.

#### 12.9.1 External technologies

| Technology                      | Neutral term  | Purpose                                | Relationship                                                               |
| ------------------------------- | ------------- | -------------------------------------- | -------------------------------------------------------------------------- |
| GraphQL                         | query surface | Generated query surface where required | Derived from the capability definition; never a second definition          |
| Broker APIs                     | broker venue  | Paper-first execution venues           | Execution step within the engine; broker, tenant, and user remain distinct |
| Market and reference data feeds | data provider | External data supply for normalisation | Ingestion capability only                                                  |

### 12.10 Build

Build terminology covers compilation, bundling, and local execution environments. Build is governed separately from generation and quality.

#### 12.10.1 Build toolset

| Technology               | Neutral term      | Purpose                                                                        | Relationship             |
| ------------------------ | ----------------- | ------------------------------------------------------------------------------ | ------------------------ |
| TypeScript (exact 5.9.3) | language/compiler | One compiler; major-version movement requires ecosystem compatibility evidence | Whole codebase           |
| Vite                     | build tool        | Client build and development environment                                       | Experience surfaces      |
| Docker / docker-compose  | local environment | Local execution and live verification                                          | Operational verification |

### 12.11 Generation

Generation terminology covers capability definitions, surface definitions, generators, generated output, canonical names, and derived censuses. Generation is governed separately from build and quality. Generated output is regenerated from source definitions and is never hand-edited.

#### 12.11.1 Generation toolset

| Mechanism                | Neutral term       | Purpose                                       | Relationship                           |
| ------------------------ | ------------------ | --------------------------------------------- | -------------------------------------- |
| Capability definition    | definition         | Single declaration from which surfaces derive | Gateway registration                   |
| defineSurface            | surface definition | Declaration of each generated surface         | API, MCP, UI, client, tests, catalogue |
| Operation generator      | generator          | Produces canonical surfaces and censuses      | Source/generator proof                 |
| Document-index generator | generator          | Produces generated document indexes           | Documentation control                  |

### 12.12 Quality

Quality terminology covers conformance, evaluation, generated tests, property testing, mutation testing, rendered-page tracking, and architecture censuses. Quality is governed separately from build and generation.

#### 12.12.1 Quality toolset

| Technology                                         | Neutral term               | Purpose                                                      | Relationship                             |
| -------------------------------------------------- | -------------------------- | ------------------------------------------------------------ | ---------------------------------------- |
| Vitest (+ coverage, workers plugin)                | test runner                | Unit/component/contract suites                               | Generated + capability suites            |
| fast-check                                         | property testing           | Generated property tests from definitions                    | Generation routine, no manual pins       |
| Playwright (+ axe)                                 | rendered-page tracking     | Advisory rendered conformance, accessibility                 | Generated route universe; never blocking |
| Stryker                                            | mutation testing           | Proves tests catch faults                                    | Generated-QA toolset                     |
| ESLint (boundaries, import-x, drizzle, typescript) | static rules               | Import/residency/boundary enforcement                        | Policy Gate / preflight                  |
| dependency-cruiser, knip, jscpd                    | architecture census        | Dependency rules, dead code, duplication                     | Singularity proof                        |
| ts-morph, ast-grep                                 | AST tooling                | Generated AST checks/codemods from source tree               | `config/rules/qa/`                       |
| Spectral                                           | contract lint              | OpenAPI linting of generated contract                        | qa:spectral                              |
| Prettier                                           | formatter                  | Configured formatting only; generators emit formatted output | Format gate vs gen:check must agree      |
| size-limit, syncpack                               | budgets/dependency hygiene | Bundle size, dependency consistency                          | qa:size, qa:syncpack                     |

### 12.13 SupraOps toolset

SupraOps is the execution mechanism for build, verification workflow, delivery, release, operation, and automation. SupraOps executes process; it does not render the independent verdict.

#### 12.13.1 SupraOps mechanisms

| Mechanism      | Purpose                                                                          | Boundary            |
| -------------- | -------------------------------------------------------------------------------- | ------------------- |
| Merge queue    | Serial integration and squash merge after required checks                        | Delivery mechanism  |
| Policy Gate    | Mechanical enforcement of submission, scope, generation, and documentation rules | Process enforcement |
| SupraOps QA    | Execution of configured quality and format checks                                | Evidence production |
| GitHub Actions | Continuous-integration execution environment                                     | Workflow execution  |

### 12.14 SupraIVV toolset

SupraIVV is the independent verification and validation capability. SupraIVV renders verdicts from evidence, independently of the builder. SupraIVV is governed separately from SupraOps: mechanism and verdict are distinct accountabilities.

#### 12.14.1 SupraIVV mechanisms

| Mechanism                             | Purpose                                                     | Boundary            |
| ------------------------------------- | ----------------------------------------------------------- | ------------------- |
| Generated contract and property tests | Independent proof of definition conformance                 | Verdict evidence    |
| Derived census                        | Proof of singularity and deprecated-surface reduction       | Verdict evidence    |
| Planted-violation tests               | Proof that gates detect prohibited terminology and surfaces | Gate validation     |
| Stayed-closed verification            | Proof that closed work remains closed                       | Closure verdict     |
| Conformance evaluation                | Assessment against criteria fixed before judging            | Independent verdict |

## 13. Document categories (957 markdown documents by home)

Terminology applies per category; the category decides which terms are
normative there. Archived/survey/historical docs keep original terms as
records and are never input to new work.

| Home                                              | Count | Category                                               | Terminology rule                                      |
| ------------------------------------------------- | ----: | ------------------------------------------------------ | ----------------------------------------------------- |
| `docs/supra/` (+ hubs, supraways)                 |  ~110 | Capability/hub/way definitions                         | Canonical names; counts/ownership only in suprahub.md |
| `docs/architecture/solution/`                     |    43 | Capability solution/design                             | Neutral terms; gateway, never door                    |
| `docs/architecture/domains/`                      |   226 | Domain architecture                                    | Neutral terms                                         |
| `docs/architecture/foundations/`                  |    36 | Foundations incl. this glossary                        | Defines terms; one definition each                    |
| `docs/architecture/standards/`                    |    29 | Standards (naming form etc.)                           | Form, not meaning                                     |
| `docs/architecture/enterprise/`                   |    15 | Enterprise architecture                                | Neutral terms                                         |
| `docs/architecture/adr/`                          |    86 | Decisions; deprecations under `adr/deprecations/` only | Decision record; banned terms named as replaced       |
| `docs/architecture/technical/`                    |     6 | Vendor home                                            | Vendor names allowed here only                        |
| `docs/architecture/survey/`                       |   181 | Dated evidence                                         | Historical terms as records; never input              |
| `docs/architecture/planning/` + `docs/plans/`     |   ~70 | Plans/transition                                       | Current terms; transition names current→future        |
| `docs/agents/` + `docs/agentic-org/`              |   ~40 | Process, roles, fleet                                  | Process terms as defined here                         |
| `docs/documentation/`                             |   ~11 | Documentation process/standards/templates              | Doc-sync, stamp, index terms                          |
| `docs/operations/`                                |   ~25 | Runbooks, jobs, runtime inventory                      | Operational terms; job = SupraFlo job family          |
| `docs/compliance/`                                |   ~25 | Compliance, duplicates scans                           | Evidence terms                                        |
| `docs/specs/`, `docs/research/`, `docs/business/` |   ~25 | Specs, research, value                                 | Canonical terms in new text                           |

## 14. Terminology census, duplicates, and deprecated usage (production baseline)

Counts measured on the production baseline (957 markdown docs under `docs/`;
3,221 files under `src/`; 2,822 under `tests/`). "Live docs" excludes
`docs/architecture/survey/` (dated evidence) and `docs/architecture/adr/`
(decision records), where old terms legitimately remain as records.
Occurrences / files.

### 14.1 Term count

- Existing glossary (`terminology/README.md`): **9 seed terms**
  only (domain, solution, foundation, platform database, object storage,
  stateful actor, runtime, deployment tooling, vendor home).
- This terminology standard: **98 canonical terms** — platform 12,
  hubs 11, capabilities 34, surfaces/generation 13, delivery/proof 13,
  data/runtime 8, trading 5, architecture vocabulary 4. Plus a
  45-row technology inventory and 15 document categories (not terms).
- Named platform entities: 34 capabilities + 11 hubs + SupraHub,
  SupraPod, SupraOne, SupraWay, SupraOps = **48**. The 306 distinct
  `Supra*` strings in live docs + `src/` are mostly code identifiers
  (e.g. `SupraDocError`), not platform terms; they follow naming form,
  not this glossary.

### 14.2 Deprecated terms in live use

| Deprecated                            | Canonical going forward                                      |   Live docs |      `src/` |    `tests/` |
| ------------------------------------- | ------------------------------------------------------------ | ----------: | ----------: | ----------: |
| door / doors                          | gateway (one Hono middleware gateway; capability definition) | 2,568 / 207 | 3,400 / 658 | 2,478 / 470 |
| NLQ                                   | Copilot + MCP through the gateway                            |   492 / 115 | 1,202 / 232 | 1,084 / 210 |
| merge window                          | merge queue                                                  |     53 / 28 |           0 |           0 |
| StockHub                              | equity terminology                                           |     26 / 13 |      11 / 8 |      30 / 8 |
| grandfathered (names)                 | canonical name, override rejected                            |     59 / 22 |     44 / 22 |     47 / 13 |
| defineDoor / registerDoors / handDoor | capability definition registered through gateway             |     70 / 31 |       5 / 2 |       8 / 2 |
| command registry                      | SupraReg (one registry)                                      |      11 / 9 |       6 / 6 |       9 / 5 |
| manual pin                            | generated census / generated tests                           |     27 / 15 |       3 / 3 |     64 / 14 |
| chatbot                               | Copilot                                                      |       2 / 2 |       2 / 1 |           0 |
| DevOps (as name)                      | SupraOps                                                     |      31 / 3 |       4 / 2 |       3 / 2 |

Structural residue: **32 `doors/` directories, 154 files** under
`src/` — the deprecated surface is still physically present, not only
named. Archive keeps the record (door/doors 3,764 / 293 there is
correct and exempt).

Vendor names in live docs (upper bound; legitimate only in
`docs/architecture/technical/` and code/config): D1 2,362 / 197,
R2 930 / 191, Workers 604 / 133, Durable Object 482 / 174,
Wrangler 447 / 106. Neutral terms going forward: platform database,
object storage, runtime, stateful actor, deployment tooling.

### 14.3 Duplicates and resolution

Generic words are banned only in the platform meaning, never as
blanket word bans (a React component, an HTTP endpoint, a systemd
service stay legitimate in their own technical sense):

| Duplicate set                                          | Live-docs occurrences                            | Resolution                                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| operation vs endpoint 503, tool 1,965, command 469     | operation 1,375                                  | The definition is an **operation**; endpoint = generated HTTP route only, tool = generated MCP tool only, command = shell/CLI only.                          |
| capability vs module 542, service 2,511, component 816 | capability 4,287                                 | The ownable unit is a **capability**; module = code file/unit, component = UI component, service = external/running service. Never a synonym for capability. |
| hub vs pillar 13, area                                 | hub 1,560                                        | Accountability grouping is a **hub**; domain keeps its architecture meaning (1,739) and is not a hub synonym.                                                |
| gateway vs door/doors                                  | gateway 488 vs door 2,568                        | **Gateway only.** Door survives only in archive/deprecation records.                                                                                         |
| SupraHub vs SupraStack 63, cfagent 689                 | SupraHub 393                                     | Product/platform is **SupraHub**; SupraStack resolves to SupraHub/capabilities; cfagent is the repo name only.                                               |
| canonical name vs legacy 715, alias 346                | api_ 76, mcp_ 143 in docs; 1,808 / 861 in `src/` | Generated canonical names only; legacy/alias survive only naming what was replaced.                                                                          |
| source of truth 115                                    | —                                                | Name the one home/store (authoritative, singularity); the vague phrase is banned.                                                                            |
| stock/stocks 95 docs, 537 `src/`                       | equity                                           | Equity in hub/surface naming; "stock" only where a market-data source itself says so.                                                                        |

### 14.4 Resolution plan

1. This glossary becomes the one meaning home; naming form stays in
   naming-standard; deprecation decisions stay in
   `docs/architecture/adr/deprecations/`.
2. Extend the existing Policy Gate / preflight census with the
   banned-term list derived from the tables above — shrink-only:
   counts above are the baseline, new live occurrences fail, existing
   fall on touch. Archive, survey, ADR, historical changelog exempt.
   Planted-violation proof in CI before the gate is claimed (SupraIVV).
3. Structural moves ride the owning capability work, not a terminology
   sweep PR: each `doors/` directory moves into its capability home
   (`config/ core/ ports/ adapters/`) and archives path-mirrored as its
   operations register through the gateway; NLQ likewise. Terminology
   census proves the count falls; it does not do the move.
4. Vendor names: corrected on touch in architecture/solution docs to
   the neutral term; technical docs and code/config keep vendor names.
5. Generic duplicates (endpoint/tool/command/module/service/component):
   reviewer + gate rule is meaning-based — banned only when naming a
   capability or capability definition.
6. Done = deprecated table at zero in live docs/`src/`/`tests/`,
   census in CI proving it stays zero. Deprecated label alone is
   never proof.

## 15. Maintenance and consistency control

### 15.1 Control requirements

1. **One home.** Meaning here; naming form in naming-standard; counts/
   ownership in suprahub.md; deprecation decisions in
   `docs/architecture/adr/deprecations/`. No second glossary, catalogue,
   or index of terms anywhere.
2. **Same-PR rule.** Introducing, renaming, or deprecating a platform term
   updates this file in the same PR, with owning document named. Doc-sync
   gate treats this file as the owning doc for terminology.
3. **Banned-term census (proposed mechanical enforcement).** Extend the
   existing Policy Gate / preflight census — no parallel checker — with a
   banned-synonym list derived from this file's tables (door/doors as a
   live surface, NLQ, merge window, grandfathered operation names,
   StockHub/stocks hub naming, vendor names outside technical/code).
   Census is shrink-only: existing occurrences fall on touch, new
   occurrences fail. Archive, historical changelog, survey, and
   deprecation records are exempt as records.
4. **Generation first.** Canonical operation names are generated and
   override-rejected, so terminology cannot drift in API/MCP/client/UI;
   census proves parity. Hand-renaming generated output is a defect.
5. **Review.** Terminology changes are reviewed by the owning hub of the
   term; GRCHub (CLO) owns this glossary's consistency, SupraIVV owns
   independent proof that the census/gate actually catches violations
   (planted-violation test in CI before any gate is claimed).
6. **No silent drift.** A term found used with a different meaning is a
   defect: fix the use or amend this file by decision — never let both
   meanings stand. Stale owning docs (e.g. door language in older
   capability docs) are corrected on touch, not copied.

## 16. Standards conformance

### 16.1 Applicable standards

- Naming form: `docs/architecture/standards/naming-standard.md`.
- Platform definition: `docs/architecture/solution/suprahub-solution.md`
  (defines) + `docs/supra/supraops.md` (executes).
- Operating model: SupraOne (`docs/supra/supraone.md`).
- Documentation: `docs/documentation/` process, standards, templates;
  generated folder indexes (`npm run docs:index`), never hand-edited.
- Architecture practice: ADD.md (AOP, OTEL), ports-only, libraries over
  custom code, externalized config, one schema (field-level Zod).
- Delivery: merge queue only, required checks by name, Policy Gate,
  doc-sync, proof-close/stayed-closed as defined above.

## 17. State, transition, and evaluation

### 17.1 State and evaluation terms

| Term                          | Meaning                                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| current state                 | Verified live state on main/deployment, evidenced, never assumed from documents.                                                                    |
| transition                    | Sequenced path current → intermediate → end state, dependencies named; transition architecture references deprecation decisions, holds none itself. |
| end state                     | Target architecture when convergence completes; singularity achieved, legacy archived zero-live.                                                    |
| convergence                   | Measurable movement toward end state: duplicates, deprecated surfaces, census counts falling to zero and staying zero.                              |
| conformance                   | Verified compliance with governing standards/definitions, proven in code by generated tests/census, not asserted.                                   |
| evaluation                    | Independent assessment against criteria fixed before judging; verdict by SupraIVV/SupraAud, proposer ≠ approver.                                    |
| SupraIVV (capability)         | Ownable GRCHub capability (not a process label): independent verification & validation, verdict authority. Separate from SupraOps.                  |
| SupraOps (capability/process) | Build/verify/deliver/release/operate/automate execution mechanism. Separate from SupraIVV verdict. Mechanism ≠ verdict.                             |

## 18. Channels, architecture domains, and document types

### 18.1 Channels

Channels: API (non-agents, gateway), MCP (agents, protocol only), UI/UX (human, consumes API), CLI (operator), webhook/event (SupraQue/SupraPub), Slack/chat (notification/human), Scalar (API reference/live test). Each channel is a generated surface via defineSurface from capability definition; no channel holds logic.

### 18.2 Architecture domains

Architecture domains: enterprise, domain, solution, foundation, technical, agentic, business, code, UX, infrastructure/CICD, security, data, operations, compliance. Terminology-technology mapping is per domain (Section 19).

### 18.3 Document types

Document types: runbook (operate/recover procedure, docs/operations/runbook/), playbook (scenario response, docs/operations/playbook/), ADR (decision, deprecations only adr/deprecations/), standard (normative form/rule), solution (capability architecture), SupraWay (operating pattern), hub/capability record, plan/transition, survey (dated evidence, never input), changelog fragment, index (generated).

## 19. Terminology-to-technology mapping by architecture domain

### 19.1 Database (separate from runtime)

Platform database, object storage, data layer, schema, migration (generate-only), ledger. Technologies: D1, R2, Drizzle, libSQL.

### 19.2 Runtime (separate from database)

Runtime, stateful actor, deployment tooling, local environment. Technologies: Workers, Durable Objects, Wrangler, Docker.

### 19.3 API (separate)

Gateway, capability definition, defineSurface, canonical api_ name, contract. Technologies: Hono, zod-openapi, OpenAPI, Scalar, generated client.

### 19.4 MCP (separate)

MCP client/server, canonical mcp_ name, protocol-only consumption. Technologies: MCP SDK, @hono/mcp.

### 19.5 Identity (separate)

Actor, tenant, user, execution context, policy. Technologies: jose, oauth4webapi. Capabilities: SupraWho, SupraSec.

### 19.6 Payment (separate from external)

Metering gate, charge/cover, receipt, reconcile, subscription. Technologies: x402, viem, mppx. Capabilities: SupraPay/Rev/Sub.

### 19.7 External / data providers (separate)

Data provider: external source of market/reference data, normalized by SupraTap, broker venue distinct from data provider. Asset types: equity, ETF, option, future, forex, crypto, bond, index, commodity — equity terminology for equity surfaces, asset class named explicitly otherwise. Broker APIs are execution venues, not data providers by default.

### 19.8 Build (separate)

Compiler, bundler, local environment. Technologies: TypeScript, Vite, Docker.

### 19.9 Generation (separate)

Capability definition, defineSurface, generator, generated, census, canonical name. Generated output regenerated, never hand-edited; proof compares source/generator.

### 19.10 Quality (separate)

Conformance, evaluation, generated tests, property/mutation/rendered tracking. Technologies: Vitest, fast-check, Playwright, Stryker, ESLint, knip, ts-morph, Spectral, Prettier.

### 19.11 SupraOps (separate from SupraIVV)

Build/verify/deliver/release/operate/automate mechanism, merge queue, Policy Gate execution.

### 19.12 SupraIVV (separate from SupraOps)

Independent verdict, conformance/evaluation proof, census evidence, proposer ≠ approver.

## 20. Capability count reconciliation

### 20.1 Reconciliation requirement

Total capabilities: The recorded total is 34 capabilities, comprising the 32 previously recorded capabilities together with SupraKit and SupraOps. The capability count home, `docs/supra/suprahub.md`, requires reconciliation to 34. Until reconciliation is complete, the count discrepancy remains an open document-control item; this terminology standard does not override the count home.

## 21. Dashboarding and organisational performance

### 21.1 OrgHub accountability

Dashboard, report, scorecard, archived report, identity completion, optimisation, goal, CSF, OKR, KPI, KRI, metric, SLI, SLO, SLA, error budget, DORA measures, balanced scorecard, COBIT objective, variance, leading indicator, lagging indicator — owned by OrgHub; definitions in OrgHub dashboard definition.
