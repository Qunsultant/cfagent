// @vitest-environment node
/**
 * Issue #8556 — profile door projection must preserve the full
 * profile view. The accountProfile response schema declared only
 * code/message/displayName/phone/email, so projection stripped
 * userLogin (+7 fields) and the client parse rendered the generic
 * could-not-load fallback despite a 200 handler response.
 */
import { describe, expect, it } from "vitest";
import { cboSchemasFor } from "../src/api/commercialSchemas";
import { projectJsonResponse } from "../src/api/v2/routes/domainBridge";

describe("profile door projection", () => {
  it("preserves full profile view client parse requires", () => {
    const body = {
      code: "SUCCESS_PROFILE_READ",
      message: "Your profile was loaded.",
      userLogin: "OpenAIMP",
      displayName: null,
      phone: null,
      email: null,
      updatedAtMs: null,
      tenantId: "primary",
      idpDisplayName: null,
      idpPhone: null,
      idpEmail: null,
      diverged: [],
      provenance: {},
    };
    for (const method of ["GET", "POST"]) {
      const projected = projectJsonResponse(
        cboSchemasFor("platform", "accountProfile", method).response as never,
        body,
      );
      expect(projected).toEqual(body);
    }
  });
});
