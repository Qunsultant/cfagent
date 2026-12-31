import { SUPRAOBS_IDENTITY } from "./identity";

/**
 * SupraObs capability definition — authored once in its home.
 * Identity/owner/hub here; operations, schema, permission and
 * service generate API/MCP/catalogue/tests/docs through the one
 * SupraVia gateway (generation after homes, residency #7665).
 * No hand-built doors.
 */
export const SUPRAOBS_DEFINITION = {
  ...SUPRAOBS_IDENTITY,
  description: "technical observability and monitoring: logs, metrics, traces, exporters, alerting (COBIT MEA01)",
  operations: [] as const,
  generation: "pending-definition-generation",
} as const;
