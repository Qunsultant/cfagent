/**
 * SupraExe — Broker order execution through the approvals door.
 * Owning hub: OpsHub. Group: extension (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAEXE_IDENTITY = {
  capability: "SupraExe",
  alias: "@supra/exe",
  hub: "OpsHub",
  group: "extension",
  home: "src/supra/supraexe",
} as const;
