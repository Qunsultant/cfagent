/**
 * SupraBox — Sandboxing for evaluation.
 * Owning hub: InvHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRABOX_IDENTITY = {
  capability: "SupraBox",
  alias: "@supra/box",
  hub: "InvHub",
  group: "extension",
  home: "src/supra/suprabox",
} as const;
