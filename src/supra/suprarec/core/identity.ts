/**
 * SupraRec — The single run-ledger contract.
 * Owning hub: WisHub. Group: substrate (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAREC_IDENTITY = {
  capability: "SupraRec",
  alias: "@supra/rec",
  hub: "WisHub",
  group: "substrate",
  home: "src/supra/suprarec",
} as const;
