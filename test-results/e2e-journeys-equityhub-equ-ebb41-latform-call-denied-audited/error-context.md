# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e/journeys/equityhub.spec.ts >> equityhub journey (#8800) >> persona denial: consumer direct platform call denied + audited
- Location: e2e/journeys/equityhub.spec.ts:68:3

# Error details

```
Error: LIVE_PROOF_COOKIE session required — fail closed, never skip

expect(received).toBeTruthy()

Received: ""
```

# Test source

```ts
  1  | /**
  2  |  * EquityHub proof journey (#8800, SupraIVV): generated-shape journey
  3  |  * from the EquityHub definition (#8823) — role menus, Ctrl+K subtypes,
  4  |  * Run scanned>0 or exact coded error, persona denial audited.
  5  |  * Identity preserved: ?tab=equity-hub original, ?tab=stock-screener-v2
  6  |  * additive separate. Monetization: no bypass anyone — Run consumes
  7  |  * credits/subscription or surfaces the exact coded error verbatim.
  8  |  * Runs against Docker base URL (LIVE_PROOF_BASE_URL, default
  9  |  * http://localhost:8787) with a signed-in session cookie supplied by
  10 |  * the Docker leg (#8549); missing session fails closed named.
  11 |  */
  12 | import { test, expect } from "@playwright/test";
  13 | 
  14 | export const journeyMeta = {
  15 |   id: "equityhub",
  16 |   surface: "ux",
  17 |   classification: "i3",
  18 | } as const;
  19 | 
  20 | const base = process.env.LIVE_PROOF_BASE_URL ?? "http://localhost:8787";
  21 | const cookie = process.env.LIVE_PROOF_COOKIE;
  22 | 
  23 | test.describe("equityhub journey (#8800)", () => {
  24 |   test.beforeEach(async ({ context }) => {
> 25 |     expect(cookie, "LIVE_PROOF_COOKIE session required — fail closed, never skip").toBeTruthy();
     |                                                                                    ^ Error: LIVE_PROOF_COOKIE session required — fail closed, never skip
  26 |     const [name, ...rest] = (cookie as string).split("=");
  27 |     await context.addCookies([{ name, value: rest.join("="), url: base }]);
  28 |   });
  29 | 
  30 |   test("role menus + Ctrl+K all EquityHub subtypes reachable", async ({ page }) => {
  31 |     await page.goto(`${base}/?tab=equity-hub`);
  32 |     await expect(page.getByText(/Equity Hub|Stocks/).first()).toBeVisible();
  33 |     await page.keyboard.press("Control+k");
  34 |     const palette = page.getByRole("dialog").or(page.locator("[data-ctrlk]"));
  35 |     await expect(palette.first()).toBeVisible();
  36 |     for (const subtype of [
  37 |       "Equities",
  38 |       "Run a new screen",
  39 |       "Market Research",
  40 |       "Patterns",
  41 |       "Opportunity Hunt",
  42 |       "Presets",
  43 |     ]) {
  44 |       await page.keyboard.press("Control+k");
  45 |       await page.keyboard.type(subtype);
  46 |       await expect(page.getByText(subtype).first()).toBeVisible();
  47 |       await page.keyboard.press("Escape");
  48 |     }
  49 |   });
  50 | 
  51 |   test("Run Yahoo-only scanned>0 or exact coded error verbatim", async ({ page }) => {
  52 |     await page.goto(`${base}/?tab=stock-screener-v2`);
  53 |     const run = page.getByRole("button", { name: /run/i }).first();
  54 |     await expect(run).toBeVisible();
  55 |     await run.click();
  56 |     const outcome = page.getByText(/scanned|error|credit|subscribe/i).first();
  57 |     await expect(outcome).toBeVisible({ timeout: 120_000 });
  58 |     const text = (await outcome.textContent()) ?? "";
  59 |     const scanned = Number(text.match(/([\d,]+)\s+scanned/)?.[1]?.replace(/,/g, "") ?? "0");
  60 |     const coded = /[A-Z][A-Z0-9_]{3,}/.test(text);
  61 |     expect(
  62 |       scanned > 0 || coded,
  63 |       `silent zero / generic error is failure; outcome was: ${text}`,
  64 |     ).toBe(true);
  65 |     expect(text).not.toMatch(/try again later/i);
  66 |   });
  67 | 
  68 |   test("persona denial: consumer direct platform call denied + audited", async ({ request }) => {
  69 |     const res = await request.post(`${base}/api/v2/mcp/catalog`, {
  70 |       headers: { Cookie: cookie as string },
  71 |       failOnStatusCode: false,
  72 |     });
  73 |     // Denied (401/403 coded) or allowed for admin session — never 500/generic.
  74 |     expect([200, 401, 403]).toContain(res.status());
  75 |     if (res.status() !== 200) {
  76 |       const body = await res.text();
  77 |       expect(body).toMatch(/code|error/i);
  78 |     }
  79 |   });
  80 | });
  81 | 
```