// superseded-by: src/generated/data/tableSchemas.generated.ts
// @vitest-environment node
/**
 * Issue #8456 — accountProfile full view survives SupraVia
 * response projection through the unified dispatch schema lookup.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));

import { cboSchemasFor } from "../src/api/commercialSchemas";
import { projectJsonResponse } from "../src/api/v2/routes/domainBridge";
import { accountProfileResponseSchema } from "../src/supra/suprasec/doors/profileSchemas";

const FULL_VIEW = {
  code: "SUCCESS_PROFILE_READ",
  message: "Profile loaded.",
  userLogin: "owner@example.com",
  displayName: null,
  phone: null,
  email: null,
  updatedAtMs: null,
  tenantId: null,
  idpDisplayName: "Owner",
  idpPhone: null,
  idpEmail: "owner@example.com",
  diverged: [],
  provenance: {},
};

describe("accountProfile drizzle-zod schema (#8456)", () => {
  it("schema accepts the full handler view", () => {
    expect(accountProfileResponseSchema.parse(FULL_VIEW)).toEqual(FULL_VIEW);
  });

  it.each(["GET", "POST"])(
    "%s projection through unified dispatch keeps userLogin and full view",
    (method) => {
      const { response } = cboSchemasFor("platform", "accountProfile", method);
      const projected = projectJsonResponse(response, {
        ...FULL_VIEW,
        internalNote: "strip me",
      });
      expect(projected).toEqual(FULL_VIEW);
    },
  );
});
