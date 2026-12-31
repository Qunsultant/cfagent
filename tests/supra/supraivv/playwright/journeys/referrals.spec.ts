/**
 * Referrals proof journey (#9061 P0, SupraIVV): referral rules and
 * balance surface render for a signed-in user, console errors zero,
 * generic error is failure. Runs against Docker base URL
 * (LIVE_PROOF_BASE_URL, default http://localhost:8787) with a
 * signed-in session cookie supplied by the Docker leg (#8549);
 * missing session fails closed named, never skip. Canonical
 * specification: docs/supra/supraivv.md.
 */
import { test, expect } from "@playwright/test";

export const journeyMeta = {
  id: "referrals",
  surface: "ux",
  classification: "i3",
} as const;

const base = process.env.LIVE_PROOF_BASE_URL ?? "http://localhost:8787";
const cookie = process.env.LIVE_PROOF_COOKIE;

test.describe("referrals journey (#9061)", () => {
  test.beforeEach(async ({ context }) => {
    expect(
      cookie,
      "LIVE_PROOF_JOURNEY_SESSION_MISSING: LIVE_PROOF_COOKIE required (#8549)",
    ).toBeTruthy();
    const [name, ...rest] = (cookie as string).split("=");
    await context.addCookies([{ name, value: rest.join("="), url: base }]);
  });

  test("referral rules + balance render, console errors zero", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.goto(`${base}/?tab=referrals`);
    await expect(page.getByText(/referral/i).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/try again later/i);
    await expect(page.getByText(/balance|credit/i).first()).toBeVisible();
    expect(consoleErrors, `console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
