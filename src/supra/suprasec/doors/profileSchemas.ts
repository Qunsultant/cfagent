/**
 * Issue #8456 — accountProfile response schema, SupraSec-owned.
 *
 * Derived from the agentUserProfiles Drizzle table via drizzle-zod
 * (createSelectSchema pick), never hand-copied: the previous
 * hand-written schema in src/api/commercialSchemas.ts (#5610)
 * omitted userLogin/updatedAtMs/tenantId/idp fields/diverged/provenance,
 * so SupraVia response projection (#8242) stripped them and the
 * client rejected the profile. View-only fields (effective IdP
 * values, diverged, provenance, coded envelope) extend the table
 * projection. updatedAtMs is nullable in the view (absent row)
 * though notNull in the table.
 */
import { z } from "zod";
import { createSelectSchema } from "drizzle-zod";
import { agentUserProfiles } from "../../../data/drizzleSchema";

const profileRowProjection = createSelectSchema(agentUserProfiles).pick({
  userLogin: true,
  displayName: true,
  phone: true,
  email: true,
  tenantId: true,
});

export const accountProfileResponseSchema = profileRowProjection.extend({
  code: z.string(),
  message: z.string(),
  updatedAtMs: z.number().nullable(),
  idpDisplayName: z.string().nullable(),
  idpPhone: z.string().nullable(),
  idpEmail: z.string().nullable(),
  diverged: z.array(z.enum(["displayName", "phone", "email"])),
  provenance: z.record(
    z.string(),
    z.object({ source: z.enum(["idp", "user"]), updatedAtMs: z.number() }),
  ),
});

export type AccountProfileResponse = z.infer<
  typeof accountProfileResponseSchema
>;
