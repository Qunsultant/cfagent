import { SUPRABRK_IDENTITY } from "./identity";

/**
 * SupraBrk capability definition — authored once in its home.
 * Identity/owner/hub here; operations, schema, permission and
 * service generate API/MCP/catalogue/tests/docs through the one
 * SupraVia gateway (generation after homes, residency #7665).
 * No hand-built doors.
 */
export const SUPRABRK_DEFINITION = {
  ...SUPRABRK_IDENTITY,
  description: "circuit-breaker policy, state and trip/half-open/fallback decisions controlling traffic through SupraVia",
  operations: [] as const,
  generation: "pending-definition-generation",
} as const;
