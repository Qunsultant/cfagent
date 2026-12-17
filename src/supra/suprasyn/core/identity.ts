/**
 * SupraSyn — Tool and code synthesis.
 * Owning hub: RSIHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRASYN_IDENTITY = {
  capability: "SupraSyn",
  alias: "@supra/syn",
  hub: "RSIHub",
  group: "extension",
  home: "src/supra/suprasyn",
} as const;
