# Architecture governance — single source

Governance definition and index of governance content scattered by
domain. Domain governance rules stay with their domain/standard; this
document is the one place that defines governance and points to them.

- Enterprise architecture standard:
  `docs/architecture/standards/enterprise-architecture-standard.md`
- Documentation standard:
  `docs/architecture/standards/documentation-standard.md`
- Technology-agnostic standard:
  `docs/architecture/standards/technology-agnostic-standard.md`
- Capability flow and ownership:
  `docs/architecture/enterprise/capability-flow.md`
- Decisions: `docs/architecture/adr/` (ADR records decisions).
- Evidence: `docs/architecture/survey/` (surveys provide dated
  evidence).
- PR document requirements: `config/doc-sync-map.json`, enforced by
  Policy Gate; decision table in `docs/documentation/index.md`.

Rules: one implementation proven (SupraOne); exceptions are dated and
expire; conformance is mechanically checked where a gate exists, and
named as unchecked where none does.
