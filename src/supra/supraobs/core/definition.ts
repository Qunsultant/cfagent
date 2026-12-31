import { SUPRAOBS_IDENTITY } from "./identity";

/**
 * supraobs capability definition — authored once in its home.
 * Identity/owner/hub, operations, data, UI surfaces and test
 * invariants are declared here; schema, permission and service
 * generate API/MCP/catalogue/tests/docs through the one
 * SupraVia gateway (generation after homes, residency #7665).
 * No hand-built doors.
 */
export const SUPRAOBS_DEFINITION = {
  identity: SUPRAOBS_IDENTITY,
  description:
    "technical observability and monitoring: logs, metrics, traces, exporters, alerting (COBIT MEA01)",
  operations: [] as const,
  data: {
    tables: ["telemetry_events", "resource_usage", "otel_config_overrides"] as const,
    owner: "SupraObs",
    access: "generated API/MCP only",
  },
  ui: {
    surfaces: ["observability-console", "tenant-observability"] as const,
    entry: "generated from definition",
    clientEntry: "src/supra/supraobs/client.ts",
  },
  testInvariants: [
    "sink never fails the caller",
    "envelope folding is a whitelist with redaction",
    "alerting guard caps delivered alerts per UTC day",
    "config resolves through the SupraSet/config port, never direct env reads",
  ] as const,
  generation: "pending-definition-generation",
} as const;
