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

| Index | Covers | Link |
|---|---|---|
| Document index (rules) | Hierarchy, naming, homes, PR update matrix, consolidation mandate, metadata | [agents/document-index.md](agents/document-index.md) |
| Documentation | Process, standards, templates, and impact/synchronization/completion for writing documentation | [documentation/index.md](documentation/index.md) |
| Collaboration | Structured identity, handoffs, event routes, canonical state, autonomy envelopes | [supra/supraone.md](supra/supraone.md) |
| Communication | Channels, continuous monitoring, daily summary and plan, merge-window convention | [supra/supraone.md](supra/supraone.md) |
| Architecture Decision Records | Per-domain ADR index — never flat | [architecture/adr/index.md](architecture/adr/index.md) |
| Architecture standards | Platform architecture standards (extended by documentation standards) | [architecture/standards/standards.md](architecture/standards/standards.md) |
| Supra model | `docs/supra/` — platform model, SupraWays, capability catalogue | [supra/](supra/) |
| Archive | Consolidated sources, path-mirrored, after consolidation | [../archive/](../archive/) |

## Standards by aspect

The aspect catalogue is the one listing of platform standards by system
aspect; each aspect has one normative document, one owner capability,
named enforcement, and named evidence.

| Aspect | Normative document |
|---|---|
| Catalogue (all aspects) | [architecture/standards/standards.md](architecture/standards/standards.md) |
| Enterprise architecture and strategy | [architecture/standards/enterprise-architecture-standard.md](architecture/standards/enterprise-architecture-standard.md) |
| Business and requirements | [architecture/standards/business-requirements-standard.md](architecture/standards/business-requirements-standard.md) |
| Application and integration | [architecture/standards/application-integration-standard.md](architecture/standards/application-integration-standard.md) |
| Data | [architecture/standards/data-standard.md](architecture/standards/data-standard.md) |
| Identity and security | [architecture/standards/identity-security-standard.md](architecture/standards/identity-security-standard.md) |
| Quality assurance / IV&V | [architecture/standards/quality-assurance-standard.md](architecture/standards/quality-assurance-standard.md) |
| Agentic AI | [architecture/standards/agentic-ai-standard.md](architecture/standards/agentic-ai-standard.md) |
| UX and accessibility | [architecture/standards/ux-accessibility-standard.md](architecture/standards/ux-accessibility-standard.md) |
| Observability | [architecture/standards/observability-standard.md](architecture/standards/observability-standard.md) |
| Operations and release | [architecture/standards/operations-release-standard.md](architecture/standards/operations-release-standard.md) |
| Privacy and regulatory | [architecture/standards/privacy-regulatory-standard.md](architecture/standards/privacy-regulatory-standard.md) |
| Documentation | [architecture/standards/documentation-standard.md](architecture/standards/documentation-standard.md) |
| Supply chain | [architecture/standards/supply-chain-standard.md](architecture/standards/supply-chain-standard.md) |

## Architecture and design by type

Architecture is structure — components, planes, relationships, and
flow. A standard is enforceable rules. Design documents live in
`architecture/design/`, never as sections of an architecture
document. Agentic structure lives in the agentic architecture, not in
the agentic standard.

| Kind | Document |
|---|---|
| Overall architecture | [architecture/enterprise/ADD.md](architecture/enterprise/ADD.md) (§16 consolidated target architecture; §10.1 fifteen-factor numbering authority) |
| Agentic architecture | [architecture/agentic/agentic-architecture.md](architecture/agentic/agentic-architecture.md) (§11 consolidated agentic structure) |
| Agentic product design | [architecture/design/agentic-product-design.md](architecture/design/agentic-product-design.md) |
| UX design | [architecture/design/ux-design.md](architecture/design/ux-design.md) |
| UX architecture | [architecture/UX/ux-architecture.md](architecture/UX/ux-architecture.md) |
| Enforceable rules | [architecture/standards/standards.md](architecture/standards/standards.md) catalogue, one standard per aspect |

## Architecture taxonomy

Each kind of architecture document has one specific folder under
`docs/architecture/`, with a `README.md` entry stating its purpose, what
belongs, and what does not. All of these are vendor-independent and
technology-neutral; vendor, technology, and product information lives
only in [architecture/technical/](architecture/technical/README.md) or in
documentation explicitly marked technical.

| Folder | Holds | Entry |
|---|---|---|
| Strategy | Direction and choices per domain | [architecture/strategy/](architecture/strategy/) |
| Blueprints | Complete reusable target shapes | [architecture/blueprints/README.md](architecture/blueprints/README.md) |
| Guidelines | Directed advice for recurring decisions | [architecture/guidelines/README.md](architecture/guidelines/README.md); [capability residency](architecture/guidelines/capability-residency.md) |
| Frameworks | Adopted frameworks, mappings, assessment methods | [architecture/frameworks/README.md](architecture/frameworks/README.md) |
| Patterns | Proven reusable solutions with consequences | [architecture/patterns/README.md](architecture/patterns/README.md) |
| Approaches | Chosen ways of tackling classes of work | [architecture/approaches/README.md](architecture/approaches/README.md) |
| Principles | Unconditional platform rules with enforcement | [architecture/principles/README.md](architecture/principles/README.md) |
| Technical | The one home for vendor/technology/product information | [architecture/technical/README.md](architecture/technical/README.md) |

## Document homes (no loose documents)

No document sits loose at the `docs/` root (only this index) or at the
`docs/architecture/` root; each document lives in its home folder below
(documentation reorganization slice 5, #8051).

| Document | Home |
|---|---|
| Analysis and execution workflows | [architecture/business/analysis-and-execution-workflows.md](architecture/business/analysis-and-execution-workflows.md) |
| Broker parity matrix | [architecture/business/broker-parity-matrix.md](architecture/business/broker-parity-matrix.md) |
| Scheduling and engine tuning (technical) | [architecture/technical/scheduling-and-engine-tuning.md](architecture/technical/scheduling-and-engine-tuning.md) |
| System configuration tiers and models (technical) | [architecture/technical/system-config-tiers-and-models.md](architecture/technical/system-config-tiers-and-models.md) |
| Compliance review / financial disclaimer | [compliance/compliance.md](compliance/compliance.md); [compliance/disclaimer.md](compliance/disclaimer.md) |
| External APIs and endpoints directory | [architecture/integration/external-apis-and-endpoints-directory.md](architecture/integration/external-apis-and-endpoints-directory.md) |
| Observability | [architecture/observability/observability.md](architecture/observability/observability.md) |
| Threat model | [architecture/security/threat-model.md](architecture/security/threat-model.md) |
| Asynchronous capability execution | [architecture/platform/async-capabilities.md](architecture/platform/async-capabilities.md) |
| Autopilot policy enforcement | [architecture/agentic/autopilot-policy-enforcement.md](architecture/agentic/autopilot-policy-enforcement.md) |
| Knowledge-corpus seed manifest | [architecture/data/knowledge-corpus-seed-manifest.json](architecture/data/knowledge-corpus-seed-manifest.json) |
| Selective testing strategy | [architecture/cicd/selective-testing-strategy.md](architecture/cicd/selective-testing-strategy.md) |
| Feed-run residency and scheduled silence | [architecture/scheduling/feed-run-residency-and-scheduled-silence-3992.md](architecture/scheduling/feed-run-residency-and-scheduled-silence-3992.md) |
| One-Way Register | [architecture/enterprise/one-way-register.md](architecture/enterprise/one-way-register.md) |
| Server refactor contract | [architecture/application/server-refactor-contract.md](architecture/application/server-refactor-contract.md) |
| Quota plan (move only; plans reorganization is the last item) | [plans/KV_QUOTA_PLAN.md](plans/KV_QUOTA_PLAN.md) |

## Hubs

Every hub has exactly three hub-level documents — plans, architecture,
design — named `<hub>-plans.md`, `<hub>-architecture.md`, and
`<hub>-design.md`, plus its hub document and the owning lane's
fleet-memory document, in the homes defined in
[agents/document-index.md](agents/document-index.md#hub-document-naming-and-homes).
Capability chapters live inside the hub architecture/design documents;
capability documents themselves are **not absorbed** (see below).

SecHub is the first instance of this pattern; every other hub follows it.

| Hub | Owner lane | Plans | Architecture | Design | Hub | Fleet memory | Status |
|---|---|---|---|---|---|---|---|
| SecHub | CISO-bhdm | [plans/sechub-plans.md](plans/sechub-plans.md) | [architecture/security/sechub-architecture.md](architecture/security/sechub-architecture.md) | [architecture/design/sechub-design.md](architecture/design/sechub-design.md) | [supra/hubs/sechub.md](supra/hubs/sechub.md) | [agents/fleet-memory/ciso-bhdm.md](agents/fleet-memory/ciso-bhdm.md) | First instance |
| OrgHub | CEO-aimp | `plans/orghub-plans.md` | `architecture/strategy/orghub-architecture.md` | `architecture/design/orghub-design.md` | [supra/hubs/orghub.md](supra/hubs/orghub.md) | — | Hub document consolidated 2026-12-22 (#8051) |
| TekHub | CTO lane | `plans/tekhub-plans.md` | `architecture/technology/tekhub-architecture.md` | `architecture/design/tekhub-design.md` | [supra/hubs/tekhub.md](supra/hubs/tekhub.md) | — | Hub document consolidated 2026-12-22 (#8051) |
| FinHub | CFO lane | `plans/finhub-plans.md` | `architecture/finance/finhub-architecture.md` | `architecture/design/finhub-design.md` | — | — | Follows SecHub pattern |
| OpsHub | COO lane | `plans/opshub-plans.md` | `architecture/operations/opshub-architecture.md` | `architecture/design/opshub-design.md` | [supra/hubs/opshub.md](supra/hubs/opshub.md) | — | Hub document consolidated 2026-12-22 (#8051) |
| ExpHub | CPO lane | `plans/exphub-plans.md` | `architecture/experience/exphub-architecture.md` | `architecture/design/exphub-design.md` | [supra/hubs/exphub.md](supra/hubs/exphub.md) | — | Follows SecHub pattern |
| WisHub | CDO lane | `plans/wishub-plans.md` | `architecture/data/wishub-architecture.md` | `architecture/design/wishub-design.md` | — | — | Follows SecHub pattern |
| InvHub | CIO lane | `plans/invhub-plans.md` | `architecture/investment/invhub-architecture.md` | `architecture/design/invhub-design.md` | [supra/hubs/invhub.md](supra/hubs/invhub.md) | — | Follows SecHub pattern |
| GRCHub | CLO lane | `plans/grchub-plans.md` | `architecture/governance/grchub-architecture.md` | `architecture/design/grchub-design.md` | — | — | Follows SecHub pattern |
| BizHub | CBO lane | `plans/bizhub-plans.md` | `architecture/business/bizhub-architecture.md` | `architecture/design/bizhub-design.md` | [supra/hubs/bizhub.md](supra/hubs/bizhub.md) | — | Hub document consolidated 2026-12-22 (#8051) |
| RSIHub | CAIO lane | `plans/rsihub-plans.md` | `architecture/ai/rsihub-architecture.md` | `architecture/design/rsihub-design.md` | — | — | Follows SecHub pattern |

A hub row is added (or its status changed from "follows" to linked) in the
same PR that creates that hub's plans document. Plans come first: the plans
document lists the architecture and design documents to be created.

## Capabilities (grouped by hub)

Capability documents keep their own homes and are linked — never absorbed
into hub documents. Each capability has one document set, one owner, and a
chapter (summary + link) in its hub's architecture and design documents.

### SecHub

| Capability | Capability document | SupraWay |
|---|---|---|
| SupraSec | [supra/suprasec.md](supra/suprasec.md) | [supra/supraways/suprasec-supraway.md](supra/supraways/suprasec-supraway.md) |
| SupraAud | [supra/supraaud.md](supra/supraaud.md) | [supra/supraways/supraaud-supraway.md](supra/supraways/supraaud-supraway.md) |
| SupraIVV | [supra/supraivv.md](supra/supraivv.md) | [supra/supraways/supraivv-supraway.md](supra/supraways/supraivv-supraway.md) |
| SupraWho | [supra/suprawho.md](supra/suprawho.md) | [supra/supraways/suprawho-supraway.md](supra/supraways/suprawho-supraway.md) |

### Other hubs

Capabilities of TekHub, FinHub, OpsHub, ExpHub, WisHub, InvHub, GRCHub,
BizHub, and RSIHub are listed, grouped by hub, as each hub's plans document
lands — following the SecHub pattern above. Until then their capability
documents remain reachable through `docs/supra/` and must not be duplicated
here.

## Archive

Consolidated source documents move to repo-root `archive/`, **path-mirrored**
(the archived path mirrors the original `docs/…` path), only **after**
consolidation into plans/architecture/design and a reference sweep proving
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

Generated by `scripts/generate-document-index.mjs` from the folder tree and frontmatter; do not hand-edit between the markers. Regenerate with `npm run docs:index` whenever documents are added, moved, renamed, or removed.

### Subfolders

| Folder | Index |
|---|---|
| agentic-org/ | [agentic-org/index.md](agentic-org/index.md) |
| agents/ | [agents/index.md](agents/index.md) |
| architecture/ | [architecture/index.md](architecture/index.md) |
| business/ | [business/index.md](business/index.md) |
| compliance/ | [compliance/index.md](compliance/index.md) |
| documentation/ | [documentation/index.md](documentation/index.md) |
| operations/ | [operations/index.md](operations/index.md) |
| patches/ | [patches/index.md](patches/index.md) |
| plans/ | [plans/index.md](plans/index.md) |
| research/ | [research/index.md](research/index.md) |
| supra/ | [supra/index.md](supra/index.md) |
| technology/ | [technology/index.md](technology/index.md) |

### Documents

No documents in this folder; see subfolders above.

## Generated folder index

Every folder under `docs/` has its own generated `index.md` listing its documents exactly once; this master section links every folder index, so every document is reachable from here.

Folders: 88. Documents listed in folder indexes: 735.

| Folder | Documents | Index |
|---|---:|---|
| docs/ | 0 | [index.md](index.md) |
| docs/agentic-org/ | 14 | [agentic-org/index.md](agentic-org/index.md) |
| docs/agents/ | 16 | [agents/index.md](agents/index.md) |
| docs/agents/fleet-memory/ | 4 | [agents/fleet-memory/index.md](agents/fleet-memory/index.md) |
| docs/agents/supraops/ | 7 | [agents/supraops/index.md](agents/supraops/index.md) |
| docs/architecture/ | 0 | [architecture/index.md](architecture/index.md) |
| docs/architecture/UX/ | 15 | [architecture/UX/index.md](architecture/UX/index.md) |
| docs/architecture/adr/ | 1 | [architecture/adr/index.md](architecture/adr/index.md) |
| docs/architecture/adr/UX/ | 2 | [architecture/adr/UX/index.md](architecture/adr/UX/index.md) |
| docs/architecture/adr/agentic/ | 4 | [architecture/adr/agentic/index.md](architecture/adr/agentic/index.md) |
| docs/architecture/adr/application/ | 6 | [architecture/adr/application/index.md](architecture/adr/application/index.md) |
| docs/architecture/adr/business/ | 2 | [architecture/adr/business/index.md](architecture/adr/business/index.md) |
| docs/architecture/adr/cicd/ | 3 | [architecture/adr/cicd/index.md](architecture/adr/cicd/index.md) |
| docs/architecture/adr/data/ | 14 | [architecture/adr/data/index.md](architecture/adr/data/index.md) |
| docs/architecture/adr/deprecations/ | 5 | [architecture/adr/deprecations/index.md](architecture/adr/deprecations/index.md) |
| docs/architecture/adr/integration/ | 3 | [architecture/adr/integration/index.md](architecture/adr/integration/index.md) |
| docs/architecture/adr/observability/ | 3 | [architecture/adr/observability/index.md](architecture/adr/observability/index.md) |
| docs/architecture/adr/platform/ | 3 | [architecture/adr/platform/index.md](architecture/adr/platform/index.md) |
| docs/architecture/adr/quality/ | 1 | [architecture/adr/quality/index.md](architecture/adr/quality/index.md) |
| docs/architecture/adr/scheduling/ | 5 | [architecture/adr/scheduling/index.md](architecture/adr/scheduling/index.md) |
| docs/architecture/adr/security/ | 5 | [architecture/adr/security/index.md](architecture/adr/security/index.md) |
| docs/architecture/agentic/ | 25 | [architecture/agentic/index.md](architecture/agentic/index.md) |
| docs/architecture/application/ | 10 | [architecture/application/index.md](architecture/application/index.md) |
| docs/architecture/approaches/ | 1 | [architecture/approaches/index.md](architecture/approaches/index.md) |
| docs/architecture/blocks/ | 2 | [architecture/blocks/index.md](architecture/blocks/index.md) |
| docs/architecture/blueprint/ | 2 | [architecture/blueprint/index.md](architecture/blueprint/index.md) |
| docs/architecture/blueprints/ | 1 | [architecture/blueprints/index.md](architecture/blueprints/index.md) |
| docs/architecture/business/ | 20 | [architecture/business/index.md](architecture/business/index.md) |
| docs/architecture/business/assessment/ | 1 | [architecture/business/assessment/index.md](architecture/business/assessment/index.md) |
| docs/architecture/cicd/ | 2 | [architecture/cicd/index.md](architecture/cicd/index.md) |
| docs/architecture/code/ | 21 | [architecture/code/index.md](architecture/code/index.md) |
| docs/architecture/data/ | 17 | [architecture/data/index.md](architecture/data/index.md) |
| docs/architecture/data/assessment/ | 1 | [architecture/data/assessment/index.md](architecture/data/assessment/index.md) |
| docs/architecture/design/ | 32 | [architecture/design/index.md](architecture/design/index.md) |
| docs/architecture/enterprise/ | 8 | [architecture/enterprise/index.md](architecture/enterprise/index.md) |
| docs/architecture/enterprise/assessment/ | 3 | [architecture/enterprise/assessment/index.md](architecture/enterprise/assessment/index.md) |
| docs/architecture/evolution/ | 1 | [architecture/evolution/index.md](architecture/evolution/index.md) |
| docs/architecture/frameworks/ | 1 | [architecture/frameworks/index.md](architecture/frameworks/index.md) |
| docs/architecture/guidelines/ | 2 | [architecture/guidelines/index.md](architecture/guidelines/index.md) |
| docs/architecture/infrastructure/ | 3 | [architecture/infrastructure/index.md](architecture/infrastructure/index.md) |
| docs/architecture/integration/ | 2 | [architecture/integration/index.md](architecture/integration/index.md) |
| docs/architecture/network/ | 1 | [architecture/network/index.md](architecture/network/index.md) |
| docs/architecture/observability/ | 5 | [architecture/observability/index.md](architecture/observability/index.md) |
| docs/architecture/patterns/ | 1 | [architecture/patterns/index.md](architecture/patterns/index.md) |
| docs/architecture/performance/ | 3 | [architecture/performance/index.md](architecture/performance/index.md) |
| docs/architecture/plan/ | 1 | [architecture/plan/index.md](architecture/plan/index.md) |
| docs/architecture/platform/ | 2 | [architecture/platform/index.md](architecture/platform/index.md) |
| docs/architecture/principles/ | 1 | [architecture/principles/index.md](architecture/principles/index.md) |
| docs/architecture/privacy/ | 1 | [architecture/privacy/index.md](architecture/privacy/index.md) |
| docs/architecture/privacy/assessment/ | 1 | [architecture/privacy/assessment/index.md](architecture/privacy/assessment/index.md) |
| docs/architecture/product/ | 6 | [architecture/product/index.md](architecture/product/index.md) |
| docs/architecture/product/assessment/ | 1 | [architecture/product/assessment/index.md](architecture/product/assessment/index.md) |
| docs/architecture/quality/ | 1 | [architecture/quality/index.md](architecture/quality/index.md) |
| docs/architecture/reference/ | 3 | [architecture/reference/index.md](architecture/reference/index.md) |
| docs/architecture/retention/ | 1 | [architecture/retention/index.md](architecture/retention/index.md) |
| docs/architecture/scheduling/ | 2 | [architecture/scheduling/index.md](architecture/scheduling/index.md) |
| docs/architecture/security/ | 2 | [architecture/security/index.md](architecture/security/index.md) |
| docs/architecture/security/todo/ | 0 | [architecture/security/todo/index.md](architecture/security/todo/index.md) |
| docs/architecture/security/todo/measurements/ | 3 | [architecture/security/todo/measurements/index.md](architecture/security/todo/measurements/index.md) |
| docs/architecture/security/todo/other-lane/ | 15 | [architecture/security/todo/other-lane/index.md](architecture/security/todo/other-lane/index.md) |
| docs/architecture/security/todo/records/ | 14 | [architecture/security/todo/records/index.md](architecture/security/todo/records/index.md) |
| docs/architecture/standards/ | 19 | [architecture/standards/index.md](architecture/standards/index.md) |
| docs/architecture/standards/assessment/ | 1 | [architecture/standards/assessment/index.md](architecture/standards/assessment/index.md) |
| docs/architecture/strategy/ | 1 | [architecture/strategy/index.md](architecture/strategy/index.md) |
| docs/architecture/survey/ | 152 | [architecture/survey/index.md](architecture/survey/index.md) |
| docs/architecture/survey/world-class-platform-architecture-sources/ | 5 | [architecture/survey/world-class-platform-architecture-sources/index.md](architecture/survey/world-class-platform-architecture-sources/index.md) |
| docs/architecture/technical/ | 4 | [architecture/technical/index.md](architecture/technical/index.md) |
| docs/architecture/transition/ | 1 | [architecture/transition/index.md](architecture/transition/index.md) |
| docs/business/ | 0 | [business/index.md](business/index.md) |
| docs/business/valueprop/ | 1 | [business/valueprop/index.md](business/valueprop/index.md) |
| docs/compliance/ | 25 | [compliance/index.md](compliance/index.md) |
| docs/documentation/ | 3 | [documentation/index.md](documentation/index.md) |
| docs/documentation/templates/ | 7 | [documentation/templates/index.md](documentation/templates/index.md) |
| docs/operations/ | 8 | [operations/index.md](operations/index.md) |
| docs/operations/data/ | 6 | [operations/data/index.md](operations/data/index.md) |
| docs/operations/playbook/ | 1 | [operations/playbook/index.md](operations/playbook/index.md) |
| docs/operations/runbook/ | 9 | [operations/runbook/index.md](operations/runbook/index.md) |
| docs/patches/ | 1 | [patches/index.md](patches/index.md) |
| docs/plans/ | 66 | [plans/index.md](plans/index.md) |
| docs/plans/CAIO/ | 3 | [plans/CAIO/index.md](plans/CAIO/index.md) |
| docs/plans/UX/ | 0 | [plans/UX/index.md](plans/UX/index.md) |
| docs/plans/UX/baseline/ | 4 | [plans/UX/baseline/index.md](plans/UX/baseline/index.md) |
| docs/plans/cio/ | 1 | [plans/cio/index.md](plans/cio/index.md) |
| docs/research/ | 2 | [research/index.md](research/index.md) |
| docs/supra/ | 40 | [supra/index.md](supra/index.md) |
| docs/supra/hubs/ | 8 | [supra/hubs/index.md](supra/hubs/index.md) |
| docs/supra/supraways/ | 32 | [supra/supraways/index.md](supra/supraways/index.md) |
| docs/technology/ | 3 | [technology/index.md](technology/index.md) |

<!-- END GENERATED DOCUMENT INDEX (#8051) -->
