---
type: index
owner: CEO-aimp
status: active
issue: "#8051"
---

# Architecture

Architecture is structure: components, planes, relationships, and flow.
Final taxonomy (owner-discussed structure, #8051):

```text
docs/architecture/
  index.md, README.md
  enterprise/ reference/ technical/ governance/
  domains/{business,product,application,code,data,integration,security,
           privacy,agentic,UX,platform,infrastructure/deployment,
           network,performance,observability,quality,cicd}
  foundations/{strategy,taxonomy,terminology,methodology,technology,
               topology,principles,approaches,frameworks,patterns,
               guidelines,blueprints,blocks}
  solution/<capability>-solution.md
  adr/ standards/ survey/ planning/{plan,evolution,transition}
```

## Domains and types

- [enterprise/](enterprise/README.md) — overall target structure; capability map generated from SupraReg.
- [domains/](domains/README.md) — each architectural domain, separate, none combined; just domain architecture.
- [foundations/](foundations/README.md) — strategy, taxonomy, terminology, methodology, technology, topology, principles, approaches, frameworks, patterns, guidelines, blueprints, blocks.
- [solution/](solution/README.md) — solution architecture per capability.
- [adr/](adr/README.md) — Architecture Decision Records by domain.
- [standards/](standards/README.md) — enforceable rules.
- [survey/](survey/README.md) — dated evidence.
- [planning/](planning/README.md) — plan, evolution, transition.
- [governance/](governance/README.md) — lifecycle control across foundations/domains/solutions.
- [reference/](reference/README.md) — lookup.
- [technical/](technical/README.md) — vendor home.

## Value of each type

| Type | What it is | What it enables | Consumer | Failure without it |
|---|---|---|---|---|
| standards | Enforceable rules | Mechanical conformance | Policy Gate, reviewers | Rules as opinion |
| governance | Lifecycle control | Decisions by right owner with evidence | Every lane | Scattered decisions, eternal exceptions |
| solution | Capability architecture | Buildable conforming design | Builders | Design invented in code |
| domain | Structural view per domain | One single source per domain | Domain designers | Overlap and scatter |
| ADR | Decision record | Why, recoverable later | Future maintainers | Decisions relitigated |
| survey | Dated evidence | Decisions on facts | Decision makers | Decisions on opinion |
| reference | Lookup material | Fast exact answers | Everyone | Answers re-derived |
| technical | Vendor catalogue | Vendor specifics contained | Implementers | Vendor terms everywhere |

## How the domains relate

Enterprise architecture (`enterprise/`, the ADD) is the overall structure;
domain folders (agentic, application, business, data, integration,
platform, product, security, UX, and the rest) carry just their domain
architecture. The relations between the folder types, by verb:

- **Foundations constrain** — strategy, principles, approaches,
  frameworks, patterns, guidelines, and blueprints constrain every domain
  architecture and solution before it is designed.
- **Solutions conform** — solution/design documents (`solution/`, one per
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
  document (`solution/`), where the solution conforms to enterprise and
  domain architecture.

## Reference and technical — decided homes

- `reference/` is vocabulary/lookup only. It is **not** reference
  architecture: no target shapes or architecture decisions live there.
- `technical/` is the one vendor/technology home. **No architecture
  lives there**; technical documents realize neutral architecture.
- Domains carry just domain architecture. There are no per-domain
  reference-architecture or technical-architecture documents.
- Retention lives in `domains/data/retention.md`.
- Scheduling lives in the SupraTik solution (`solution/supratik-solution.md`); legacy `scheduling/`
  holds existing records until consolidated there.

## What belongs here

Architecture structure documents in their domain folder, each folder
with a README (purpose, belongs, does-not-belong, contents, relations)
and a generated `index.md` (`npm run docs:index`).

## What does not belong here

Loose documents at this root (only `index.md` and this README),
vendor/technology content outside `technical/`, delivery plans
(`docs/plans/`), and duplicate copies of documents owned by a domain.
