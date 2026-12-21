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
  adr: architecture/adr/index.md
issue: "#8003"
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
| Documentation | Process, standards, and templates for writing documentation | [documentation/index.md](documentation/index.md) |
| Architecture Decision Records | Per-domain ADR index — never flat | [architecture/adr/index.md](architecture/adr/index.md) |
| Architecture standards | Platform architecture standards (extended by documentation standards) | [architecture/standards/standards.md](architecture/standards/standards.md) |
| Supra model | `docs/supra/` — platform model, SupraWays, capability catalogue | [supra/](supra/) |
| Archive | Consolidated sources, path-mirrored, after consolidation | [../archive/](../archive/) |

## Hubs

Every hub has exactly three hub-level documents — plans, architecture,
design — named `<hub>-plans.md`, `<hub>-architecture.md`, and
`<hub>-design.md`, in the homes defined in
[agents/document-index.md](agents/document-index.md#hub-document-naming-and-homes).
Capability chapters live inside the hub architecture/design documents;
capability documents themselves are **not absorbed** (see below).

SecHub is the first instance of this pattern; every other hub follows it.

| Hub | Owner lane | Plans | Architecture | Design | Status |
|---|---|---|---|---|---|
| SecHub | CISO-bhdm | [plans/sechub-plans.md](plans/sechub-plans.md) | [architecture/security/sechub-architecture.md](architecture/security/sechub-architecture.md) | [architecture/design/sechub-design.md](architecture/design/sechub-design.md) | First instance |
| TekHub | CTO lane | `plans/tekhub-plans.md` | `architecture/technology/tekhub-architecture.md` | `architecture/design/tekhub-design.md` | Follows SecHub pattern |
| FinHub | CFO lane | `plans/finhub-plans.md` | `architecture/finance/finhub-architecture.md` | `architecture/design/finhub-design.md` | Follows SecHub pattern |
| OpsHub | COO lane | `plans/opshub-plans.md` | `architecture/operations/opshub-architecture.md` | `architecture/design/opshub-design.md` | Follows SecHub pattern |
| ExpHub | CPO lane | `plans/exphub-plans.md` | `architecture/experience/exphub-architecture.md` | `architecture/design/exphub-design.md` | Follows SecHub pattern |
| WisHub | CDO lane | `plans/wishub-plans.md` | `architecture/data/wishub-architecture.md` | `architecture/design/wishub-design.md` | Follows SecHub pattern |
| InvHub | CIO lane | `plans/invhub-plans.md` | `architecture/investment/invhub-architecture.md` | `architecture/design/invhub-design.md` | Follows SecHub pattern |
| GRCHub | CLO lane | `plans/grchub-plans.md` | `architecture/governance/grchub-architecture.md` | `architecture/design/grchub-design.md` | Follows SecHub pattern |
| BizHub | CBO lane | `plans/bizhub-plans.md` | `architecture/business/bizhub-architecture.md` | `architecture/design/bizhub-design.md` | Follows SecHub pattern |
| RSIHub | CAIO lane | `plans/rsihub-plans.md` | `architecture/ai/rsihub-architecture.md` | `architecture/design/rsihub-design.md` | Follows SecHub pattern |

A hub row is added (or its status changed from "follows" to linked) in the
same PR that creates that hub's plans document. Plans come first: the plans
document lists the architecture and design documents to be created.

## Capabilities (grouped by hub)

Capability documents keep their own homes and are linked — never absorbed
into hub documents. Each capability has one document set, one owner, and a
chapter (summary + link) in its hub's architecture and design documents.

### SecHub

| Capability | Document |
|---|---|
| SupraSec | Linked from [sechub-architecture.md](architecture/security/sechub-architecture.md) |
| SupraAud | Linked from [sechub-architecture.md](architecture/security/sechub-architecture.md) |
| SupraIVV | Linked from [sechub-architecture.md](architecture/security/sechub-architecture.md) |
| SupraWho | Linked from [sechub-architecture.md](architecture/security/sechub-architecture.md) |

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

#CISO-bhdm — Issue #8003
