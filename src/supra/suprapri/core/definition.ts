import { SUPRAPRI_IDENTITY } from "./identity";

/**
 * SupraPri capability definition — authored once in its home.
 * Identity/owner/hub here; operations, schema, permission and
 * service generate API/MCP/catalogue/tests/docs through the one
 * SupraVia gateway (generation after homes, residency #7665).
 * No hand-built doors.
 */
export const SUPRAPRI_DEFINITION = {
  ...SUPRAPRI_IDENTITY,
  description: "privacy rights: consent, DSAR, export, erasure, retention, opt-out/GPC",
  operations: [] as const,
  generation: "pending-definition-generation",
} as const;
