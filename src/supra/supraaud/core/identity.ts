/**
 * SupraAud — security-audit store, hash-chain integrity, gate and
 * tamper alert. Owning hub: SecHub. Security-audit units reside in
 * this home behind the @supra/aud barrel (#8125 slice 2).
 */
export const SUPRAAUD_IDENTITY = {
  capability: "SupraAud",
  alias: "@supra/aud",
  hub: "SecHub",
  group: "extension",
  home: "src/supra/supraaud",
} as const;
