/**
 * SupraQue — Queues and events: signal carriage, retry, dead-letter handling.
 * Owning hub: TekHub. Group: runtime (docs/supra/suprahub.md,
 * docs/supra/suprapod.md). Structure created by issue #7631: the home
 * exists so capability code converges here through ports; no code has
 * moved yet and nothing imports this home yet.
 */
export const SUPRAQUE_IDENTITY = {
  capability: "SupraQue",
  alias: "@supra/que",
  hub: "TekHub",
  group: "runtime",
  home: "src/supra/supraque",
} as const;
