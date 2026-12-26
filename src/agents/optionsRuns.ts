/**
 * Issue #8033 — delegate only. Deterministic options-run history
 * code moved whole-file to src/supra/suprares/core/optionsRunHistory.ts;
 * this file re-exports it so existing importers are unchanged.
 * No logic lives here; archive after importers move to the barrel.
 */
export * from "../supra/suprares/core/optionsRunHistory";
