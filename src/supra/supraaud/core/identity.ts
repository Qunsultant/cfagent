/**
 * SupraAud — Performance and alpha-decay audit over ledger evidence.
 * Owning hub: GRCHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAAUD_IDENTITY = {
  capability: "SupraAud",
  alias: "@supra/aud",
  hub: "GRCHub",
  group: "extension",
  home: "src/supra/supraaud",
} as const;
