---
type: index
owner: CEO-aimp
status: active
issue: "#8051"
---

# Architecture

Architecture is structure: components, planes, relationships, and flow.
Standards are the enforceable rules derived from it. Design documents
live in `design/`. This README describes every architecture domain/type,
its purpose, and how the domains relate.

## Domains and types

- [UX/](UX/README.md) — User-experience architecture: surfaces, navigation, interaction structure.
- [adr/](adr/README.md) — Architecture Decision Records, by architectural domain.
- [agentic/](agentic/README.md) — Agentic architecture: agent roles, coordination, reasoning/control planes.
- [application/](application/README.md) — Application architecture: services, doors, runtime composition.
- [approaches/](approaches/README.md) — Named approaches: how a class of problem is tackled.
- [blocks/](blocks/README.md) — Building blocks: composable architectural units.
- [blueprints/](blueprints/README.md) — Complete reusable target shapes for a class of thing.
- [business/](business/README.md) — Business architecture: capabilities, workflows, value streams.
- [cicd/](cicd/README.md) — CI/CD architecture: build, verify, deliver, release structure.
- [code/](code/README.md) — Code architecture: structure and organization of the codebase.
- [data/](data/README.md) — Data architecture: stores, flows, ownership, retention.
- [design/](design/README.md) — Design documents: how specific capabilities/features are designed.
- [enterprise/](enterprise/README.md) — Enterprise architecture: overall target structure (ADD).
- [evolution/](evolution/README.md) — Architecture evolution: how the architecture changes over time.
- [frameworks/](frameworks/README.md) — Frameworks: structured ways of thinking/building.
- [guidelines/](guidelines/README.md) — Guidelines: advice with rationale, not enforceable rules.
- [infrastructure/](infrastructure/README.md) — Infrastructure architecture: platform/runtime structure.
- [integration/](integration/README.md) — Integration architecture: how systems/capabilities connect.
- [network/](network/README.md) — Network architecture.
- [observability/](observability/README.md) — Observability architecture: telemetry, tracing, audit signals.
- [patterns/](patterns/README.md) — Proven reusable solutions to recurring problems.
- [performance/](performance/README.md) — Performance architecture and analysis.
- [plan/](plan/README.md) — Architecture planning artifacts (not delivery plans).
- [platform/](platform/README.md) — Platform architecture: SupraHub platform structure.
- [principles/](principles/README.md) — Architectural principles: rules that must always hold.
- [privacy/](privacy/README.md) — Privacy architecture.
- [product/](product/README.md) — Product architecture: product structure and surfaces.
- [quality/](quality/README.md) — Quality architecture: verification and quality structure.
- [reference/](reference/README.md) — Reference lookup: vocabulary and factual reference material. NOT reference architecture — no target shapes or architecture decisions live here.
- [retention/](retention/README.md) — Retention records. Target home: data architecture — retention belongs in data/.
- [scheduling/](scheduling/README.md) — Scheduling architecture records. Target home: SupraTik solution/design — scheduling belongs to SupraTik.
- [security/](security/README.md) — Security architecture: identity, authorization, trust boundaries.
- [standards/](standards/README.md) — Standards: enforceable rules derived from architecture.
- [strategy/](strategy/README.md) — Architecture strategy.
- [survey/](survey/README.md) — Surveys: dated research/snapshot records.
- [technical/](technical/README.md) — The one vendor/technology home. No architecture lives here.
- [transition/](transition/README.md) — Transition architecture: deprecations and migration state.

## How the domains relate

Enterprise architecture (`enterprise/`, the ADD) is the overall structure;
domain folders (agentic, application, business, data, integration,
platform, product, security, UX, and the rest) carry just their domain
architecture. Decisions are recorded in `adr/<domain>/`, mirroring the
domain they decide. `design/` holds how specific capabilities are
designed within that structure. `standards/` makes architecture rules
enforceable; `principles/` states rules that must always hold;
`guidelines/` advises; `patterns/` gives reusable solutions;
`blueprints/` gives complete target shapes; `approaches/` and
`frameworks/` structure how problems are tackled. `survey/` holds dated
evidence, never current truth where a domain document exists.
`transition/` and `evolution/` record how architecture changes.

## Reference and technical — decided homes

- `reference/` is vocabulary/lookup only. It is **not** reference
  architecture: no target shapes or architecture decisions live there.
- `technical/` is the one vendor/technology home. **No architecture
  lives there**; technical documents realize neutral architecture.
- Domains carry just domain architecture. There are no per-domain
  reference-architecture or technical-architecture documents.
- Retention belongs in `data/`; `retention/` is a legacy location.
- Scheduling belongs to the SupraTik solution/design; `scheduling/`
  holds existing records until consolidated there.

## What belongs here

Architecture structure documents in their domain folder, each folder
with a README (purpose, belongs, does-not-belong, contents, relations)
and a generated `index.md` (`npm run docs:index`).

## What does not belong here

Loose documents at this root (only `index.md` and this README),
vendor/technology content outside `technical/`, delivery plans
(`docs/plans/`), and duplicate copies of documents owned by a domain.
