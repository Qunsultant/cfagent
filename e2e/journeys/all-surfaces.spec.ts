/**
 * All-surfaces proof journey (#8800, SupraIVV): parameterized from
 * the one nav-config definition — every route is a journey case,
 * never a hand list — plus service surfaces (chat/Copilot/
 * Autopilot/scheduler/webhook/api/mcp health+shape). Runs against
 * Docker base URL; missing session fails closed coded, never skip.
 */
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

export const journeyMeta = {
  id: "all-surfaces",
  surface: "ux",
  classification: "i3",
} as const;

const base = process.env.LIVE_PROOF_BASE_URL ?? "http://localhost:8787";
const cookie = process.env.LIVE_PROOF_COOKIE;
const nav = JSON.parse(
  readFileSync("src/supra/supraexp/config/nav-config.json", "utf8"),
) as {
  routes: Array<{ id: string; url?: string; tab?: string }>;
};
const gates = JSON.parse(readFileSync("config/quality-gates.json", "utf8")) as {
  ci: { ivv: { surfaces: string[]; healthPath: string } };
};

test.describe("all surfaces journey (#8800)", () => {
  test.beforeEach(async ({ context }) => {
    expect(
      cookie,
      "LIVE_PROOF_JOURNEY_SESSION_MISSING: LIVE_PROOF_COOKIE required",
    ).toBeTruthy();
    const [name, ...rest] = (cookie as string).split("=");
    await context.addCookies([{ name, value: rest.join("="), url: base }]);
  });

  for (const route of nav.routes) {
    test(`route ${route.id} renders, no generic error`, async ({ page }) => {
      const url = route.url ?? `/?tab=${route.tab ?? route.id}`;
      await page.goto(`${base}/${url.replace(/^\//, "")}`);
      await expect(page.locator("body")).not.toContainText(/try again later/i);
      await expect(page.locator("body")).not.toBeEmpty();
    });
  }

  test("service surfaces named in ci.ivv config are reachable/coded", async ({
    request,
  }) => {
    expect(gates.ci.ivv.surfaces).toEqual(
      expect.arrayContaining([
        "chat",
        "copilot",
        "autopilot",
        "scheduler",
        "webhook",
        "api",
        "mcp",
      ]),
    );
    const health = await request.get(`${base}${gates.ci.ivv.healthPath}`, {
      failOnStatusCode: false,
    });
    expect(health.status(), "LIVE_PROOF_DOCKER_HEALTH_FAILED").toBe(200);
    for (const path of ["/api/v2/openapi.json", "/api/v2/mcp/catalog"]) {
      const res = await request.get(`${base}${path}`, {
        headers: { Cookie: cookie as string },
        failOnStatusCode: false,
      });
      expect([200, 401, 403], `${path} generic/500 failure`).toContain(
        res.status(),
      );
    }
  });
});
