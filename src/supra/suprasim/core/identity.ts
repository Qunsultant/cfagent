/**
 * SupraSim — Strategy evaluation and simulation.
 * Owning hub: InvHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRASIM_IDENTITY = {
  capability: "SupraSim",
  alias: "@supra/sim",
  hub: "InvHub",
  group: "extension",
  home: "src/supra/suprasim",
} as const;
