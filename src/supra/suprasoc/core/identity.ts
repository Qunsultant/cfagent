/**
 * SupraSoc — Social presence and publishing surfaces.
 * Owning hub: BizHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRASOC_IDENTITY = {
  capability: "SupraSoc",
  alias: "@supra/soc",
  hub: "BizHub",
  group: "extension",
  home: "src/supra/suprasoc",
} as const;
