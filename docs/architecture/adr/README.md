# Architecture Decision Records

Decisions that are hard to reverse or cross-cutting live here, one file
per decision, so the reasoning survives the issue thread that made it.
See `docs/agents/gitops.md` ("Architecture decision records") for when
an ADR is required.

## Classes

ADRs are categorized by decision class, one folder per class, each
folder with its own numbering (`adr/security/0001-...`,
`adr/deprecations/0001-...`). Cite an ADR as class + number.
Classes: `agentic`, `application`, `business`, `data`, `deprecations`, `infrastructure`, `integration`, `network`, `observability`, `platform`, `privacy`, `quality`, `scheduling`, `security`, `ux`.
Anything built that is unnecessary or useless gets a deprecation ADR
under `deprecations/` — every lane identifies deprecations daily
(owner direction 2026-12-20). The transition ledger
(`docs/architecture/transition/deprecations.md`) remains the
transition log; the deprecation ADR is the decision record.

Rules: ADRs are never deleted. A changed decision gets a new ADR that
supersedes the old one, and the old ADR's Status is updated to
superseded with a pointer. Moves between classes are renames; the old
flat number is preserved in each moved file's header and in the
old-to-new mapping below. The issue that makes the decision
references the ADR; the ADR references the issue and the implementing
PR. `tests/adr_structure_pin_8051.test.ts` pins this structure.

## Architecture folder survey — decision class or document kind

Every folder under `docs/architecture/` judged (owner direction
2026-12-20): a decision class gets an `adr/<class>/` folder; a
document kind does not, and its decisions are recorded by subject.

| docs/architecture/ folder | ADR class | Reason |
|---|---|---|
| `UX/` | ux | decision class: user-experience architecture decisions |
| `adr/` | — | this folder: the decision record itself |
| `agentic/` | agentic | decision class: agent architecture, RSI, orchestration |
| `application/` | application | decision class: application services and workflows |
| `blocks/` | platform/application | building-block catalogue, not a decision class; decisions recorded by subject |
| `blueprint/` | — | document kind: blueprint, not a decision class |
| `business/` | business | decision class: pricing, metering, commercial model |
| `code/` | platform/quality | code standards; decisions recorded by subject class |
| `data/` | data | decision class: data foundation, stores, consistency |
| `design/` | — | document kind: design docs, not a decision class |
| `enterprise/` | platform/business | enterprise governance; decisions recorded by subject class |
| `evolution/` | deprecations/platform | evolution notes; retirement decisions go to deprecations |
| `infrastructure/` | infrastructure | decision class: deploy, runtime, hosting |
| `integration/` | integration | decision class: providers, messaging, external seams |
| `network/` | network | decision class: network, transport, ingress |
| `observability/` | observability | decision class: logging, tracing, metrics, telemetry |
| `performance/` | platform/observability | quality attribute, not its own class; decisions by subject |
| `plan/` | — | document kind: plan, not a decision class |
| `platform/` | platform | decision class: cross-cutting platform mechanism |
| `privacy/` | privacy | decision class: privacy, retention of personal data, DSAR |
| `product/` | business/application | product documents; decisions by subject class |
| `quality/` | quality | decision class: testing, verification, IVV |
| `reference/` | — | document kind: reference, not a decision class |
| `retention/` | data/privacy | retention policy; decisions in data or privacy by subject |
| `scheduling/` | scheduling | decision class: scheduler, clock, jobs timing |
| `security/` | security | decision class: identity, authorization, trust boundary |
| `standards/` | by subject | a standard is decision output; recorded in its subject class |
| `strategy/` | business | strategy documents; decisions in business |
| `survey/` | — | document kind: survey, not a decision class |
| `technical/` | platform/infrastructure | technical notes; decisions by subject class |
| `transition/` | deprecations | transition ledger stays; retirement decisions in deprecations |

## Index by class

### agentic

| ADR | Title | Status |
|---|---|---|
| [0001](agentic/0001-actor-port.md) | 0001. Standardize on Cloudflare Agents SDK: actor port and AgentActorDO pattern | accepted |
| [0002](agentic/0002-telemetry-calibration.md) | ADR 0002: RSI Telemetry & Calibration Engine in D1 | Accepted |
| [0003](agentic/0003-chain-native-promotion-authority.md) | ADR 0003: Chain-native promotion authority — approval + verification + staged rollout replaces #759 verdicts for chains | Accepted |
| [0004](agentic/0004-workflowport-is-not-a-dag.md) | ADR 0004: WorkflowPort is NOT a DAG | Accepted |
| [0005](agentic/0005-caio-alignment-resource-instrumentation-1819.md) | ADR 0005: CAIO alignment for #1819 resource instrumentation | Accepted |
| [0006](agentic/0006-durable-turn-submissions.md) | 0006. Durable chat-turn submission via Think's submission queue | accepted |

### application

| ADR | Title | Status |
|---|---|---|
| [0001](application/0001-screener-workflows.md) | 0001. Screener decoupling onto Workflows: port-first, parent/child fan-out, child-owned store/deliver | accepted |
| [0002](application/0002-cross-domain-saga.md) | ADR 0002: Cross-domain saga — paid screener run → trade, coordinated as a linear leg sequence | Proposed (not accepted; awaits owner ruling on the open questions in the companion design on #2041) |
| [0003](application/0003-one-stage-runner-contract.md) | 0003. One stage-runner contract for every screen invocation mode | proposed |
| [0004](application/0004-one-job-pipeline-control-factory.md) | 0004. One Job Pipeline Control factory, wired once (OODA runs on j-stack and nowhere else) | accepted |
| [0005](application/0005-one-report-body-access-point.md) | ADR 0005 — One access point for report bodies | Accepted |

### business

| ADR | Title | Status |
|---|---|---|
| [0001](business/0001-cfpay-acceptance-decision.md) | ADR 0001: cfpay acceptance decision — contract, options, and recommendation | Proposed — recommendation recorded, owner decision pending |
| [0002](business/0002-metering-is-a-real-gate.md) | 0002. Metering is a real gate: pay-per-use and/or subscription; no payment means no usage | Accepted (owner ruling 2026-12-08) |

### data

| ADR | Title | Status |
|---|---|---|
| [0001](data/0001-data-foundation-layer.md) | 0001. Data foundation layer: port-first, Drizzle ORM, D1 as one adapter | accepted |
| [0002](data/0002-hybrid-rag.md) | 0002. Hybrid RAG: Vectorize embeddings + D1 market adjacency graphs | accepted |
| [0003](data/0003-instrument-first-sessionstore-1819.md) | ADR 0003: Instrument first for SessionStore resource usage (#1819) | Accepted |
| [0004](data/0004-do-d1-r2-topology.md) | ADR 0004: DO vs D1 vs R2 — actor runtime, queryable projection, blob storage | Accepted |
| [0005](data/0005-data-foundation.md) | ADR 0005: Data foundation repo-wide — one data-access layer behind ports, AOP transactions, dialect portability, intelligence substrate | Superseded by [ADR 0040](../data/0011-d1-system-of-record.md) — D1 is the system of record for all durable application data; DO holds runtime state only. (Was Accepted 2026-10-29.) |
| [0006](data/0006-data-provider-broker-taxonomy.md) | 0006. Data-provider/broker taxonomy split, provider defaults, live broker | Accepted |
| [0007](data/0007-unified-schedule-store.md) | 0007. One unified schedule store, one run ledger, one management path | Accepted |
| [0008](data/0008-data-access-mechanism-standard.md) | 0008. Drizzle is the data-access standard; the mini-ORM is the DO standard | proposed |
| [0009](data/0009-cross-store-consistency-contract.md) | ADR 0009: Cross-store consistency contract — DO + D1 dual-write discipline and read-your-writes rules | Superseded by [ADR 0040](../data/0011-d1-system-of-record.md) for its rejected alternative (making D1 authoritative for execution state). (Was Accepted 2026-11-16.) |
| [0010](data/0010-d1-first-write.md) | 0010. D1-first writes: one store, one transaction, linked by foreign key | accepted |
| [0011](data/0011-d1-system-of-record.md) | 0011. D1 as the system of record for durable application data | Accepted (P0 stock catalog in D1, #6604, 2026-11-28); the definitions part is superseded by [0041](../data/0012-catalog-definitions-json-files-first.md) (2026-11-29) — definitions live as JSON files first, D1 keeps the versions. The rest of this ADR stands. |
| [0012](data/0012-catalog-definitions-json-files-first.md) | 0012. Catalog definitions as JSON files first; D1 keeps the versions | Accepted (owner direction 2026-11-29, #6604) |
| [0013](data/0013-d1-authoritative-deterministic-work.md) | 0013. D1 is authoritative for deterministic work; no DO-to-D1 migration or backfill | Accepted (owner ruling 2026-12-08) |

### deprecations

| ADR | Title | Status |
|---|---|---|
| [0001](deprecations/0001-platform-command-registry-deprecated.md) | 0001. Platform command registry deprecated — one Zod definition doors, no command layer | accepted |
| [0002](deprecations/0002-deterministic-code-in-supra-folders.md) | 0002. Deterministic code lives in Supra folders only; nothing built for agents or Durable Objects | accepted |
| [0003](deprecations/0003-parameterized-provider-jobs.md) | 0003. Provider jobs are parameterized — Template Method job, Strategy adapters, Factory from seed | accepted |
| [0004](deprecations/0004-legacy-exit.md) | 0004. Legacy exit — no legacy routes, endpoints, or tools; archive, never delete | accepted |
| [0005](deprecations/0005-one-platform-context.md) | 0005. One PlatformContext — ExecutionContext and UniversalEnvContext deprecated | accepted |
| [0006](deprecations/0006-suprapub-deliver-once-suppressor.md) | 0006. SupraPub deliver-once suppressor was the wrong fix — one Slack send path | accepted |
| [0007](deprecations/0007-orchestrator-dedup-guard-removed.md) | 0007. Orchestrator per-minute dedup guard removed; orchestrator routes and dispatches only | accepted |
| [0008](deprecations/0008-no-projections-read-models.md) | 0008. No projections or read-models — one owner per table, non-owners through doors | accepted |

### infrastructure

| ADR | Title | Status |
|---|---|---|
| [0001](infrastructure/0001-deploy-version-host-identity.md) | 0001. Deploy-time host version: the async-job host identity is the deployed git SHA | accepted |

### integration

| ADR | Title | Status |
|---|---|---|
| [0001](integration/0001-messaging-port.md) | 0001. Queue-backed messaging: port-first, provider adapter + in-memory adapter | accepted |
| [0002](integration/0002-market-data-circuit-breakers.md) | 0002. Market data circuit breakers: port-first breaker Decorator over provider calls | accepted |
| [0003](integration/0003-llm-gateway-port.md) | ADR 0003: LLM Gateway Port (AI Gateway fallback integration) | Accepted |
| [0004](integration/0004-enrichment-yahoo-alpaca.md) | ADR 0004: Daily enrichment + minute bars — provider live, flag-gated fallback, manual killswitch | Accepted |
| [0005](integration/0005-web-search-provider-seam.md) | 0005. Web search behind a named-provider seam, fail-loud until enabled | accepted |

### network

| ADR | Title | Status |
|---|---|---|
| — | (no decisions yet) | — |

### observability

| ADR | Title | Status |
|---|---|---|
| [0001](observability/0001-observability-analytics-engine.md) | ADR 0001: Aspect-oriented observability to Analytics Engine | Accepted |
| [0002](observability/0002-scheduledagent-resource-rollup-alert-1819.md) | ADR 0002: Resource rollup + 70% cap alert live on ScheduledAgent (#1819) | Accepted |

### platform

| ADR | Title | Status |
|---|---|---|
| [0001](platform/0001-cloudflare-feature-flags.md) | 0001. Cloudflare feature flags: port-first architecture with Flagship adapter and fail-closed fallbacks | accepted |
| [0002](platform/0002-aop-by-default.md) | ADR 0002 — AOP by default for all work | Accepted |
| [0003](platform/0003-portable-core-wasm-target.md) | ADR 0003 — Portable core, thin platform shell, WASM as a target | Accepted |
| [0004](platform/0004-portability-local-first.md) | ADR 0004 — Portability: local-first, no Cloudflare dependency except FOSS kits | Accepted |
| [0005](platform/0005-one-seeding-place.md) | ADR 0005 — One seeding place: seed files, one SupraFlo job, DB-first reads | Accepted |

### privacy

| ADR | Title | Status |
|---|---|---|
| — | (no decisions yet) | — |

### quality

| ADR | Title | Status |
|---|---|---|
| [0001](quality/0001-test-parity-harness.md) | ADR 0001: Test-parity harness — baseline snapshots, behavior comparison, per-PR checklist | Accepted |

### scheduling

| ADR | Title | Status |
|---|---|---|
| [0001](scheduling/0001-one-clock-sdk-alarms-watchdog.md) | 0001. One clock for scheduled work: SDK alarms on the agent, one Worker-cron watchdog | Accepted |
| [0002](scheduling/0002-legacy-chain-per-stage-scheduling.md) | 0002. Legacy shard chain per-stage scheduling is mooted by the workflow-host migration | Accepted |
| [0003](scheduling/0003-supratik-one-scheduler.md) | SupraTik ADR 0003 — APPROVED as-is | Accepted |

### security

| ADR | Title | Status |
|---|---|---|
| [0001](security/0001-derived-stable-identity.md) | 0001. Derived stable identity from (issuer, subject) | accepted |
| [0002](security/0002-mcp-tool-permissions.md) | ADR 0002: MCP tool permissions — per-tool scopes + cryptographic execution isolation | Accepted |
| [0003](security/0003-cbo-api-layer.md) | ADR 0003: CBO API layer — one security model, one catalog, one auth module | Accepted (owner decisions recorded 2026-11-18) |
| [0004](security/0004-per-identity-genesis.md) | 0004. Per-identity genesis: one entry per user, explicit roles, configurable one-time rule | accepted |
| [0005](security/0005-one-identity-resolution-path.md) | 0005. One identity-resolution path: the verified session is the authoritative caller identity | accepted |

### ux

| ADR | Title | Status |
|---|---|---|
| [0001](ux/0001-ux-token-architecture-no-exemptions.md) | 0001. UX token architecture compliance is mandatory — no exemptions | accepted |
| [0002](ux/0002-chat-deferred-from-page-shell.md) | 0002. Chat page deferred from the PageShell standard | accepted |

## Old-to-new mapping (flat numbering before 2026-12-20)

| Old ADR | New ADR |
|---|---|
| 0001 | [security 0001](security/0001-derived-stable-identity.md) |
| 0002 | [data 0001](data/0001-data-foundation-layer.md) |
| 0003 | [integration 0001](integration/0001-messaging-port.md) |
| 0004 | [application 0001](application/0001-screener-workflows.md) |
| 0004 | [ux 0001](ux/0001-ux-token-architecture-no-exemptions.md) |
| 0005 | [agentic 0001](agentic/0001-actor-port.md) |
| 0006 | [platform 0001](platform/0001-cloudflare-feature-flags.md) |
| 0007 | [data 0002](data/0002-hybrid-rag.md) |
| 0008 | [integration 0002](integration/0002-market-data-circuit-breakers.md) |
| 0009 | [agentic 0002](agentic/0002-telemetry-calibration.md) |
| 0010 | [integration 0003](integration/0003-llm-gateway-port.md) |
| 0011 | [observability 0001](observability/0001-observability-analytics-engine.md) |
| 0012 | [security 0002](security/0002-mcp-tool-permissions.md) |
| 0013 | [quality 0001](quality/0001-test-parity-harness.md) |
| 0014 | [agentic 0003](agentic/0003-chain-native-promotion-authority.md) |
| 0015 | [data 0003](data/0003-instrument-first-sessionstore-1819.md) |
| 0016 | [observability 0002](observability/0002-scheduledagent-resource-rollup-alert-1819.md) |
| 0017 | [agentic 0004](agentic/0004-workflowport-is-not-a-dag.md) |
| 0018 | [agentic 0005](agentic/0005-caio-alignment-resource-instrumentation-1819.md) |
| 0019 | [integration 0004](integration/0004-enrichment-yahoo-alpaca.md) |
| 0020 | [data 0004](data/0004-do-d1-r2-topology.md) |
| 0021 | [ux 0002](ux/0002-chat-deferred-from-page-shell.md) |
| 0022 | [data 0005](data/0005-data-foundation.md) |
| 0023 | [application 0002](application/0002-cross-domain-saga.md) |
| 0024 | [agentic 0006](agentic/0006-durable-turn-submissions.md) |
| 0025 | [integration 0005](integration/0005-web-search-provider-seam.md) |
| 0026 | [business 0001](business/0001-cfpay-acceptance-decision.md) |
| 0027 | [application 0003](application/0003-one-stage-runner-contract.md) |
| 0028 | [platform 0002](platform/0002-aop-by-default.md) |
| 0028 | [data 0006](data/0006-data-provider-broker-taxonomy.md) |
| 0029 | [data 0007](data/0007-unified-schedule-store.md) |
| 0030 | [scheduling 0001](scheduling/0001-one-clock-sdk-alarms-watchdog.md) |
| 0031 | [scheduling 0002](scheduling/0002-legacy-chain-per-stage-scheduling.md) |
| 0032 | [data 0008](data/0008-data-access-mechanism-standard.md) |
| 0033 | [data 0009](data/0009-cross-store-consistency-contract.md) |
| 0034 | [security 0003](security/0003-cbo-api-layer.md) |
| 0035 | [data 0010](data/0010-d1-first-write.md) |
| 0036 | [security 0004](security/0004-per-identity-genesis.md) |
| 0037 | [infrastructure 0001](infrastructure/0001-deploy-version-host-identity.md) |
| 0038 | [application 0004](application/0004-one-job-pipeline-control-factory.md) |
| 0039 | [security 0005](security/0005-one-identity-resolution-path.md) |
| 0039 | [application 0005](application/0005-one-report-body-access-point.md) |
| 0040 | [data 0011](data/0011-d1-system-of-record.md) |
| 0041 | [data 0012](data/0012-catalog-definitions-json-files-first.md) |
| 0042 | [scheduling 0003](scheduling/0003-supratik-one-scheduler.md) |
| 0043 | [platform 0003](platform/0003-portable-core-wasm-target.md) |
| 0044 | [data 0013](data/0013-d1-authoritative-deterministic-work.md) |
| 0045 | [business 0002](business/0002-metering-is-a-real-gate.md) |
| 0046 | [platform 0004](platform/0004-portability-local-first.md) |
| 0047 | [platform 0005](platform/0005-one-seeding-place.md) |

Note: flat numbers 0004, 0028, and 0039 were each assigned twice;
the mapping rows are distinguished by their new class link. Cite the new
class + number.

## Template

```markdown
# NNNN. Short title

- Status: proposed | accepted | superseded by <class> NNNN | deprecated
- Date: YYYY-MM-DD
- Deciders: (owner, agent, reviewers)
- Issue: #NNNN
- Class: <class>

## Context

What problem forced a decision, and what constraints applied.

## Decision

What was decided, precisely enough to implement and to test against.

## Consequences

What follows from the decision, including known costs and warts.

## Alternatives considered

Each alternative and why it was rejected.
```

Deprecation ADRs use the extended template in `deprecations/README.md`.
