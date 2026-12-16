/**
 * SupraRev — Revenue realization and benefits evidence.
 * Owning hub: FinHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAREV_IDENTITY = {
  capability: "SupraRev",
  alias: "@supra/rev",
  hub: "FinHub",
  group: "extension",
  home: "src/supra/suprarev",
} as const;
