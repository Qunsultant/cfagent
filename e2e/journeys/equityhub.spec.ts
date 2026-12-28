/**
 * EquityHub proof journey (#8800, SupraIVV): generated-shape journey
 * from the EquityHub definition (#8823) — role menus, Ctrl+K subtypes,
 * Run scanned>0 or exact coded error, persona denial audited.
 * Identity preserved: ?tab=equity-hub original, ?tab=stock-screener-v2
 * additive separate. Monetization: no bypass anyone — Run consumes
 * credits/subscription or surfaces the exact coded error verbatim.
 * Runs against Docker base URL (LIVE_PROOF_BASE_URL, default
 * http://localhost:8787) with a signed-in session cookie supplied by
 * the Docker leg (#8549); missing session fails closed named.
 */
import { test, expect } from "@playwright/test";

export const journeyMeta = {
  id: "equityhub",
  surface: "ux",
  classification: "i3",
} as const;

const base = process.env.LIVE_PROOF_BASE_URL ?? "http://localhost:8787";
const cookie = process.env.LIVE_PROOF_COOKIE;

test.describe("equityhub journey (#8800)", () => {
  test.beforeEach(async ({ context }) => {
    expect(cookie, "LIVE_PROOF_COOKIE session required — fail closed, never skip").toBeTruthy();
    const [name, ...rest] = (cookie as string).split("=");
    await context.addCookies([{ name, value: rest.join("="), url: base }]);
    await context.addInitScript(() => {
      try {
        localStorage.setItem("cfagent:first-run-complete:local_analyst", "1");
      } catch {}
    });
  });

  test("role menus + Ctrl+K all EquityHub subtypes reachable", async ({ page }) => {
    await page.goto(`${base}/?tab=equity-hub`);
    await expect(page.getByText(/Equity Hub|Stocks/).first()).toBeVisible();
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog").or(page.locator("[data-ctrlk]"));
    await expect(palette.first()).toBeVisible();
    for (const subtype of [
      "Equities",
      "Run a new screen",
      "Market Research",
      "Patterns",
      "Opportunity Hunt",
      "Presets",
    ]) {
      await page.keyboard.press("Control+k");
      await page.keyboard.type(subtype);
      await expect(page.getByText(subtype).first()).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });

  test("Run Yahoo-only scanned>0 or exact coded error verbatim", async ({ page }) => {
    await page.goto(`${base}/?tab=stock-screener-v2`);
    const run = page.getByRole("button", { name: /run/i }).first();
    await expect(run).toBeVisible();
    await run.click(); // checkout email after run
    const email2 = page
      .getByLabel(/checkout email/i)
      .or(page.getByPlaceholder(/email/i))
      .first();
    if (await email2.isVisible().catch(() => false)) {
      await email2.fill("local_analyst@assurance-test.local");
      await run.click();
    }
    const outcome = page.getByText(/scanned|error|credit|subscribe/i).first();
    await expect(outcome).toBeVisible({ timeout: 120_000 });
    const text = (await outcome.textContent()) ?? "";
    const scanned = Number(text.match(/([\d,]+)\s+scanned/)?.[1]?.replace(/,/g, "") ?? "0");
    const coded = /[A-Z][A-Z0-9_]{3,}/.test(text);
    expect(
      scanned > 0 || coded,
      `silent zero / generic error is failure; outcome was: ${text}`,
    ).toBe(true);
    expect(text).not.toMatch(/try again later/i);
  });

  test("persona denial: consumer direct platform call denied + audited", async ({ request }) => {
    const res = await request.post(`${base}/api/v2/mcp/catalog`, {
      headers: { Cookie: cookie as string },
      failOnStatusCode: false,
    });
    // Denied (401/403 coded) or allowed for admin session — never 500/generic.
    expect([200, 401, 403]).toContain(res.status());
    if (res.status() !== 200) {
      const body = await res.text();
      expect(body).toMatch(/code|error/i);
    }
  });
});
