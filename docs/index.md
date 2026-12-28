---
type: index
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2, ISO-27001]
links:
  document-index: agents/document-index.md
  documentation: documentation/index.md
  supraone: supra/supraone.md
  supraone-communication: supra/supraone.md
  adr: architecture/adr/index.md
issue: "#8187"
---

# Documentation — Master Entry

This is the single entry point for all SupraLab / SupraHub / SupraStack
documentation. If a document is not reachable from here — directly or
through one of the indexes below — it is **unindexed**, and an unindexed
document is a governance failure (see
[agents/document-index.md](agents/document-index.md)).

Do not create a parallel entry point. New hubs, capabilities, and document
sets are added here, in the same PR that creates them.

## Indexes

| Index                         | Covers                                                                                         | Link                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Document index (rules)        | Hierarchy, naming, homes, PR update matrix, consolidation mandate, metadata                    | [agents/document-index.md](agents/document-index.md)                       |
| Documentation                 | Process, standards, templates, and impact/synchronization/completion for writing documentation | [documentation/index.md](documentation/index.md)                           |
| Collaboration                 | Structured identity, handoffs, event routes, canonical state, autonomy envelopes               | [supra/supraone.md](supra/supraone.md)                                     |
| Communication                 | Channels, continuous monitoring, daily summary and plan, merge-window convention               | [supra/supraone.md](supra/supraone.md)                                     |
| Architecture Decision Records | Per-domain ADR index — never flat                                                              | [architecture/adr/index.md](architecture/adr/index.md)                     |
| Architecture standards        | Platform architecture standards (extended by documentation standards)                          | [architecture/standards/standards.md](architecture/standards/standards.md) |
| Supra model                   | `docs/supra/` — platform model, SupraWays, capability catalogue                                | [supra/](supra/)                                                           |
| Archive                       | Consolidated sources, path-mirrored, after consolidation                                       | [../archive/](../archive/)                                                 |

## Standards by aspect

The aspect catalogue is the one listing of platform standards by system
aspect; each aspect has one normative document, one owner capability,
named enforcement, and named evidence.

| Aspect                               | Normative document                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Catalogue (all aspects)              | [architecture/standards/standards.md](architecture/standards/standards.md)                                               |
| Enterprise architecture and strategy | [architecture/standards/enterprise-architecture-standard.md](architecture/standards/enterprise-architecture-standard.md) |
| Business and requirements            | [architecture/standards/business-requirements-standard.md](architecture/standards/business-requirements-standard.md)     |
| Application and integration          | [architecture/solution/suprahub-solution.md](architecture/solution/suprahub-solution.md)                                 |
| Data                                 | [architecture/standards/data-standard.md](architecture/standards/data-standard.md)                                       |
| Identity and security                | [architecture/standards/identity-security-standard.md](architecture/standards/identity-security-standard.md)             |
| Quality assurance / IV&V             | [architecture/standards/quality-assurance-standard.md](architecture/standards/quality-assurance-standard.md)             |
| Agentic AI                           | [architecture/standards/agentic-ai-standard.md](architecture/standards/agentic-ai-standard.md)                           |
| UX and accessibility                 | [architecture/standards/ux-accessibility-standard.md](architecture/standards/ux-accessibility-standard.md)               |
| Observability                        | [architecture/standards/observability-standard.md](architecture/standards/observability-standard.md)                     |
| Operations and release               | [architecture/standards/operations-release-standard.md](architecture/standards/operations-release-standard.md)           |
| Privacy and regulatory               | [architecture/standards/privacy-regulatory-standard.md](architecture/standards/privacy-regulatory-standard.md)           |
| Documentation                        | [architecture/standards/documentation-standard.md](architecture/standards/documentation-standard.md)                     |
| Supply chain                         | [architecture/standards/supply-chain-standard.md](architecture/standards/supply-chain-standard.md)                       |

## Architecture and design by type

Architecture is structure — components, planes, relationships, and
flow. A standard is enforceable rules. Design documents live in
`architecture/solution/`, never as sections of an architecture
document. Agentic structure lives in the agentic architecture, not in
the agentic standard.

| Kind                   | Document                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overall architecture   | [architecture/enterprise/ADD.md](architecture/enterprise/ADD.md) (§16 consolidated target architecture; §10.1 fifteen-factor numbering authority) |
| Agentic architecture   | [architecture/agentic/agentic-architecture.md](architecture/agentic/agentic-architecture.md) (§11 consolidated agentic structure)                 |
| Agentic product design | [architecture/solution/agentic-product-solution.md](architecture/solution/agentic-product-solution.md)                                            |
| UX design              | [architecture/solution/ux-solution.md](architecture/solution/ux-solution.md)                                                                      |
| UX architecture        | [architecture/UX/ux-architecture.md](architecture/UX/ux-architecture.md)                                                                          |
| Enforceable rules      | [architecture/standards/standards.md](architecture/standards/standards.md) catalogue, one standard per aspect                                     |

## Architecture taxonomy

Each kind of architecture document has one specific folder under
`docs/architecture/`, with a `README.md` entry stating its purpose, what
belongs, and what does not. All of these are vendor-independent and
technology-neutral; vendor, technology, and product information lives
only in [architecture/technical/](architecture/technical/README.md) or in
documentation explicitly marked technical.

| Folder     | Holds                                                  | Entry                                                                                                                                           |
| ---------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Strategy   | Direction and choices per domain                       | [architecture/strategy/](architecture/strategy/)                                                                                                |
| Blueprints | Complete reusable target shapes                        | [architecture/blueprints/README.md](architecture/blueprints/README.md)                                                                          |
| Guidelines | Directed advice for recurring decisions                | [architecture/guidelines/README.md](architecture/guidelines/README.md); [capability residency](architecture/guidelines/capability-residency.md) |
| Frameworks | Adopted frameworks, mappings, assessment methods       | [architecture/frameworks/README.md](architecture/frameworks/README.md)                                                                          |
| Patterns   | Proven reusable solutions with consequences            | [architecture/patterns/README.md](architecture/patterns/README.md)                                                                              |
| Approaches | Chosen ways of tackling classes of work                | [architecture/approaches/README.md](architecture/approaches/README.md)                                                                          |
| Principles | Unconditional platform rules with enforcement          | [architecture/principles/README.md](architecture/principles/README.md)                                                                          |
| Technical  | The one home for vendor/technology/product information | [architecture/technical/README.md](architecture/technical/README.md)                                                                            |

## Document homes (no loose documents)

No document sits loose at the `docs/` root (only this index) or at the
`docs/architecture/` root; each document lives in its home folder below
(documentation reorganization slice 5, #8051).

| Document                                                      | Home                                                                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Analysis and execution workflows                              | [architecture/business/analysis-and-execution-workflows.md](architecture/business/analysis-and-execution-workflows.md)                 |
| Broker parity matrix                                          | [architecture/business/broker-parity-matrix.md](architecture/business/broker-parity-matrix.md)                                         |
| Scheduling and engine tuning (technical)                      | [architecture/technical/scheduling-and-engine-tuning.md](architecture/technical/scheduling-and-engine-tuning.md)                       |
| System configuration tiers and models (technical)             | [architecture/technical/system-config-tiers-and-models.md](architecture/technical/system-config-tiers-and-models.md)                   |
| Compliance review / financial disclaimer                      | [compliance/compliance.md](compliance/compliance.md); [compliance/disclaimer.md](compliance/disclaimer.md)                             |
| External APIs and endpoints directory                         | [architecture/integration/external-apis-and-endpoints-directory.md](architecture/integration/external-apis-and-endpoints-directory.md) |
| Observability                                                 | [architecture/observability/observability.md](architecture/observability/observability.md)                                             |
| Threat model                                                  | [architecture/security/threat-model.md](architecture/security/threat-model.md)                                                         |
| Asynchronous capability execution                             | [architecture/platform/async-capabilities.md](architecture/platform/async-capabilities.md)                                             |
| Autopilot policy enforcement                                  | [architecture/agentic/autopilot-policy-enforcement.md](architecture/agentic/autopilot-policy-enforcement.md)                           |
| Knowledge-corpus seed manifest                                | [../src/supra/suprakno/seeds/knowledge-corpus-seed-manifest.json](../src/supra/suprakno/seeds/knowledge-corpus-seed-manifest.json)     |
| Selective testing strategy                                    | [architecture/cicd/selective-testing-strategy.md](architecture/cicd/selective-testing-strategy.md)                                     |
| Feed-run residency and scheduled silence                      | [architecture/solution/supratik-solution.md](architecture/solution/supratik-solution.md)                                               |
| One-Way Register                                              | [architecture/enterprise/one-way-register.md](architecture/enterprise/one-way-register.md)                                             |
| Server refactor contract                                      | [architecture/application/server-refactor-contract.md](architecture/application/server-refactor-contract.md)                           |
| Quota plan (move only; plans reorganization is the last item) | [plans/KV_QUOTA_PLAN.md](plans/KV_QUOTA_PLAN.md)                                                                                       |

## Hubs

Every hub has exactly three hub-level documents — plans, architecture,
design — named `<hub>-plans.md`, `<hub>-architecture.md`, and
`<hub>-design.md`, plus its hub document and the owning lane's
fleet-memory document, in the homes defined in
[agents/document-index.md](agents/document-index.md#hub-document-naming-and-homes).
Capability chapters live inside the hub architecture/solution documents;
capability documents themselves are **not absorbed** (see below).

SecHub is the first instance of this pattern; every other hub follows it.

| Hub    | Owner lane | Plans                                          | Architecture                                                                                 | Design                                                                               | Hub                                          | Fleet memory                                                         | Status                                       |
| ------ | ---------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------- |
| SecHub | CISO-bhdm  | [plans/sechub-plans.md](plans/sechub-plans.md) | [architecture/security/sechub-architecture.md](architecture/security/sechub-architecture.md) | [architecture/solution/sechub-solution.md](architecture/solution/sechub-solution.md) | [supra/hubs/sechub.md](supra/hubs/sechub.md) | [agents/fleet-memory/ciso-bhdm.md](agents/fleet-memory/ciso-bhdm.md) | First instance                               |
| OrgHub | CEO-aimp   | `plans/orghub-plans.md`                        | `architecture/strategy/orghub-architecture.md`                                               | `architecture/solution/orghub-solution.md`                                           | [supra/hubs/orghub.md](supra/hubs/orghub.md) | —                                                                    | Hub document consolidated 2026-12-22 (#8051) |
| TekHub | CTO lane   | `plans/tekhub-plans.md`                        | `architecture/technology/tekhub-architecture.md`                                             | `architecture/solution/tekhub-solution.md`                                           | [supra/hubs/tekhub.md](supra/hubs/tekhub.md) | —                                                                    | Hub document consolidated 2026-12-22 (#8051) |
| FinHub | CFO lane   | `plans/finhub-plans.md`                        | `architecture/finance/finhub-architecture.md`                                                | `architecture/solution/finhub-solution.md`                                           | —                                            | —                                                                    | Follows SecHub pattern                       |
| OpsHub | COO lane   | `plans/opshub-plans.md`                        | `architecture/operations/opshub-architecture.md`                                             | `architecture/solution/opshub-solution.md`                                           | [supra/hubs/opshub.md](supra/hubs/opshub.md) | —                                                                    | Hub document consolidated 2026-12-22 (#8051) |
| ExpHub | CPO lane   | `plans/exphub-plans.md`                        | `architecture/experience/exphub-architecture.md`                                             | `architecture/solution/exphub-solution.md`                                           | [supra/hubs/exphub.md](supra/hubs/exphub.md) | —                                                                    | Follows SecHub pattern                       |
| WisHub | CDO lane   | `plans/wishub-plans.md`                        | `architecture/data/wishub-architecture.md`                                                   | `architecture/solution/wishub-solution.md`                                           | —                                            | —                                                                    | Follows SecHub pattern                       |
| InvHub | CIO lane   | `plans/invhub-plans.md`                        | `architecture/investment/invhub-architecture.md`                                             | `architecture/solution/invhub-solution.md`                                           | [supra/hubs/invhub.md](supra/hubs/invhub.md) | —                                                                    | Follows SecHub pattern                       |
| GRCHub | CLO lane   | `plans/grchub-plans.md`                        | `architecture/governance/grchub-architecture.md`                                             | `architecture/solution/grchub-solution.md`                                           | —                                            | —                                                                    | Follows SecHub pattern                       |
| BizHub | CBO lane   | `plans/bizhub-plans.md`                        | `architecture/business/bizhub-architecture.md`                                               | `architecture/solution/bizhub-solution.md`                                           | [supra/hubs/bizhub.md](supra/hubs/bizhub.md) | —                                                                    | Hub document consolidated 2026-12-22 (#8051) |
| RSIHub | CAIO lane  | `plans/rsihub-plans.md`                        | `architecture/ai/rsihub-architecture.md`                                                     | `architecture/solution/rsihub-solution.md`                                           | —                                            | —                                                                    | Follows SecHub pattern                       |

A hub row is added (or its status changed from "follows" to linked) in the
same PR that creates that hub's plans document. Plans come first: the plans
document lists the architecture and design documents to be created.

## Capabilities (grouped by hub)

Capability documents keep their own homes and are linked — never absorbed
into hub documents. Each capability has one document set, one owner, and a
chapter (summary + link) in its hub's architecture and design documents.

### SecHub

| Capability | Capability document                    | SupraWay                                                                     |
| ---------- | -------------------------------------- | ---------------------------------------------------------------------------- |
| SupraSec   | [supra/suprasec.md](supra/suprasec.md) | [supra/supraways/suprasec-supraway.md](supra/supraways/suprasec-supraway.md) |
| SupraAud   | [supra/supraaud.md](supra/supraaud.md) | [supra/supraways/supraaud-supraway.md](supra/supraways/supraaud-supraway.md) |
| SupraIVV   | [supra/supraivv.md](supra/supraivv.md) | [supra/supraways/supraivv-supraway.md](supra/supraways/supraivv-supraway.md) |
| SupraWho   | [supra/suprawho.md](supra/suprawho.md) | [supra/supraways/suprawho-supraway.md](supra/supraways/suprawho-supraway.md) |

### Other hubs

Capabilities of TekHub, FinHub, OpsHub, ExpHub, WisHub, InvHub, GRCHub,
BizHub, and RSIHub are listed, grouped by hub, as each hub's plans document
lands — following the SecHub pattern above. Until then their capability
documents remain reachable through `docs/supra/` and must not be duplicated
here.

## Archive

Consolidated source documents move to repo-root `archive/`, **path-mirrored**
(the archived path mirrors the original `docs/…` path), only **after**
consolidation into plans/architecture/solution and a reference sweep proving
zero stale pointers. Nothing is archived before it is consolidated, and
nothing is simply deleted. See
[documentation/process.md](documentation/process.md).

## Rules

The binding rules for this tree — hierarchy, naming, homes, the PR update
matrix, the mandatory consolidation rule, `todo/` handling, ADR placement,
and the metadata header — are in
[agents/document-index.md](agents/document-index.md). The lifecycle is in
[documentation/process.md](documentation/process.md); the standards every
document conforms to are in
[documentation/standards.md](documentation/standards.md); templates are in
[documentation/templates/](documentation/templates/).

---

#CISO-bhdm — Issue #8121

<!-- BEGIN GENERATED DOCUMENT INDEX (#8051) -->

## Generated index

Generated by `scripts/generate/generate-document-index.mjs` from the folder tree and frontmatter; do not hand-edit between the markers. Regenerate with `npm run docs:index` whenever documents are added, moved, renamed, or removed.

### Subfolders

| Folder         | Index                                            |
| -------------- | ------------------------------------------------ |
| agentic-org/   | [agentic-org/index.md](agentic-org/index.md)     |
| agents/        | [agents/index.md](agents/index.md)               |
| architecture/  | [architecture/index.md](architecture/index.md)   |
| business/      | [business/index.md](business/index.md)           |
| ci-staged/     | [ci-staged/index.md](ci-staged/index.md)         |
| compliance/    | [compliance/index.md](compliance/index.md)       |
| documentation/ | [documentation/index.md](documentation/index.md) |
| operations/    | [operations/index.md](operations/index.md)       |
| patches/       | [patches/index.md](patches/index.md)             |
| plans/         | [plans/index.md](plans/index.md)                 |
| research/      | [research/index.md](research/index.md)           |
| specs/         | [specs/index.md](specs/index.md)                 |
| supra/         | [supra/index.md](supra/index.md)                 |

### Documents

No documents in this folder; see subfolders above.

## Generated folder index

Every folder under `docs/` has its own generated `index.md` listing its documents exactly once; this master section links every folder index, so every document is reachable from here.

Folders: 123. Documents listed in folder indexes: 835.

| Folder                                                              | Documents | Index                                                                                                                                            |
| ------------------------------------------------------------------- | --------: | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| docs/                                                               |         0 | [index.md](index.md)                                                                                                                             |
| docs/agentic-org/                                                   |        14 | [agentic-org/index.md](agentic-org/index.md)                                                                                                     |
| docs/agents/                                                        |        17 | [agents/index.md](agents/index.md)                                                                                                               |
| docs/agents/fleet-memory/                                           |         5 | [agents/fleet-memory/index.md](agents/fleet-memory/index.md)                                                                                     |
| docs/architecture/                                                  |         1 | [architecture/index.md](architecture/index.md)                                                                                                   |
| docs/architecture/adr/                                              |         1 | [architecture/adr/index.md](architecture/adr/index.md)                                                                                           |
| docs/architecture/adr/UX/                                           |         3 | [architecture/adr/UX/index.md](architecture/adr/UX/index.md)                                                                                     |
| docs/architecture/adr/agentic/                                      |         5 | [architecture/adr/agentic/index.md](architecture/adr/agentic/index.md)                                                                           |
| docs/architecture/adr/application/                                  |         7 | [architecture/adr/application/index.md](architecture/adr/application/index.md)                                                                   |
| docs/architecture/adr/business/                                     |         3 | [architecture/adr/business/index.md](architecture/adr/business/index.md)                                                                         |
| docs/architecture/adr/cicd/                                         |         4 | [architecture/adr/cicd/index.md](architecture/adr/cicd/index.md)                                                                                 |
| docs/architecture/adr/data/                                         |        15 | [architecture/adr/data/index.md](architecture/adr/data/index.md)                                                                                 |
| docs/architecture/adr/deprecations/                                 |         8 | [architecture/adr/deprecations/index.md](architecture/adr/deprecations/index.md)                                                                 |
| docs/architecture/adr/integration/                                  |         4 | [architecture/adr/integration/index.md](architecture/adr/integration/index.md)                                                                   |
| docs/architecture/adr/observability/                                |         4 | [architecture/adr/observability/index.md](architecture/adr/observability/index.md)                                                               |
| docs/architecture/adr/platform/                                     |         5 | [architecture/adr/platform/index.md](architecture/adr/platform/index.md)                                                                         |
| docs/architecture/adr/quality/                                      |         2 | [architecture/adr/quality/index.md](architecture/adr/quality/index.md)                                                                           |
| docs/architecture/adr/scheduling/                                   |         6 | [architecture/adr/scheduling/index.md](architecture/adr/scheduling/index.md)                                                                     |
| docs/architecture/adr/security/                                     |         6 | [architecture/adr/security/index.md](architecture/adr/security/index.md)                                                                         |
| docs/architecture/approaches/                                       |         1 | [architecture/approaches/index.md](architecture/approaches/index.md)                                                                             |
| docs/architecture/blueprints/                                       |         1 | [architecture/blueprints/index.md](architecture/blueprints/index.md)                                                                             |
| docs/architecture/domains/                                          |         1 | [architecture/domains/index.md](architecture/domains/index.md)                                                                                   |
| docs/architecture/domains/UX/                                       |        15 | [architecture/domains/UX/index.md](architecture/domains/UX/index.md)                                                                             |
| docs/architecture/domains/agentic/                                  |        26 | [architecture/domains/agentic/index.md](architecture/domains/agentic/index.md)                                                                   |
| docs/architecture/domains/application/                              |        11 | [architecture/domains/application/index.md](architecture/domains/application/index.md)                                                           |
| docs/architecture/domains/business/                                 |        20 | [architecture/domains/business/index.md](architecture/domains/business/index.md)                                                                 |
| docs/architecture/domains/business/assessment/                      |         2 | [architecture/domains/business/assessment/index.md](architecture/domains/business/assessment/index.md)                                           |
| docs/architecture/domains/cicd/                                     |         5 | [architecture/domains/cicd/index.md](architecture/domains/cicd/index.md)                                                                         |
| docs/architecture/domains/code/                                     |        21 | [architecture/domains/code/index.md](architecture/domains/code/index.md)                                                                         |
| docs/architecture/domains/data/                                     |        20 | [architecture/domains/data/index.md](architecture/domains/data/index.md)                                                                         |
| docs/architecture/domains/data/assessment/                          |         2 | [architecture/domains/data/assessment/index.md](architecture/domains/data/assessment/index.md)                                                   |
| docs/architecture/domains/infrastructure/                           |         3 | [architecture/domains/infrastructure/index.md](architecture/domains/infrastructure/index.md)                                                     |
| docs/architecture/domains/infrastructure/deployment/                |         1 | [architecture/domains/infrastructure/deployment/index.md](architecture/domains/infrastructure/deployment/index.md)                               |
| docs/architecture/domains/integration/                              |         3 | [architecture/domains/integration/index.md](architecture/domains/integration/index.md)                                                           |
| docs/architecture/domains/network/                                  |         2 | [architecture/domains/network/index.md](architecture/domains/network/index.md)                                                                   |
| docs/architecture/domains/observability/                            |         6 | [architecture/domains/observability/index.md](architecture/domains/observability/index.md)                                                       |
| docs/architecture/domains/performance/                              |         4 | [architecture/domains/performance/index.md](architecture/domains/performance/index.md)                                                           |
| docs/architecture/domains/platform/                                 |         3 | [architecture/domains/platform/index.md](architecture/domains/platform/index.md)                                                                 |
| docs/architecture/domains/privacy/                                  |         2 | [architecture/domains/privacy/index.md](architecture/domains/privacy/index.md)                                                                   |
| docs/architecture/domains/privacy/assessment/                       |         2 | [architecture/domains/privacy/assessment/index.md](architecture/domains/privacy/assessment/index.md)                                             |
| docs/architecture/domains/product/                                  |         7 | [architecture/domains/product/index.md](architecture/domains/product/index.md)                                                                   |
| docs/architecture/domains/product/assessment/                       |         2 | [architecture/domains/product/assessment/index.md](architecture/domains/product/assessment/index.md)                                             |
| docs/architecture/domains/quality/                                  |         2 | [architecture/domains/quality/index.md](architecture/domains/quality/index.md)                                                                   |
| docs/architecture/domains/security/                                 |         3 | [architecture/domains/security/index.md](architecture/domains/security/index.md)                                                                 |
| docs/architecture/domains/security/todo/                            |         1 | [architecture/domains/security/todo/index.md](architecture/domains/security/todo/index.md)                                                       |
| docs/architecture/domains/security/todo/measurements/               |         4 | [architecture/domains/security/todo/measurements/index.md](architecture/domains/security/todo/measurements/index.md)                             |
| docs/architecture/domains/security/todo/other-lane/                 |        16 | [architecture/domains/security/todo/other-lane/index.md](architecture/domains/security/todo/other-lane/index.md)                                 |
| docs/architecture/domains/security/todo/records/                    |        15 | [architecture/domains/security/todo/records/index.md](architecture/domains/security/todo/records/index.md)                                       |
| docs/architecture/enterprise/                                       |         9 | [architecture/enterprise/index.md](architecture/enterprise/index.md)                                                                             |
| docs/architecture/enterprise/assessment/                            |         4 | [architecture/enterprise/assessment/index.md](architecture/enterprise/assessment/index.md)                                                       |
| docs/architecture/foundations/                                      |         1 | [architecture/foundations/index.md](architecture/foundations/index.md)                                                                           |
| docs/architecture/foundations/approaches/                           |         1 | [architecture/foundations/approaches/index.md](architecture/foundations/approaches/index.md)                                                     |
| docs/architecture/foundations/blocks/                               |         3 | [architecture/foundations/blocks/index.md](architecture/foundations/blocks/index.md)                                                             |
| docs/architecture/foundations/blueprints/                           |         3 | [architecture/foundations/blueprints/index.md](architecture/foundations/blueprints/index.md)                                                     |
| docs/architecture/foundations/frameworks/                           |         1 | [architecture/foundations/frameworks/index.md](architecture/foundations/frameworks/index.md)                                                     |
| docs/architecture/foundations/guidelines/                           |         2 | [architecture/foundations/guidelines/index.md](architecture/foundations/guidelines/index.md)                                                     |
| docs/architecture/foundations/methodology/                          |         1 | [architecture/foundations/methodology/index.md](architecture/foundations/methodology/index.md)                                                   |
| docs/architecture/foundations/patterns/                             |         1 | [architecture/foundations/patterns/index.md](architecture/foundations/patterns/index.md)                                                         |
| docs/architecture/foundations/principles/                           |         1 | [architecture/foundations/principles/index.md](architecture/foundations/principles/index.md)                                                     |
| docs/architecture/foundations/strategy/                             |         2 | [architecture/foundations/strategy/index.md](architecture/foundations/strategy/index.md)                                                         |
| docs/architecture/foundations/taxonomy/                             |         1 | [architecture/foundations/taxonomy/index.md](architecture/foundations/taxonomy/index.md)                                                         |
| docs/architecture/foundations/technology/                           |         3 | [architecture/foundations/technology/index.md](architecture/foundations/technology/index.md)                                                     |
| docs/architecture/foundations/terminology/                          |         1 | [architecture/foundations/terminology/index.md](architecture/foundations/terminology/index.md)                                                   |
| docs/architecture/foundations/topology/                             |         1 | [architecture/foundations/topology/index.md](architecture/foundations/topology/index.md)                                                         |
| docs/architecture/frameworks/                                       |         1 | [architecture/frameworks/index.md](architecture/frameworks/index.md)                                                                             |
| docs/architecture/governance/                                       |         2 | [architecture/governance/index.md](architecture/governance/index.md)                                                                             |
| docs/architecture/guidelines/                                       |         2 | [architecture/guidelines/index.md](architecture/guidelines/index.md)                                                                             |
| docs/architecture/patterns/                                         |         1 | [architecture/patterns/index.md](architecture/patterns/index.md)                                                                                 |
| docs/architecture/planning/                                         |         1 | [architecture/planning/index.md](architecture/planning/index.md)                                                                                 |
| docs/architecture/planning/evolution/                               |         2 | [architecture/planning/evolution/index.md](architecture/planning/evolution/index.md)                                                             |
| docs/architecture/planning/plan/                                    |         2 | [architecture/planning/plan/index.md](architecture/planning/plan/index.md)                                                                       |
| docs/architecture/planning/transition/                              |         2 | [architecture/planning/transition/index.md](architecture/planning/transition/index.md)                                                           |
| docs/architecture/principles/                                       |         1 | [architecture/principles/index.md](architecture/principles/index.md)                                                                             |
| docs/architecture/reference/                                        |         4 | [architecture/reference/index.md](architecture/reference/index.md)                                                                               |
| docs/architecture/solution/                                         |        42 | [architecture/solution/index.md](architecture/solution/index.md)                                                                                 |
| docs/architecture/standards/                                        |        25 | [architecture/standards/index.md](architecture/standards/index.md)                                                                               |
| docs/architecture/standards/assessment/                             |         2 | [architecture/standards/assessment/index.md](architecture/standards/assessment/index.md)                                                         |
| docs/architecture/survey/                                           |         2 | [architecture/survey/index.md](architecture/survey/index.md)                                                                                     |
| docs/architecture/survey/UX/                                        |         7 | [architecture/survey/UX/index.md](architecture/survey/UX/index.md)                                                                               |
| docs/architecture/survey/agentic/                                   |        23 | [architecture/survey/agentic/index.md](architecture/survey/agentic/index.md)                                                                     |
| docs/architecture/survey/application/                               |        37 | [architecture/survey/application/index.md](architecture/survey/application/index.md)                                                             |
| docs/architecture/survey/business/                                  |        11 | [architecture/survey/business/index.md](architecture/survey/business/index.md)                                                                   |
| docs/architecture/survey/cicd/                                      |         1 | [architecture/survey/cicd/index.md](architecture/survey/cicd/index.md)                                                                           |
| docs/architecture/survey/data/                                      |        23 | [architecture/survey/data/index.md](architecture/survey/data/index.md)                                                                           |
| docs/architecture/survey/deprecations/                              |         6 | [architecture/survey/deprecations/index.md](architecture/survey/deprecations/index.md)                                                           |
| docs/architecture/survey/integration/                               |         6 | [architecture/survey/integration/index.md](architecture/survey/integration/index.md)                                                             |
| docs/architecture/survey/observability/                             |         4 | [architecture/survey/observability/index.md](architecture/survey/observability/index.md)                                                         |
| docs/architecture/survey/platform/                                  |        19 | [architecture/survey/platform/index.md](architecture/survey/platform/index.md)                                                                   |
| docs/architecture/survey/quality/                                   |         7 | [architecture/survey/quality/index.md](architecture/survey/quality/index.md)                                                                     |
| docs/architecture/survey/scheduling/                                |        10 | [architecture/survey/scheduling/index.md](architecture/survey/scheduling/index.md)                                                               |
| docs/architecture/survey/security/                                  |         4 | [architecture/survey/security/index.md](architecture/survey/security/index.md)                                                                   |
| docs/architecture/survey/world-class-platform-architecture-sources/ |         6 | [architecture/survey/world-class-platform-architecture-sources/index.md](architecture/survey/world-class-platform-architecture-sources/index.md) |
| docs/architecture/technical/                                        |         5 | [architecture/technical/index.md](architecture/technical/index.md)                                                                               |
| docs/business/                                                      |         0 | [business/index.md](business/index.md)                                                                                                           |
| docs/business/valueprop/                                            |         1 | [business/valueprop/index.md](business/valueprop/index.md)                                                                                       |
| docs/ci-staged/                                                     |         0 | [ci-staged/index.md](ci-staged/index.md)                                                                                                         |
| docs/compliance/                                                    |        25 | [compliance/index.md](compliance/index.md)                                                                                                       |
| docs/documentation/                                                 |         3 | [documentation/index.md](documentation/index.md)                                                                                                 |
| docs/documentation/templates/                                       |         7 | [documentation/templates/index.md](documentation/templates/index.md)                                                                             |
| docs/operations/                                                    |         8 | [operations/index.md](operations/index.md)                                                                                                       |
| docs/operations/data/                                               |         6 | [operations/data/index.md](operations/data/index.md)                                                                                             |
| docs/operations/playbook/                                           |         1 | [operations/playbook/index.md](operations/playbook/index.md)                                                                                     |
| docs/operations/runbook/                                            |         9 | [operations/runbook/index.md](operations/runbook/index.md)                                                                                       |
| docs/patches/                                                       |         1 | [patches/index.md](patches/index.md)                                                                                                             |
| docs/plans/                                                         |        48 | [plans/index.md](plans/index.md)                                                                                                                 |
| docs/plans/CAIO/                                                    |         3 | [plans/CAIO/index.md](plans/CAIO/index.md)                                                                                                       |
| docs/plans/UX/                                                      |         0 | [plans/UX/index.md](plans/UX/index.md)                                                                                                           |
| docs/plans/UX/baseline/                                             |         4 | [plans/UX/baseline/index.md](plans/UX/baseline/index.md)                                                                                         |
| docs/plans/cio/                                                     |         1 | [plans/cio/index.md](plans/cio/index.md)                                                                                                         |
| docs/plans/supraops/                                                |         1 | [plans/supraops/index.md](plans/supraops/index.md)                                                                                               |
| docs/research/                                                      |         2 | [research/index.md](research/index.md)                                                                                                           |
| docs/specs/                                                         |         2 | [specs/index.md](specs/index.md)                                                                                                                 |
| docs/specs/FEAT-101-research-run-lifecycle/                         |         2 | [specs/FEAT-101-research-run-lifecycle/index.md](specs/FEAT-101-research-run-lifecycle/index.md)                                                 |
| docs/specs/FEAT-102-candidate-evaluation-loop/                      |         2 | [specs/FEAT-102-candidate-evaluation-loop/index.md](specs/FEAT-102-candidate-evaluation-loop/index.md)                                           |
| docs/specs/FEAT-103-decision-gates/                                 |         2 | [specs/FEAT-103-decision-gates/index.md](specs/FEAT-103-decision-gates/index.md)                                                                 |
| docs/specs/FEAT-104-strategy-map-economics/                         |         2 | [specs/FEAT-104-strategy-map-economics/index.md](specs/FEAT-104-strategy-map-economics/index.md)                                                 |
| docs/specs/FEAT-105-research-card-report/                           |         2 | [specs/FEAT-105-research-card-report/index.md](specs/FEAT-105-research-card-report/index.md)                                                     |
| docs/specs/FEAT-106-think-wrapper-fallback/                         |         2 | [specs/FEAT-106-think-wrapper-fallback/index.md](specs/FEAT-106-think-wrapper-fallback/index.md)                                                 |
| docs/specs/FEAT-107-outcome-evaluation/                             |         2 | [specs/FEAT-107-outcome-evaluation/index.md](specs/FEAT-107-outcome-evaluation/index.md)                                                         |
| docs/supra/                                                         |        41 | [supra/index.md](supra/index.md)                                                                                                                 |
| docs/supra/hubs/                                                    |         9 | [supra/hubs/index.md](supra/hubs/index.md)                                                                                                       |
| docs/supra/supraops/                                                |        11 | [supra/supraops/index.md](supra/supraops/index.md)                                                                                               |
| docs/supra/supraways/                                               |        34 | [supra/supraways/index.md](supra/supraways/index.md)                                                                                             |

<!-- END GENERATED DOCUMENT INDEX (#8051) -->
