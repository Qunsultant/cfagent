---
type: standards
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2, ISO-27001, ITIL-4, COBIT-2019]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Platform Standards — Aspect Catalogue

This document is the master catalogue of platform standards, categorized
by **system aspect**. Each aspect has exactly one normative document, one
owner capability, named enforcement, and named evidence. This catalogue
lists and links; it does not restate the aspect documents. The one listing
place for all documentation remains the master index
([../../index.md](../../index.md)), which links here once.

All standards documents are vendor-independent and technology-neutral.
Vendor, technology, and product information lives only under
`docs/architecture/technical/` or in documentation explicitly marked
technical.

## Aspect catalogue

| # | Aspect | Standards adopted | Owner capability / lane | Normative document | Enforcement mechanism | Evidence |
|---|---|---|---|---|---|---|
| 1 | Enterprise architecture and strategy | TOGAF 10, C4, ArchiMate 3.2, ADR | SupraPod / CEO lane | [enterprise-architecture-standard.md](enterprise-architecture-standard.md) | Document-index, PR matrix, census ratchet | Hub plans/architecture/solution, ADR index |
| 2 | Business and requirements | BIZBOK, BABOK, PMBOK 7 | Owning capability | [business-requirements-standard.md](business-requirements-standard.md) | Issue template, PR matrix, IVV traceability | Acceptance criteria, traceability, risk register |
| 3 | Application and integration | DDD, hexagonal, EIP, OpenAPI 3.1, MCP, RFC 9110 | SupraVia + SupraReg / CTO lane | [application-integration-standard.md](application-integration-standard.md) | Generated catalogue drift check, Policy Gate, contracts | Catalogue, runtime pins, contract verdicts |
| 4 | Data | DAMA-DMBOK2, data quality dimensions | SupraRec + SupraLin / CDO lane | [data-standard.md](data-standard.md) | Seed index pin, generated migrations, residency | Table ownership census, seed ledger, lineage |
| 5 | Identity and security | ISO 27001, NIST CSF, SP 800-53, SSDF, OWASP ASVS/WSTG/SAMM | SupraSec / CISO-bhdm | [identity-security-standard.md](identity-security-standard.md) | Policy Gate auth shape, negative tests, scanning | ASVS map, audit verification, threat models |
| 6 | Quality assurance / IV&V | ISTQB, ISO/IEC/IEEE 29119, IEEE 1012, DORA | SupraIVV / CISO-bhdm | [quality-assurance-standard.md](quality-assurance-standard.md) | Policy Gate classification, generated catalogue, verdict | Verdict records, nightly full result, metrics |
| 7 | Agentic AI | NIST AI RMF, AI 600-1, OWASP LLM/agentic | SupraRSI + SupraSyn / CAIO lane | [agentic-ai-standard.md](agentic-ai-standard.md) | Deterministic door enforcement, evaluation suites | Agent inventory, approvals, evaluation results |
| 8 | UX and accessibility | WCAG 2.2 AA, ISO 9241, atomic design | SupraExp / CPO lane | [ux-accessibility-standard.md](ux-accessibility-standard.md) | Generated tokens/catalogues, accessibility checks | Surface inventory, journey evidence |
| 9 | Observability | OpenTelemetry, W3C Trace Context, SLI/SLO | SupraAud / CISO-bhdm | [observability-standard.md](observability-standard.md) | Emission tests, audit verification, alert census | Indicator table, audit records, alert inventory |
| 10 | Operations and release | ITIL 4, COBIT 2019, DORA | SupraOps / COO lane | [operations-release-standard.md](operations-release-standard.md) | Policy Gate, required checks, merge queue, deploy verification | Release records, incident RCA, delivery metrics |
| 11 | Privacy and regulatory | GDPR, CCPA/CPRA, EU AI Act, ISO 27701 | SupraPre / CLO lane | [privacy-regulatory-standard.md](privacy-regulatory-standard.md) | Classification review, deletion/export tests | Processing inventory, deletion proof, AI register |
| 12 | Documentation | Documentation standards, metadata header | Platform / CISO-bhdm | [documentation-standard.md](documentation-standard.md) | Document-index rules, PR matrix, daily review | Master index census, consolidation proof |
| 13 | Supply chain | NIST SSDF, SLSA, SPDX | SupraOps + SupraSec / COO lane | [supply-chain-standard.md](supply-chain-standard.md) | Scanning checks, lockfile verification, provenance | Bill of materials, scan disposition, provenance |

## How to use this catalogue

1. Find the aspect your change touches. A change usually touches several:
   application, data, security, quality, documentation, and operations
   apply to almost every capability change.
2. Read the normative document for each touched aspect. Its requirements
   are binding; conformance is evidenced, not asserted.
3. State conformance in the tracking issue and pull request: aspect,
   requirement, evidence link, or waiver with owner and expiry.
4. A standard with no owner capability and no enforcement mechanism is a
   named gap in its row, per the conformance rule. Aspirational claims
   are non-conformant.
5. Capability documents state their aspect position (integrity tier,
   standards conformed, evidence links) using the capability template;
   test creation follows the quality assurance standard and test-plan
   template.

## Conformance criteria and maturity

Platforms are graded across a five-level maturity model per aspect:

| Level | Rating | Description | Score |
|---|---|---|---|
| 1 | Initial | Unpredictable, poorly controlled, reactive | 0-39% |
| 2 | Managed | Documented, enforcement manual or inconsistent | 40-59% |
| 3 | Defined | Standardized; automated gates and guardrails active | 60-79% |
| 4 | Quantitatively managed | Measured and controlled by metrics and objectives | 80-91% |
| 5 | Optimizing | Continuous improvement, self-healing within gates | 92-100% |

Non-conformance severity: **Critical** — security vulnerability,
unbounded agent execution, untracked financial act, regulatory breach.
**Major** — missing tests for core logic, inconsistent memory lifecycle,
absent structured logging, missing accessibility conformance. **Minor** —
outdated documentation, manual synchronization, non-critical drift.

## Change control

Changing an aspect standard updates its normative document and this
catalogue row in the same pull request, announced to the fleet with the
owning lane's acknowledgement. Superseded standards name their successor
before archiving; nothing is simply deleted.

---

#CISO-bhdm — Issue #8187

**No manual pins (#8523):** pins are generated, never hand-created, hand-edited, or flipped to green. Contract tests are generated from operation definitions. Doors are deprecated/archived in favour of the one Hono middleware gateway; NLQ is deprecated/archived in favour of Copilot+MCP through that gateway.
