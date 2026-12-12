/**
 * SupraPay — The one payment leg.
 * Owning hub: FinHub. Group: shared (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAPAY_IDENTITY = {
  capability: "SupraPay",
  alias: "@supra/pay",
  hub: "FinHub",
  group: "shared",
  home: "src/supra/suprapay",
} as const;
