import { SUPRAPRI_IDENTITY } from "./identity";

/**
 * suprapri capability definition — authored once in its home.
 * Identity/owner/hub, operations, data, UI surfaces and test
 * invariants are declared here; schema, permission and service
 * generate API/MCP/catalogue/tests/docs through the one
 * SupraVia gateway (generation after homes, residency #7665).
 * No hand-built doors.
 */
export const SUPRAPRI_DEFINITION = {
  identity: SUPRAPRI_IDENTITY,
  description: "privacy rights: consent, DSAR, export, erasure, retention, opt-out/GPC",
  operations: [] as const,
  data: {
    tables: ["privacy_requests", "consent_records"] as const,
    owner: "SupraPri",
    access: "generated API/MCP only",
  },
  ui: {
    surfaces: ["privacy-settings", "dsar-request"] as const,
    entry: "generated from definition",
  },
  testInvariants: [
    "erasure removes subject data across owning capabilities",
    "export contains only the requesting subject data",
    "opt-out/GPC signal is honored before processing",
  ] as const,
  generation: "pending-definition-generation",
} as const;
