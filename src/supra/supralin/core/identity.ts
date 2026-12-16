/**
 * SupraLin — Run lineage, audit, observability over ledger records.
 * Owning hub: WisHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRALIN_IDENTITY = {
  capability: "SupraLin",
  alias: "@supra/lin",
  hub: "WisHub",
  group: "extension",
  home: "src/supra/supralin",
} as const;
