/**
 * #7577 (Thin Orchestrator slice 3, #7456) — governance-halt schemas.
 * One responsibility: the governed-halt contract (the single-leg D1
 * writer's input + the mirror row shape).
 */
import { z } from "zod";

export const GovernedHaltStateSchema = z.enum(["halted", "clear"]);
export type GovernedHaltState = z.infer<typeof GovernedHaltStateSchema>;

export const GovernedHaltWriteSchema = z.object({
  state: GovernedHaltStateSchema,
  setBy: z.string().min(1),
  reason: z.string().min(1),
  scope: z.enum(["global", "chain"]).optional().default("global"),
  scopeId: z.string().nullable().optional(),
});
export type GovernedHaltWrite = z.infer<typeof GovernedHaltWriteSchema>;

export const GovernedHaltRowSchema = z.object({
  eventId: z.string(),
  tenantId: z.string(),
  scope: z.enum(["global", "chain"]),
  scopeId: z.string().nullable(),
  state: GovernedHaltStateSchema,
  setBy: z.string(),
  setAtMs: z.number(),
  reason: z.string(),
  version: z.number(),
  provenance: z.string(),
});
export type GovernedHaltRowShape = z.infer<typeof GovernedHaltRowSchema>;
