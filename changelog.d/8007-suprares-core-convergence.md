### Changed

Version bump: patch

- **SupraRes core convergence (#8007):** the screener doors are wiring only — login resolution, limit normalization, run selection, latest artifact-key picking, task owner filtering, quota tenant resolution, artifact keys, the strategy-report leg plan, and the regenerated-PDF outcome now live as pure functions in `src/supra/suprares/core/` (`screenerRunSelection.ts`, `screenerArtifactPlan.ts`), and the strategy vocabulary derivation moved from `taxonomy/` into `core/strategyVocabulary.ts` (`taxonomy/index.ts` re-exports it; the `@supra/res/taxonomy` door is unchanged). Behavior-preserving extraction, pinned by `tests/suprares_core_convergence_8007.test.ts`; no door, route, or barrel surface changes.
