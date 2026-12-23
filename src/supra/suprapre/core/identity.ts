/**
 * SupraPre — Risk limits, circuit breakers, kill switches.
 * Owning hub: GRCHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAPRE_IDENTITY = {
  capability: "SupraPre",
  alias: "@supra/pre",
  hub: "GRCHub",
  group: "extension",
  home: "src/supra/suprapre",
} as const;
