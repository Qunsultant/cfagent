# ADR deprecation — hand-defined screener criteria panels (#8015)

**Status:** Deprecated (replaced in place), 2026-12-20. Carried by PR #8022 (issue #8015).
**Ledger:** `docs/architecture/planning/transition/deprecations.md` (cross-linked entry added with this ADR).

## Context

The stock/options criteria panels hand-defined their fields:
stock exposed 7/29 server filter fields (22 riding invisibly in an
`extra` carry), options 22/29 (7 silently dropped on preset load,
IV renamed) — a second, drifting definition of the filter
vocabulary.

## Decision

One filter definition, generated form. The hand-defined field
lists are retired; the panel files remain only as thin bindings
(public API preserved) over the generated panel — unique panel
logic moved, never archived.

- **Successor:** `src/supra/suprares/components/screenerFilterFields.ts`
  (one descriptor per field, 29 stock + 29 options, parity-pinned
  against the server schemas) +
  `src/supra/suprares/components/ScreenerCriteriaPanel.tsx`
  (generated rows/last-run view); `StockCriteriaPanel.tsx` /
  `OptionsCriteriaPanel.tsx` are thin bindings.
- **Zero-caller proof:** the retired hand-defined field lists,
  `extra` carry, and renamed IV state have no remaining consumers
  in `src/` (grep-verified in the PR); parity pin
  `tests/screener_filter_parity_8015.test.ts` fails if client and
  server field sets diverge.
- **Archive path:** none — no capability was redundant; the unique
  panel logic moved into the generated panel. Nothing archived.
- **Deletion condition:** n/a (replaced in place).
