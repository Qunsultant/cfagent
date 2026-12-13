# SupraExp design — surfaces registered, one way

Capability: SupraExp (ExpHub). Capability doc:
[`../../supra/supraexp.md`](../../supra/supraexp.md). Ways:
[`../../supra/supraways/supraexp-supraway.md`](../../supra/supraways/supraexp-supraway.md).

## Register conformance (#7610, epic #7048)

SupraExp's surfaces are registered in the One-Way Register
(`tests/one_way_register.json`, doc
[`../one-way-register.md`](../one-way-register.md)) by construction,
not by a hand-maintained list:

- Routes derive from the navigation registry
  (`src/supra/supraexp/config/nav-config.json`) — every route id,
  surface class (template/hub/shell/exception), and surface file is
  registered; a route added to the registry without a register entry
  fails `tests/one_way_census_7048.test.ts`.
- Primitives derive from `src/client/components/ui/` — every primitive
  file and its barrel exports are registered; a new primitive joins
  the register in the same PR that introduces it.
- Canonical surface slots (tab system, Toast, Notice, Modal, table
  sort, table scroll frame, markdown rendering, card organisms,
  single-select controls) name one implementation each, with
  shrink-only duplicate baselines for the live duplicates.

Doors: SupraExp consumes v2 APIs through the typed client
(supraexp-SW-2), never a second transport; it owns no service door
and no MCP door — both are recorded as explicitly missing in the
register, not omitted. Deterministic capability stays in its owning
capability home; SupraExp renders and gathers through ports only.
