# Architecture Decision Records

Decisions that are hard to reverse or cross-cutting live here, one file per decision, filed in the architectural domain they govern. Domain folders map to the `docs/architecture/` subfolders of the same name. See `gitops.md` section 5 for when an ADR is required.

Rules: ADRs are never deleted or rewritten. A changed decision gets a new ADR that supersedes the old one, and the old ADR's status is updated to superseded with a pointer. Numbering is per domain: the same number may exist in different domains, so cite an ADR as domain plus number, for example `security/0001`. No ADR file sits directly in `docs/architecture/adr/`; only this README and `index.md` live at the root. Deprecation decisions live in `deprecations/`.

This listing is generated from the ADR folder tree; regenerate it in the same PR that adds or moves an ADR.

## UX

| ADR | Title | Status |
|-----|-------|--------|
| [UX/0004](UX/0004-ux-token-architecture-no-exemptions.md) | UX token architecture compliance is mandatory — no exemptions | Accepted |
| [UX/0021](UX/0021-chat-deferred-from-page-shell.md) | Chat page deferred from the PageShell standard | Accepted |

## agentic

| ADR | Title | Status |
|-----|-------|--------|
| [agentic/0005](agentic/0005-actor-port.md) | Standardize on Cloudflare Agents SDK: actor port and AgentActorDO pattern | Accepted |
| [agentic/0010](agentic/0010-llm-gateway-port.md) | LLM Gateway Port (AI Gateway fallback integration) | Accepted |
| [agentic/0024](agentic/0024-durable-turn-submissions.md) | Durable chat-turn submission via Think's submission queue | Accepted |
| [agentic/0028](agentic/0028-aop-by-default.md) | AOP by default for all work | Accepted |

## application

| ADR | Title | Status |
|-----|-------|--------|
| [application/0004](application/0004-screener-workflows.md) | Screener decoupling onto Workflows: port-first, parent/child fan-out, child-owned store/deliver | Accepted |
| [application/0017](application/0017-workflowport-is-not-a-dag.md) | WorkflowPort is NOT a DAG | Accepted |
| [application/0023](application/0023-cross-domain-saga.md) | Cross-domain saga — paid screener run → trade, coordinated as a linear leg sequence | Proposed |
| [application/0027](application/0027-one-stage-runner-contract.md) | One stage-runner contract for every screen invocation mode | Proposed |
| [application/0034](application/0034-cbo-api-layer.md) | CBO API layer — one security model, one catalog, one auth module | Accepted |
| [application/0039](application/0039-one-report-body-access-point.md) | One access point for report bodies | Accepted |
| [application/0040](application/0040-supraflo-execution-residency-and-identity-decisions.md) | SupraFlo execution, residency and identity decisions | Accepted |

## business

| ADR | Title | Status |
|-----|-------|--------|
| [business/0026](business/0026-cfpay-acceptance-decision.md) | cfpay acceptance decision — contract, options, and recommendation | Proposed |
| [business/0045](business/0045-metering-is-a-real-gate.md) | Metering is a real gate: pay-per-use and/or subscription; no payment means no usage | Accepted |

## cicd

| ADR | Title | Status |
|-----|-------|--------|
| [cicd/0014](cicd/0014-chain-native-promotion-authority.md) | Chain-native promotion authority — approval + verification + staged rollout replaces #759 verdicts for chains | Accepted |
| [cicd/0037](cicd/0037-deploy-version-host-identity.md) | Deploy-time host version: the async-job host identity is the deployed git SHA | Accepted |
| [cicd/0038](cicd/0038-one-job-pipeline-control-factory.md) | One Job Pipeline Control factory, wired once (OODA runs on j-stack and nowhere else) | Accepted |

## data

| ADR | Title | Status |
|-----|-------|--------|
| [data/0002](data/0002-data-foundation-layer.md) | Data foundation layer: port-first, Drizzle ORM, D1 as one adapter | Accepted |
| [data/0007](data/0007-hybrid-rag.md) | Hybrid RAG: Vectorize embeddings + D1 market adjacency graphs | Accepted |
| [data/0015](data/0015-instrument-first-sessionstore-1819.md) | Instrument first for SessionStore resource usage (#1819) | Accepted |
| [data/0019](data/0019-enrichment-yahoo-alpaca.md) | Daily enrichment + minute bars — Yahoo live, Alpaca flag-gated, manual killswitch | Accepted |
| [data/0020](data/0020-do-d1-r2-topology.md) | DO vs D1 vs R2 — actor runtime, queryable projection, blob storage | Accepted |
| [data/0022](data/0022-data-foundation.md) | Data foundation repo-wide — one data-access layer behind ports, AOP transactions, dialect portability, intelligence substrate | Superseded by [0040](data/0040-d1-system-of-record.md) |
| [data/0028](data/0028-data-provider-broker-taxonomy.md) | Data-provider/broker taxonomy split, alpaca/alpaca defaults, Public.com as a live broker | Accepted |
| [data/0032](data/0032-data-access-mechanism-standard.md) | Drizzle is the data-access standard; the mini-ORM is the DO standard | Proposed |
| [data/0033](data/0033-cross-store-consistency-contract.md) | Cross-store consistency contract — DO + D1 dual-write discipline and read-your-writes rules | Superseded by [0040](data/0040-d1-system-of-record.md) |
| [data/0035](data/0035-d1-first-write.md) | D1-first writes: one store, one transaction, linked by foreign key | Accepted |
| [data/0040](data/0040-d1-system-of-record.md) | D1 as the system of record for durable application data | Accepted; definitions part superseded by [0041](data/0041-catalog-definitions-json-files-first.md) |
| [data/0041](data/0041-catalog-definitions-json-files-first.md) | Catalog definitions as JSON files first; D1 keeps the versions | Accepted |
| [data/0044](data/0044-d1-authoritative-deterministic-work.md) | D1 is authoritative for deterministic work; no DO-to-D1 migration or backfill | Accepted |
| [data/0047](data/0047-one-seeding-place.md) | One seeding place: seed files, one SupraFlo job, DB-first reads | Accepted |

## deprecations

| ADR | Title | Status |
|-----|-------|--------|
| [2026-12-20-do-inmemory-screener-preset-adapters-8015](deprecations/2026-12-20-do-inmemory-screener-preset-adapters-8015.md) | ADR deprecation — DO/in-memory screener preset adapters (#8015) | Deprecated |
| [2026-12-20-hand-defined-criteria-panels-8015](deprecations/2026-12-20-hand-defined-criteria-panels-8015.md) | ADR deprecation — hand-defined screener criteria panels (#8015) | Deprecated |
| [deprecations/8016](deprecations/8016-vocabulary-duplicates.md) | Deprecation ADR — vocabulary duplicate definitions retired (#8016) | Deprecated |
| [cto-hand-built-criteria-panels](deprecations/cto-hand-built-criteria-panels.md) | Deprecation: hand-built screener criteria panels | Deprecated |
| [cto-preset-adapters](deprecations/cto-preset-adapters.md) | Deprecation: DO-SQLite and in-memory screener preset adapters | Deprecated |
| [cto-vocabulary-duplicates](deprecations/cto-vocabulary-duplicates.md) | Deprecation: duplicate vocabulary definitions (sectors, filters, panels' hand lists) | Deprecated |

## integration

| ADR | Title | Status |
|-----|-------|--------|
| [integration/0003](integration/0003-messaging-port.md) | Queue-backed messaging: port-first, provider adapter + in-memory adapter | Accepted |
| [integration/0008](integration/0008-market-data-circuit-breakers.md) | Market data circuit breakers: port-first breaker Decorator over provider calls | Accepted |
| [integration/0025](integration/0025-web-search-provider-seam.md) | Web search behind a named-provider seam, fail-loud until enabled | Accepted |

## observability

| ADR | Title | Status |
|-----|-------|--------|
| [observability/0009](observability/0009-telemetry-calibration.md) | RSI Telemetry & Calibration Engine in D1 | Accepted |
| [observability/0011](observability/0011-observability-analytics-engine.md) | Aspect-oriented observability to Analytics Engine | Accepted |
| [observability/0018](observability/0018-caio-alignment-resource-instrumentation-1819.md) | CAIO alignment for #1819 resource instrumentation | Accepted |

## platform

| ADR | Title | Status |
|-----|-------|--------|
| [platform/0006](platform/0006-cloudflare-feature-flags.md) | Cloudflare feature flags: port-first architecture with Flagship adapter and fail-closed fallbacks | Accepted |
| [platform/0043](platform/0043-portable-core-wasm-target.md) | Portable core, thin platform shell, WASM as a target | Accepted |
| [platform/0046](platform/0046-portability-local-first.md) | Portability: local-first, no Cloudflare dependency except FOSS kits | Accepted |

## quality

| ADR | Title | Status |
|-----|-------|--------|
| [quality/0013](quality/0013-test-parity-harness.md) | Test-parity harness — baseline snapshots, behavior comparison, per-PR checklist | Accepted |

## scheduling

| ADR | Title | Status |
|-----|-------|--------|
| [scheduling/0016](scheduling/0016-scheduledagent-resource-rollup-alert-1819.md) | Resource rollup + 70% cap alert live on ScheduledAgent (#1819) | Accepted |
| [scheduling/0029](scheduling/0029-unified-schedule-store.md) | One unified schedule store, one run ledger, one management path | Accepted |
| [scheduling/0030](scheduling/0030-one-clock-sdk-alarms-watchdog.md) | One clock for scheduled work: SDK alarms on the agent, one Worker-cron watchdog | Accepted |
| [scheduling/0031](scheduling/0031-legacy-chain-per-stage-scheduling.md) | Legacy shard chain per-stage scheduling is mooted by the workflow-host migration | Accepted |
| [scheduling/0042](scheduling/0042-supratik-one-scheduler.md) | APPROVED as-is | Accepted |

## security

| ADR | Title | Status |
|-----|-------|--------|
| [security/0001](security/0001-derived-stable-identity.md) | Derived stable identity from (issuer, subject) | Accepted |
| [security/0012](security/0012-mcp-tool-permissions.md) | MCP tool permissions — per-tool scopes + cryptographic execution isolation | Accepted |
| [security/0036](security/0036-per-identity-genesis.md) | Per-identity genesis: one entry per user, explicit roles, configurable one-time rule | Accepted |
| [security/0039](security/0039-one-identity-resolution-path.md) | One identity-resolution path: the verified session is the authoritative caller identity | Accepted |
| [iaaa-decisions-1757](security/iaaa-decisions-1757.md) | IAAA decisions — decision record (#1757) | Accepted |

## Old path mapping

| Old path | New path |
|----------|----------|
| `docs/architecture/adr/0001-derived-stable-identity.md` | `docs/architecture/adr/security/0001-derived-stable-identity.md` |
| `docs/architecture/adr/0003-messaging-port.md` | `docs/architecture/adr/integration/0003-messaging-port.md` |
| `docs/architecture/adr/0004-screener-workflows.md` | `docs/architecture/adr/application/0004-screener-workflows.md` |
| `docs/architecture/adr/0004-ux-token-architecture-no-exemptions.md` | `docs/architecture/adr/UX/0004-ux-token-architecture-no-exemptions.md` |
| `docs/architecture/adr/0005-actor-port.md` | `docs/architecture/adr/agentic/0005-actor-port.md` |
| `docs/architecture/adr/0006-cloudflare-feature-flags.md` | `docs/architecture/adr/platform/0006-cloudflare-feature-flags.md` |
| `docs/architecture/adr/0007-hybrid-rag.md` | `docs/architecture/adr/data/0007-hybrid-rag.md` |
| `docs/architecture/adr/0008-market-data-circuit-breakers.md` | `docs/architecture/adr/integration/0008-market-data-circuit-breakers.md` |
| `docs/architecture/adr/0009-telemetry-calibration.md` | `docs/architecture/adr/observability/0009-telemetry-calibration.md` |
| `docs/architecture/adr/0010-llm-gateway-port.md` | `docs/architecture/adr/agentic/0010-llm-gateway-port.md` |
| `docs/architecture/adr/0011-observability-analytics-engine.md` | `docs/architecture/adr/observability/0011-observability-analytics-engine.md` |
| `docs/architecture/adr/0012-mcp-tool-permissions.md` | `docs/architecture/adr/security/0012-mcp-tool-permissions.md` |
| `docs/architecture/adr/0013-test-parity-harness.md` | `docs/architecture/adr/quality/0013-test-parity-harness.md` |
| `docs/architecture/adr/0014-chain-native-promotion-authority.md` | `docs/architecture/adr/cicd/0014-chain-native-promotion-authority.md` |
| `docs/architecture/adr/0016-scheduledagent-resource-rollup-alert-1819.md` | `docs/architecture/adr/scheduling/0016-scheduledagent-resource-rollup-alert-1819.md` |
| `docs/architecture/adr/0017-workflowport-is-not-a-dag.md` | `docs/architecture/adr/application/0017-workflowport-is-not-a-dag.md` |
| `docs/architecture/adr/0018-caio-alignment-resource-instrumentation-1819.md` | `docs/architecture/adr/observability/0018-caio-alignment-resource-instrumentation-1819.md` |
| `docs/architecture/adr/0019-enrichment-yahoo-alpaca.md` | `docs/architecture/adr/data/0019-enrichment-yahoo-alpaca.md` |
| `docs/architecture/adr/0021-chat-deferred-from-page-shell.md` | `docs/architecture/adr/UX/0021-chat-deferred-from-page-shell.md` |
| `docs/architecture/adr/0023-cross-domain-saga.md` | `docs/architecture/adr/application/0023-cross-domain-saga.md` |
| `docs/architecture/adr/0024-durable-turn-submissions.md` | `docs/architecture/adr/agentic/0024-durable-turn-submissions.md` |
| `docs/architecture/adr/0025-web-search-provider-seam.md` | `docs/architecture/adr/integration/0025-web-search-provider-seam.md` |
| `docs/architecture/adr/0026-cfpay-acceptance-decision.md` | `docs/architecture/adr/business/0026-cfpay-acceptance-decision.md` |
| `docs/architecture/adr/0027-one-stage-runner-contract.md` | `docs/architecture/adr/application/0027-one-stage-runner-contract.md` |
| `docs/architecture/adr/0028-aop-by-default.md` | `docs/architecture/adr/agentic/0028-aop-by-default.md` |
| `docs/architecture/adr/0030-one-clock-sdk-alarms-watchdog.md` | `docs/architecture/adr/scheduling/0030-one-clock-sdk-alarms-watchdog.md` |
| `docs/architecture/adr/0031-legacy-chain-per-stage-scheduling.md` | `docs/architecture/adr/scheduling/0031-legacy-chain-per-stage-scheduling.md` |
| `docs/architecture/adr/0034-cbo-api-layer.md` | `docs/architecture/adr/application/0034-cbo-api-layer.md` |
| `docs/architecture/adr/0037-deploy-version-host-identity.md` | `docs/architecture/adr/cicd/0037-deploy-version-host-identity.md` |
| `docs/architecture/adr/0038-one-job-pipeline-control-factory.md` | `docs/architecture/adr/cicd/0038-one-job-pipeline-control-factory.md` |
| `docs/architecture/adr/0039-one-report-body-access-point.md` | `docs/architecture/adr/application/0039-one-report-body-access-point.md` |
| `docs/architecture/adr/0042-supratik-one-scheduler.md` | `docs/architecture/adr/scheduling/0042-supratik-one-scheduler.md` |
| `docs/architecture/adr/0043-portable-core-wasm-target.md` | `docs/architecture/adr/platform/0043-portable-core-wasm-target.md` |
| `docs/architecture/adr/0046-portability-local-first.md` | `docs/architecture/adr/platform/0046-portability-local-first.md` |
| `docs/architecture/adr/0047-one-seeding-place.md` | `docs/architecture/adr/data/0047-one-seeding-place.md` |
| `docs/architecture/adr/data/0029-unified-schedule-store.md` | `docs/architecture/adr/scheduling/0029-unified-schedule-store.md` |
| `docs/architecture/adr/data/0036-per-identity-genesis.md` | `docs/architecture/adr/security/0036-per-identity-genesis.md` |
| `docs/architecture/adr/data/0039-one-identity-resolution-path.md` | `docs/architecture/adr/security/0039-one-identity-resolution-path.md` |
| `docs/architecture/adr/data/0045-metering-is-a-real-gate.md` | `docs/architecture/adr/business/0045-metering-is-a-real-gate.md` |

## Template

```markdown
# NNNN. Short title

- Status: proposed | accepted | superseded by <domain>/NNNN | deprecated
- Date: YYYY-MM-DD
- Deciders: (owner, agent, reviewers)
- Issue: #NNNN
- Implementing PR: #NNNN (main commit, when merged)

## Context

What problem forced a decision, and what constraints applied.

## Decision

What was decided, precisely enough to implement and to test against.

## Consequences

What follows from the decision, including known costs and warts.

## Alternatives considered

Each alternative and why it was rejected.
```

## Purpose

Architecture Decision Records, by architectural domain.

## What belongs here

ADR index and domain ADR folders.

## What does not belong here

Architecture documents themselves (domain folders).

## Contents summary

0 document(s) (definition/index only). Subfolders: UX, agentic, application, business, cicd, data, deprecations, integration, observability, platform, quality, scheduling, security. Full listing: generated [index.md](index.md).

## Relations

Each adr/<domain>/ mirrors its architecture domain. Overall structure: [architecture README](../README.md).
