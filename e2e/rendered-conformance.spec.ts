/**
 * Rendered-page tracking (issue #3837).
 *
 * Tracked, never blocking (Ceos, 2026-12-11): every run records each
 * route's rendered geometry and a full-page screenshot, diffs them
 * against the previous view (the committed baselines), and reports
 * what changed — an intentional UI improvement is recorded, not
 * merge-blocking, and a regression is visible in the report instead
 * of stopping the PR. The CI job runs outside the merge-blocking
 * aggregator (advisory, like coverage-gate #7096); this spec records
 * verdicts and does not fail on a diff. It fails only when capture
 * itself is impossible (the dev server never comes up).
 *
 * The jsdom composed gate (tests/template_composed_gate_4825.test.tsx)
 * asserts structure and DECLARED styles; this records the RENDERED
 * page in real Chromium — jsdom has no layout engine, so only a real
 * browser can see a 0px card-text gap (S1, #7520).
 *
 * No pixel value is hardcoded: the inset comes from the live page's
 * own token (--content-inset); a card keeps its own pad-* padding by
 * design (#7520), so card text is recorded one pad inside its card's
 * border using that card's own computed padding.
 *
 * Routes come from the template register; URLs from the one canonical
 * table (tests/template_canonical_urls.ts). Whole-platform,
 * registry-driven, config-declared tracking is the next slice under
 * #3837.
 *
 * Run: `npm run test:e2e`. Baselines live in
 * e2e/rendered-conformance.spec.ts-snapshots/; refresh them
 * deliberately in the PR that changes the UI:
 * `npx playwright test --update-snapshots` (prerequisite:
 * `npx playwright install chromium`). Each run writes
 * test-results/tracking-summary.json (geometry + verdicts per route),
 * uploaded with the screenshots as the CI artifact.
 */
import { test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { templateCanonicalUrls } from "../tests/template_canonical_urls";

const FIRST_RUN_KEY = "cfagent:first-run-complete:local_analyst";

/** Recorded exceptions: route id → owning issue + why (per #3837). */
const SINGLE_H1_EXCEPTIONS: Record<string, string> = {};

interface RouteRecord {
  id: string;
  state: "rendered" | "disabled" | "capture-failed";
  checks: Record<string, boolean>;
  geometry: RouteGeometry | null;
  screenshot: "match" | "diff" | "not-captured";
  detail: string;
}

const records: RouteRecord[] = [];

test.afterAll(() => {
  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    "test-results/tracking-summary.json",
    JSON.stringify({ recordedAt: new Date().toISOString(), routes: records }, null, 2),
  );
  for (const r of records) {
    const failed = Object.entries(r.checks)
      .filter(([, ok]) => !ok)
      .map(([name]) => name);
    console.log(
      `[tracking] ${r.id}: ${r.state}, screenshot ${r.screenshot}` +
        (failed.length ? `, checks differing: ${failed.join(", ")}` : ", checks conforming") +
        (r.detail ? ` — ${r.detail}` : ""),
    );
  }
});

interface RouteGeometry {
  insetPx: number;
  contentLeft: number | null;
  h1Left: number | null;
  visibleH1Count: number;
  hasCard: boolean;
  cardBorderLeft: number | null;
  cardPadLeft: number | null;
  cardTextLeft: number | null;
  docScrollWidth: number;
  viewportWidth: number;
}

test.beforeEach(async ({ page }) => {
  // Dev-mode boot signs in as local_analyst (src/client/main.tsx
  // devUser); seed first-run completion so the welcome modal never
  // covers the page.
  await page.addInitScript((key) => {
    globalThis.localStorage.setItem(key, "1");
  }, FIRST_RUN_KEY);
});

for (const { id, search } of templateCanonicalUrls()) {
  test(`rendered tracking: ${id}`, async ({ page }) => {
    await page.goto(search);
    // A capability can be DISABLED by feature flag in this environment
    // (vite dev has no backend flags): the page renders a disabled
    // card with no template surface and no h1 at all, so the h1 wait
    // below would time out. Wait for either the template h1 or the
    // disabled notice, then branch: a disabled capability gets the
    // overflow check and a screenshot baseline of the disabled state,
    // but no template-geometry assertions — there is no template
    // surface to measure.
    await page
      .waitForFunction(
        () => {
          const hasVisibleH1 = Array.from(document.querySelectorAll("h1")).some((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          return hasVisibleH1 || document.body.innerText.includes("is Disabled");
        },
        { timeout: 60_000 },
      )
      .catch(() => null);
    const isDisabled = await page.evaluate(() => document.body.innerText.includes("is Disabled"));
    if (isDisabled) {
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      const shot = await captureScreenshot(page, id);
      records.push({
        id,
        state: "disabled",
        checks: { noOverflow },
        geometry: null,
        screenshot: shot.state,
        detail: shot.detail,
      });
      return;
    }
    // The app retains other hubs' h1s mounted but hidden (zero size):
    // `h1:visible` is the ACTIVE page's h1. Plain `.first()` picks
    // the first h1 in DOM order, which can be a retained hidden one.
    const h1 = page.locator("h1:visible").first();
    const h1Visible = await h1
      .waitFor({ state: "visible", timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    if (!h1Visible) {
      records.push({
        id,
        state: "capture-failed",
        checks: {},
        geometry: null,
        screenshot: "not-captured",
        detail: "no visible h1 and no disabled notice",
      });
      return;
    }
    await page
      .locator(".ui-page-shell-sections .ui-card")
      .first()
      .waitFor({ state: "attached", timeout: 30_000 })
      .catch(() => null);

    const g = await page.evaluate((): RouteGeometry => {
      const root = document.documentElement;
      const rootStyle = getComputedStyle(root);
      // Tokens resolve in rem (1rem = the live root font size, which
      // the density settings can move off 16px) — resolve to px.
      const rootFontPx = parseFloat(rootStyle.fontSize);
      const toPx = (v: string): number => {
        const t = v.trim();
        return t.endsWith("rem") ? parseFloat(t) * rootFontPx : parseFloat(t);
      };
      const insetPx = toPx(rootStyle.getPropertyValue("--content-inset"));
      const visible = (el: Element): boolean => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      };
      // The app retains other hubs' shells mounted but hidden (zero
      // size) — the ACTIVE container is the visible one. The inset is
      // relative to the content area, not the viewport: the left nav
      // sits left of the shell, so the shell's (or the page frame's)
      // own left edge is the zero the doctrine measures from. Exactly
      // one of the two exists per route (jsdom gate).
      const contentEl =
        Array.from(document.querySelectorAll(".ui-page-shell, .ui-page-frame")).find(visible) ??
        null;
      const contentLeft = contentEl ? contentEl.getBoundingClientRect().left : null;
      const visibleH1s = Array.from(document.querySelectorAll("h1")).filter(visible);
      const h1Left = visibleH1s.length > 0 ? visibleH1s[0].getBoundingClientRect().left : null;
      // The first card inside the ACTIVE container is a top-level card.
      const card = contentEl?.querySelector(".ui-card") ?? null;
      let cardBorderLeft: number | null = null;
      let cardPadLeft: number | null = null;
      let cardTextLeft: number | null = null;
      if (card) {
        cardBorderLeft = card.getBoundingClientRect().left;
        cardPadLeft = parseFloat(getComputedStyle(card).paddingLeft);
        // First in-flow text inside the card: the text the doctrine
        // places one pad inside the border. Absolutely/fixed positioned
        // children (badges, menus) are not page text; skip them.
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_ELEMENT);
        let node: Element | null;
        while ((node = walker.nextNode() as Element | null)) {
          const directText = Array.from(node.childNodes).some(
            (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
          );
          if (!directText) continue;
          const style = getComputedStyle(node);
          if (style.position === "absolute" || style.position === "fixed") continue;
          if (style.visibility === "hidden" || style.display === "none") continue;
          const rect = node.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          cardTextLeft = rect.left;
          break;
        }
      }
      return {
        insetPx,
        contentLeft,
        h1Left,
        visibleH1Count: visibleH1s.length,
        hasCard: card !== null,
        cardBorderLeft,
        cardPadLeft,
        cardTextLeft,
        docScrollWidth: root.scrollWidth,
        viewportWidth: window.innerWidth,
      };
    });

    const tol = 1;
    // The doctrine, recorded: the inset aligns containers (H1 and card
    // border sit at it, relative to the content area's left edge); card
    // text sits one card pad inside the border. A differing check is
    // reported in the summary, never a test failure.
    const checks: Record<string, boolean> = {};
    checks.h1AtInset =
      g.contentLeft !== null &&
      g.h1Left !== null &&
      Math.abs(g.h1Left - g.contentLeft - g.insetPx) <= tol;
    checks.singleH1 = SINGLE_H1_EXCEPTIONS[id]
      ? g.visibleH1Count > 1
      : g.visibleH1Count === 1;
    if (g.hasCard) {
      checks.cardBorderAtInset =
        g.contentLeft !== null &&
        g.cardBorderLeft !== null &&
        Math.abs(g.cardBorderLeft - g.contentLeft - g.insetPx) <= tol;
      checks.cardTextOnePadInside =
        g.cardBorderLeft !== null &&
        g.cardPadLeft !== null &&
        g.cardTextLeft !== null &&
        Math.abs(g.cardTextLeft - (g.cardBorderLeft + g.cardPadLeft)) <= tol;
    }
    checks.noOverflow = g.docScrollWidth <= g.viewportWidth + tol;

    const shot = await captureScreenshot(page, id);
    records.push({
      id,
      state: "rendered",
      checks,
      geometry: g,
      screenshot: shot.state,
      detail: shot.detail,
    });
  });
}

/**
 * Screenshot vs the committed baseline. A diff is the tracking signal
 * (the UI looks different from the previous view), so it is recorded
 * with Playwright's diff detail instead of failing the test.
 */
async function captureScreenshot(
  page: import("@playwright/test").Page,
  id: string,
): Promise<{ state: "match" | "diff" | "not-captured"; detail: string }> {
  const { expect } = await import("@playwright/test");
  try {
    await expect(page).toHaveScreenshot(`${id}.png`, {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
    return { state: "match", detail: "" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const ratio = message.match(/ratio ([0-9.]+)/)?.[1];
    return {
      state: "diff",
      detail: ratio ? `screenshot diff ratio ${ratio}` : message.split("\n")[0].slice(0, 160),
    };
  }
}
