# Deprecation: hand-built screener criteria panels

- Status: accepted — retirement in progress, not yet archived
- Date: 2026-12-20 (state refreshed 2026-12-21)
- Deciders: owner (direction 2026-12-20: one filter definition, generated
  criteria panels, stock/options parity), CTO-mbshr lane; CPO generates UI
  from the one definition and is flagged on shape changes
- Issue: Qunsultant/cfagent#8015 (filter/preset parity), under the
  legacy-exit census Qunsultant/cfagent#7949
- Implementing PR: Qunsultant/cfagent#8022 (open, behind `main` at
  2026-12-21; not merged, not live-proven)
- Deprecations home: Qunsultant/cfagent#8051 (README, required fields, and
  numbering are that issue's mechanism; this entry adopts its fields and
  takes its numbering when it lands)

## What is deprecated

The hand-built criteria panels that define their own filters instead of
rendering the one filter definition, including at the 2026-12-20 census:

- `src/client/StockCriteriaPanel.tsx` and
  `src/client/OptionsCriteriaPanel.tsx` — hand-defined filter lists,
  type-only import of the server definition, values defined twice.
- Hand-carried filter/preset wiring in the surrounding panels
  (`src/client/PresetsPanel.tsx`, `src/client/ScreenerPresetManager.tsx`)
  insofar as it re-defines filter vocabulary rather than consuming the
  generated definition; the preset management behaviour itself is unique
  capability and moves, never archives.

Already archived and not re-recorded here:
`archive/src/client/EquityHub.deprecated.tsx`.

## Why

Filter/preset parity cannot hold while stock and options panels each
hand-define their filters: parity was 29+29 by manual upkeep, and every
vocabulary change had to be made in the server schema and again in each
panel. One definition consumed from multiple places means the panels are
generated from the definition, so parity is by construction and a registry
change changes server and client mechanically. The hand definitions are
the redundant/parallel class that archives on evidence.

## Successor

Criteria panels generated from the one filter definition
(Qunsultant/cfagent#8022, 29+29 parity), assembled from the shared UX
primitives with dark/light/system themes consistent across all elements.
CTO owns the definition and generated doors/client; CPO generates the UI
from it. The vocabulary the panels render is the one catalogue definition
(see [`cto-vocabulary-duplicates.md`](../deprecations/cto-vocabulary-duplicates.md));
presets saved from the panels land in the one D1 ledger (see
[`cto-preset-adapters.md`](../deprecations/cto-preset-adapters.md)).

## Zero-caller proof

Required before archiving, per
[`../../../agents/deprecation-process.md`](../../../agents/deprecation-process.md)
§2: grep evidence in the retiring PR that nothing imports or routes to the
hand-built panels (no calls to them) and they own no state, configuration,
or door the generated panels do not (no calls from them). Unique behaviour
found in a hand panel during extraction moves to the generated surface in
the same PR; it is not archived with the duplicate definition.

Current state, stated plainly: **not yet proven.** At 2026-12-21 the
hand-built panels are the live surface (imported by the hub and screener
pages) and #8022 is unmerged. This entry records the decision; it does
not claim the retirement. The proof lands in #8022 (or its successor PR)
and this entry is updated with it the same day.

## Archive path

Path-mirrored under repo-root `archive/`, pure rename, marker header naming
the generated-panel successor, #8015, and the deprecation date — for
example `src/client/StockCriteriaPanel.tsx` →
`archive/src/client/StockCriteriaPanel.deprecated.tsx`. No parallel panel,
feature-flagged old surface, or alias route is kept.

## Ledger cross-link

Recorded against the legacy-exit census in Qunsultant/cfagent#7949 and the
deprecations home in Qunsultant/cfagent#8051. No transition-ledger file
exists in the repo at 2026-12-20 (code search: no `transition-ledger`
path); if #8051 establishes one, this entry links it then rather than
inventing a second ledger here.
