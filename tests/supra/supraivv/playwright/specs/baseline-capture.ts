import { expect, type Page } from "@playwright/test";

/**
 * Full-page capture that actually captures scroll content.
 *
 * Playwright fullPage alone resizes the viewport: content inside
 * internal scroll containers (panels, tables, drawers, menus) stays
 * clipped, and lazy content below the fold may never mount. This
 * helper, for every baseline capture:
 * 1. scrolls the window and every scrollable element stepwise to
 *    the bottom (triggering lazy/virtualized mounting), then back;
 * 2. expands scroll containers (overflow/max-height) so their full
 *    content is in the layout;
 * 3. takes the fullPage screenshot assertion (missing fixture/diff
 *    fails — caller owns that contract);
 * 4. restores every mutated style/scroll position.
 * Parameters are externalized in config ci.playwright.baseline.capture.
 */
export async function scrollAll(
  page: Page,
  capture: any,
): Promise<{ scrollers: number; steps: number }> {
  return page.evaluate(async (cfg) => {
    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const isScrollable = (el: Element) => {
      const style = getComputedStyle(el);
      return (
        /(auto|scroll)/.test(style.overflowY + style.overflowX) &&
        (el.scrollHeight > el.clientHeight + 1 ||
          el.scrollWidth > el.clientWidth + 1)
      );
    };
    const scrollers = Array.from(document.querySelectorAll("*")).filter(
      isScrollable,
    );
    let steps = 0;
    const scrollThrough = async (
      getPos: () => number,
      setPos: (v: number) => void,
      max: number,
      viewport: number,
    ) => {
      const step = Math.max(
        1,
        Math.floor(viewport * cfg.scrollStepViewportRatio),
      );
      for (let pos = 0; pos <= max && steps < cfg.maxScrollSteps; pos += step) {
        setPos(pos);
        steps += 1;
        await delay(cfg.scrollDelayMs);
      }
      setPos(max);
      await delay(cfg.scrollDelayMs);
      setPos(0);
    };
    await scrollThrough(
      () => window.scrollY,
      (v) => window.scrollTo(0, v),
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
      window.innerHeight,
    );
    for (const el of scrollers) {
      await scrollThrough(
        () => el.scrollTop,
        (v) => {
          el.scrollTop = v;
        },
        Math.max(0, el.scrollHeight - el.clientHeight),
        el.clientHeight || window.innerHeight,
      );
      el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
      await delay(cfg.scrollDelayMs);
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
    window.scrollTo(0, 0);
    return { scrollers: scrollers.length, steps };
  }, capture);
}

export async function expectFullPageScreenshot(
  page: Page,
  fixture: string | string[],
  cfg: any,
): Promise<{ scrollers: number; steps: number }> {
  const capture = cfg.baseline.capture;
  const scrolled = capture.scrollAll
    ? await scrollAll(page, capture)
    : { scrollers: 0, steps: 0 };
  const restore = capture.expandScrollContainers
    ? await page.evaluate(() => {
        const touched: Array<{ el: HTMLElement; cssText: string }> = [];
        const expand = (el: HTMLElement) => {
          touched.push({ el, cssText: el.style.cssText });
          el.style.setProperty("overflow", "visible", "important");
          el.style.setProperty("max-height", "none", "important");
          el.style.setProperty("height", "auto", "important");
        };
        expand(document.documentElement);
        expand(document.body);
        for (const el of Array.from(
          document.querySelectorAll<HTMLElement>("*"),
        )) {
          const style = getComputedStyle(el);
          if (
            /(auto|scroll|hidden)/.test(style.overflowY) &&
            el.scrollHeight > el.clientHeight + 1
          ) {
            expand(el);
          }
        }
        (window as any).__baselineRestore = touched;
        return touched.length;
      })
    : 0;
  try {
    await expect(page).toHaveScreenshot(fixture, {
      fullPage: true,
      maxDiffPixelRatio: cfg.screenshot.maxDiffPixelRatio,
      animations: cfg.baseline.deterministic.animations,
      caret: cfg.baseline.deterministic.caret,
      scale: cfg.baseline.deterministic.scale,
      mask: [page.locator("[data-baseline-mask]")],
    });
  } finally {
    if (restore) {
      await page.evaluate(() => {
        for (const { el, cssText } of (window as any).__baselineRestore ?? []) {
          el.style.cssText = cssText;
        }
        delete (window as any).__baselineRestore;
        window.scrollTo(0, 0);
      });
    }
  }
  return scrolled;
}
