---
type: standards
hub: platform
owner: CTO-mbshr
status: active
version: 1.0.0
standards: [TOGAF-10, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  technology-register: ../tech-stack.md
  architecture-standards: standards.md
issue: "#1872"
---

# Technology Standards

## 1. Purpose and authority

This standard governs technology selection and inventory evidence for the
repository. The [Technology Register](../tech-stack.md) is the listing-only
inventory. Domain standards remain normative for their own aspects; this
document links to them rather than creating parallel security, data, API, UX,
operations, or delivery rules.

Requirements use these terms:

- **MUST**: mandatory under this project standard or an identified binding
  obligation.
- **SHOULD**: expected unless an approved exception is recorded.
- **MAY**: optional.
- **CONDITIONAL**: required only when its applicability trigger is met.

These are project requirements unless attributed to an external standard or
law. A listed framework, tool, dependency, or implementation does not itself
prove compliance or certification.

## 2. Applicability and evidence

Technology requirements depend on architecture, users, data, jurisdictions,
contracts, integrations, risk, and operational context. A change MUST identify
applicable requirements, translate them into verifiable controls, and record
gaps or justified non-applicability. Unknown applicability or absent evidence
is `not recorded`, not a pass.

For each technology relied upon for implementation, deployment, or an
interface, the register MUST state its lifecycle status, version or
`not recorded`, source, use, and governing decision or evidence. Licence and
provenance claims MUST be verified from the owning manifest, lockfile, image
digest, vendor record, or equivalent source before they are used for
procurement or assurance conclusions.

## 3. Selection and lifecycle

1. Reuse an approved technology when it satisfies the requirement; do not
   introduce a parallel or duplicate mechanism without documented evidence
   that the existing one cannot meet the need.
2. A technology not in the register MUST be recorded as pending before it is
   relied upon, unless an existing decision already governs it.
3. Technology decisions MUST identify a replaceable boundary where the
   platform architecture requires vendor or cloud neutrality.
4. Adoption, rejection, deprecation, and replacement MUST update the register
   and link the decision record. A deprecated technology is not approved for
   new work; residual use remains explicitly `not recorded` until measured.
5. A technology inventory entry is not a claim that the technology is
   deployed, complete, secure, or compliant.

These requirements apply with the vendor-, cloud-, and technology-agnostic
principles in the [SupraHub solution](../solution/suprahub-solution.md).

## 4. Reproducibility and configuration

- Runtime and build dependencies MUST be pinned or constrained in repository
  manifests and lockfiles according to the package-manager convention in use.
- Container and externally hosted runtime versions SHOULD be pinned by
  immutable digest or equivalent deployment identifier where supported.
- A documented version MUST agree with its authoritative manifest, lockfile,
  image digest, or service configuration. A prose-only version is not a pin.
- Operational defaults and settings MUST be externalized through the
  repository's configuration mechanism; avoid embedding operator-adjustable
  values in application code.
- Builds and generated artifacts MUST be reproducible from the repository and
  declared external services; generated files are not hand-edited.

## 5. Interfaces and validation

Technology used at a trust boundary MUST provide typed, validated inputs and
outputs through the repository's established schema and contract mechanisms.
An unvalidated value MUST NOT cross a trust boundary. External vendor SDKs
remain behind the replaceable adapter seams required by the platform
architecture.

This section does not define API, data, identity, accessibility, or
capability-specific contracts; those belong to their respective standards.

## 6. Security, supply chain, and operations

Secrets MUST NOT be committed or included in logs or documentation. Dependency
and image provenance, vulnerability findings, and licence evidence MUST be
handled by the configured repository and domain controls; the presence of a
scanner or dependency does not prove that a scan passed.

An operational technology MUST have evidence appropriate to its role for
configuration, observability, failure handling, recovery, and ownership.
Merged code is not deployed or live proof. The relevant domain standards own
the detailed controls:

| Aspect | Normative home |
|---|---|
| Architecture aspects and standards precedence | [Architecture Standards](standards.md) |
| Identity and security | [Identity and Security Standard](identity-security-standard.md) |
| Data management | [Data Standard](data-standard.md) |
| AI and agentic systems | [Agentic AI Standard](agentic-ai-standard.md) |
| Accessibility | [UX Accessibility Standard](ux-accessibility-standard.md) |
| Software supply chain | [Supply Chain Standard](supply-chain-standard.md) |
| Observability | [Observability Standard](observability-standard.md) |
| Performance | [Performance Standard](performance-standard.md) |
| Operations and release | [Operations and Release Standard](operations-release-standard.md) |
| Privacy and regulatory applicability | [Privacy and Regulatory Standard](privacy-regulatory-standard.md) |
| GitHub delivery and CI | [GitOps policy](../../agents/gitops.md) |

## 7. Superseded material and ownership

The archived technology policy contained broad candidate baselines and
domain-specific controls. They are not carried forward as blanket technology
requirements. The current domain home governs each aspect; only the
technology-selection, applicability, evidence, reproducibility, and
replaceability rules above remain in this standard.

| Archived material | Disposition |
|---|---|
| Candidate framework/security/API/data/AI/accessibility requirements | Superseded as a blanket register; applicability and verification are governed by the linked domain standard and must not be inferred from a technology listing. |
| Identity, authorization, and tenant-isolation controls | Superseded by the Identity and Security Standard. |
| API, event, and agent-protocol requirements | Superseded by Architecture Standards and the owning application/capability contracts. |
| Data classification, retention, and schema controls | Superseded by the Data Standard and owning data contracts. |
| AI safeguards and improvement governance | Superseded by the Agentic AI Standard and SupraHub solution. |
| Accessibility requirements | Superseded by the UX Accessibility Standard. |
| Secure-development and software-supply-chain controls | Superseded by the code and Supply Chain standards. |
| Reliability, telemetry, audit, release, and compatibility controls | Superseded by the Performance, Observability, and Operations and Release standards. |
| Release gates and agent pre-/post-implementation deliverable lists | Superseded by GitOps and the applicable issue/PR completion templates; not technology-selection requirements. |
| Consolidated `foundations/technology/technology.md` register | Superseded by the listing-only [Technology Register](../tech-stack.md) and this normative standard. |

No certification, legal compliance, or full-conformance claim is made by this
standard or the register.

## 8. References

- [Technology Register](../tech-stack.md)
- [Architecture Standards](standards.md)
- [SupraHub solution](../solution/suprahub-solution.md)
- [Documentation Standards](../../documentation/standards.md)
- [GitOps policy](../../agents/gitops.md)

## 9. Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.0 | 2026-12-31 | Restored applicable technology-selection and evidence rules in a normative home; assigned superseded domain-specific requirements to their current owners. |
