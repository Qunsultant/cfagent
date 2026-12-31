# Accessibility — specs

Executor `accessibility` (scaffolded): keyboard, focus, contrast and semantic-structure checks per surface.

This folder holds executable checks (the tests), generated from the definition wherever generation covers the behavior; manual only for custom behavior generation does not yet cover.

Grouping is by owning hub, then capability:
`tests/supra/supraivv/accessibility/specs/<hub>/<capability>/`
(hub/capability ownership: `docs/supra/suprahub.md` section 3B;
machine-readable index: `tests/supra/supraivv/executors.json`).
Content lands in the owning capability's folder; an empty
hub/capability folder is structure, not coverage — coverage is
claimed only from generated proof in the executor's `proof/` tree.
