import { SUPRABRK_IDENTITY } from "./identity";

/**
 * suprabrk capability definition — authored once in its home.
 * Identity/owner/hub, operations, data, UI surfaces and test
 * invariants are declared here; schema, permission and service
 * generate API/MCP/catalogue/tests/docs through the one
 * SupraVia gateway (generation after homes, residency #7665).
 * No hand-built doors.
 */
export const SUPRABRK_DEFINITION = {
  identity: SUPRABRK_IDENTITY,
  description:
    "circuit-breaker policy, state and trip/half-open/fallback decisions controlling traffic through SupraVia",
  operations: [] as const,
  data: { tables: ["breaker_state"] as const, owner: "SupraBrk", access: "generated API/MCP only" },
  ui: { surfaces: ["breaker-state"] as const, entry: "generated from definition" },
  testInvariants: [
    "open breaker fails fast without calling downstream",
    "half-open admits a bounded probe",
    "trip emits an alert through SupraObs",
  ] as const,
  generation: "pending-definition-generation",
} as const;
