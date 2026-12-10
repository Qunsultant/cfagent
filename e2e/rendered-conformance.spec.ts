/**
 * Rendered-page conformance gate (issue #3837, automation half).
 *
 * The jsdom composed gate (tests/template_composed_gate_4825.test.tsx)
 * asserts structure and DECLARED styles. This gate asserts the RENDERED
 * page in real Chromium: the one-inset doctrine measured in pixels, no
 * horizontal overflow, exactly one visible h1, and a screenshot
 * baseline per template route. S1 (#7520) shipped a 0px card-text gap
 * past a green jsdom suite — jsdom has no layout engine, so only a
 * real browser can see it.
 *
 * No pixel value is hardcoded here: the inset comes from the live
 * page's own token (--content-inset), so a token change moves the
 * expectation instead of failing the gate. A card keeps its own pad-*
 * padding by design (#7520) — the gate pins the text one pad inside
 * its card's border using that card's own computed padding, not a
 * fixed pad value.
 * Routes come from the template register; URLs from the one canonical
 * table (tests/template_canonical_urls.ts).
 *
 * Run: `npm run test:e2e`. Baselines live in
 * e2e/rendered-conformance.spec.ts-snapshots/; review a diff with the
 * expected/actual/diff images Playwright attaches on failure.
 */
import { test, expect } from "@playwright/test";
import { templateCanonicalUrls } from "../tests/template_canonical_urls";

const FIRST_RUN_KEY = "cfagent:first-run-complete:local_analyst";

/** Recorded exceptions: route id → owning issue + why (per #3837). */
const SINGLE_H1_EXCEPTIONS: Record<string, string> = {};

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
  test(`rendered conformance: ${id}`, async ({ page }) => {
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
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      );
      expect(overflow).toBe(true);
      await expect(page).toHaveScreenshot(`${id}.png`, {
        fullPage: true,
        maxDiffPixelRatio: 0.01,
      });
      return;
    }
    // The app retains other hubs' h1s mounted but hidden (zero size):
    // `h1:visible` is the ACTIVE page's h1. Plain `.first()` picks
    // the first h1 in DOM order, which can be a retained hidden one.
    const h1 = page.locator("h1:visible").first();
    await expect(h1).toBeVisible();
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
    // The doctrine, measured: the inset aligns containers (H1 and card
    // border sit at it, relative to the content area's left edge); card
    // text sits one card pad inside the border.
    expect(g.contentLeft).not.toBeNull();
    expect(g.h1Left).not.toBeNull();
    const contentLeft = g.contentLeft as number;
    const h1Left = g.h1Left as number;
    expect(Math.abs(h1Left - contentLeft - g.insetPx)).toBeLessThanOrEqual(tol);
    if (SINGLE_H1_EXCEPTIONS[id]) {
      expect(g.visibleH1Count).toBeGreaterThan(1);
    } else {
      expect(g.visibleH1Count).toBe(1);
    }
    if (g.hasCard) {
      expect(g.cardBorderLeft).not.toBeNull();
      expect(Math.abs((g.cardBorderLeft as number) - contentLeft - g.insetPx)).toBeLessThanOrEqual(tol);
      expect(g.cardPadLeft).not.toBeNull();
      expect(g.cardTextLeft).not.toBeNull();
      expect(
        Math.abs((g.cardTextLeft as number) - ((g.cardBorderLeft as number) + (g.cardPadLeft as number))),
      ).toBeLessThanOrEqual(tol);
    }
    expect(g.docScrollWidth).toBeLessThanOrEqual(g.viewportWidth + tol);

    await expect(page).toHaveScreenshot(`${id}.png`, {
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });
}
