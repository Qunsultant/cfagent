/**
 * Capability descriptor (#7610, epic #7048) — the one field-level Zod
 * schema every SupraHub capability home registers itself with.
 * One schema, consumed by the One-Way census today and by v2 API / MCP
 * doors as they are built per capability (basic guidelines 2026-12-13:
 * field-level Zod, one schema → API + MCP). No capability defines its
 * own descriptor shape.
 */
import { z } from "zod";

export const CapabilityDescriptorSchema = z.object({
  name: z.string().regex(/^Supra\w+$/),
  ownerHub: z.string().min(1),
  classification: z.enum(["base", "extension", "unclassified"]),
  doc: z.string().min(1),
});

export type CapabilityDescriptor = z.infer<typeof CapabilityDescriptorSchema>;
