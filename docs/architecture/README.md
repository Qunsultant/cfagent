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

- [UX/](domains/UX/README.md) — User-experience architecture: surfaces, navigation, interaction structure.
- [adr/](adr/README.md) — Architecture Decision Records, by architectural domain.
- [agentic/](domains/agentic/README.md) — Agentic architecture: agent roles, coordination, reasoning/control planes.
- [application/](domains/application/README.md) — Application architecture: services, doors, runtime composition.
- [approaches/](foundations/approaches/README.md) — Named approaches: how a class of problem is tackled.
- [blocks/](blocks/README.md) — Building blocks: composable architectural units.
- [blueprints/](foundations/blueprints/README.md) — Complete reusable target shapes for a class of thing.
- [business/](domains/business/README.md) — Business architecture: capabilities, workflows, value streams.
- [cicd/](domains/cicd/README.md) — CI/CD architecture: build, verify, deliver, release structure.
- [code/](domains/code/README.md) — Code architecture: structure and organization of the codebase.
- [data/](domains/data/README.md) — Data architecture: stores, flows, ownership, retention.
- [design/](design/README.md) — Design documents: how specific capabilities/features are designed.
- [enterprise/](enterprise/README.md) — Enterprise architecture: overall target structure (ADD).
- [evolution/](planning/evolution/README.md) — Architecture evolution: how the architecture changes over time.
- [frameworks/](foundations/frameworks/README.md) — Frameworks: structured ways of thinking/building.
- [guidelines/](foundations/guidelines/README.md) — Guidelines: advice with rationale, not enforceable rules.
- [infrastructure/](domains/infrastructure/README.md) — Infrastructure architecture: platform/runtime structure.
- [integration/](domains/integration/README.md) — Integration architecture: how systems/capabilities connect.
- [network/](domains/network/README.md) — Network architecture.
- [observability/](domains/observability/README.md) — Observability architecture: telemetry, tracing, audit signals.
- [patterns/](foundations/patterns/README.md) — Proven reusable solutions to recurring problems.
- [performance/](domains/performance/README.md) — Performance architecture and analysis.
- [plan/](planning/plan/README.md) — Architecture planning artifacts (not delivery plans).
- [platform/](domains/platform/README.md) — Platform architecture: SupraHub platform structure.
- [principles/](foundations/principles/README.md) — Architectural principles: rules that must always hold.
- [privacy/](domains/privacy/README.md) — Privacy architecture.
- [product/](domains/product/README.md) — Product architecture: product structure and surfaces.
- [quality/](domains/quality/README.md) — Quality architecture: verification and quality structure.
- [reference/](reference/README.md) — Reference lookup: vocabulary and factual reference material. NOT reference architecture — no target shapes or architecture decisions live here.
- [retention/](retention/README.md) — Retention records. Target home: data architecture — retention belongs in data/.
- [scheduling/](scheduling/README.md) — Scheduling architecture records. Target home: SupraTik solution/design — scheduling belongs to SupraTik.
- [security/](domains/security/README.md) — Security architecture: identity, authorization, trust boundaries.
- [standards/](standards/README.md) — Standards: enforceable rules derived from architecture.
- [strategy/](foundations/strategy/README.md) — Architecture strategy.
- [survey/](survey/README.md) — Surveys: dated research/snapshot records.
- [technical/](technical/README.md) — The one vendor/technology home. No architecture lives here.
- [transition/](planning/transition/README.md) — Transition architecture: deprecations and migration state.

## How the domains relate

Enterprise architecture (`enterprise/`, the ADD) is the overall structure;
domain folders (agentic, application, business, data, integration,
platform, product, security, UX, and the rest) carry just their domain
architecture. The relations between the folder types, by verb:

- **Foundations constrain** — strategy, principles, approaches,
  frameworks, patterns, guidelines, and blueprints constrain every domain
  architecture and solution before it is designed.
- **Solutions conform** — solution/design documents (`design/`, one per
  capability) conform to the enterprise architecture and their domain
  architectures; a solution that cannot conform raises an ADR or an
  exception, it does not silently diverge.
- **Standards enforce** — `standards/` makes architecture rules
  enforceable; principles state rules that must always hold, guidelines
  advise, patterns give reusable solutions, blueprints give complete
  target shapes, approaches and frameworks structure how problems are
  tackled.
- **Governance controls** — architecture governance controls the
  lifecycle: who decides, review gates, conformance checks, and
  exceptions across foundations, domains, and solutions.
- **Planning sequences** — plan, evolution, and transition sequence
  change over time: evolution is direction, transition is the migration
  path from current to target.
- **ADR records decisions** — `adr/<domain>/` records decisions,
  mirroring the domain they decide, with deprecations for what was
  built unnecessary.
- **Surveys provide dated evidence** — `survey/` holds dated evidence,
  never current truth where a domain document exists.
- **Reference is lookup** — `reference/` is vocabulary/lookup only, not
  reference architecture.
- **Technical is the vendor home** — `technical/` is the one
  vendor/technology home and owns no architecture.

## Diagram homes

Diagrams are code — Mermaid or PlantUML in the owning document, never
binary images checked in beside it. A diagram lives where its subject
is owned:

- **BPMN / process diagrams** — business domain (`business/`; under the
  discussed taxonomy, `domains/business/`): the process is a business
  structure, so its diagram is business architecture.
- **Capability / sub-capability map** — enterprise (`enterprise/`):
  the whole-platform map, generated from the SupraReg catalogue, never
  hand-maintained.
- **UML by level** — enterprise context diagrams in `enterprise/`
  (system context, external actors); domain structure diagrams
  (component/class structure of a domain) in that domain folder;
  solution sequence/class diagrams in the capability solution/design
  document (`design/`), where the solution conforms to enterprise and
  domain architecture.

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
