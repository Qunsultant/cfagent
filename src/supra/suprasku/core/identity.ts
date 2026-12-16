/**
 * SupraSku — The product catalogue, resolved by canonical id.
 * Owning hub: BizHub. Group: shared (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRASKU_IDENTITY = {
  capability: "SupraSku",
  alias: "@supra/sku",
  hub: "BizHub",
  group: "shared",
  home: "src/supra/suprasku",
} as const;
