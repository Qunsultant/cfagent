# Technology-agnostic documentation standard

Enforceable standard for the technology-agnostic principle
(`docs/architecture/foundations/principles/README.md`).

## Rule

Architecture and solution documents use neutral terms from
`docs/architecture/foundations/terminology/`. Vendor, cloud, and
product names appear only in `docs/architecture/technical/` (the
vendor home) and in code/config. Existing vendor terms outside
`technical/` are a shrink-only ratchet: counts may only decrease,
enforced by the Policy Gate vendor-term check when wired under the
existing vendor-neutral direction (#8122); no new vendor term may be
introduced outside `technical/`.

## Value

Value: architecture survives technology replacement; conformance is
mechanically checkable. Consumer: authors, reviewers, Policy Gate.
Failure without it: vendor vocabulary becomes architecture and
migration means rewriting the architecture.
