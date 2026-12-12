/**
 * #7577 (Thin Orchestrator slice 3, #7456) — IdP profile schemas.
 * One responsibility: the IdP profile config contract.
 *
 * A thin zod wrapper over the existing validators in
 * src/security/idpProfileConfig.ts (one config owner — this file
 * defines no second shape). retentionDays 0 = retain while the
 * identity exists; negative is refused, never stored.
 */
import { z } from "zod";

export const IdpProfileConfigSchema = z.object({
  storeAll: z.boolean(),
  excludedAttributes: z.array(z.string()),
  retentionDays: z.number().int().min(0),
}).strict();
export type IdpProfileConfigShape = z.infer<typeof IdpProfileConfigSchema>;

/** Write shape: strict — an unknown key is a 400, never stored. */
export const IdpProfileConfigWriteSchema = IdpProfileConfigSchema.strict();
export type IdpProfileConfigWrite = z.infer<typeof IdpProfileConfigWriteSchema>;
