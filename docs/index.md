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
  operating-model: operations/operating-model.md
  operating-model-communication: operations/operating-model.md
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
| Collaboration | Structured identity, handoffs, event routes, canonical state, autonomy envelopes | [operations/operating-model.md](operations/operating-model.md) |
| Communication | Channels, continuous monitoring, daily summary and plan, merge-window convention | [operations/operating-model.md](operations/operating-model.md) |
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
