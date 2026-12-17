/**
 * SupraWho — The validated execution context: who is executing, for whom, under which scope.
 * Owning hub: TekHub. Group: substrate (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAWHO_IDENTITY = {
  capability: "SupraWho",
  alias: "@supra/who",
  hub: "TekHub",
  group: "substrate",
  home: "src/supra/suprawho",
} as const;
