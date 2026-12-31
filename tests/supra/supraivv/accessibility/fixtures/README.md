# Accessibility — fixtures

Executor `accessibility` (scaffolded): keyboard, focus, contrast and semantic-structure checks per surface.

This folder holds reviewed expected-output records the specs compare against; generated or seeded by the mechanism, then reviewed as the baseline — an unreviewed experimental baseline is never compared against.

Grouping is by owning hub, then capability:
`tests/supra/supraivv/accessibility/fixtures/<hub>/<capability>/`
(hub/capability ownership: `docs/supra/suprahub.md` section 3B;
machine-readable index: `tests/supra/supraivv/executors.json`).
Content lands in the owning capability's folder; an empty
hub/capability folder is structure, not coverage — coverage is
claimed only from generated proof in the executor's `proof/` tree.
