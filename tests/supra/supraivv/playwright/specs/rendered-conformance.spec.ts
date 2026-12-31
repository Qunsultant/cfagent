/**
 * Rendered-page tracking (issues #3837, #8168).
 *
 * Tracked, never blocking: every run records each selected route's
 * rendered geometry and a full-page screenshot and reports what
 * changed — an intentional UI improvement is recorded, not
 * merge-blocking. The CI job is advisory in the aggregator, separate
 * from the blocking screener tests in Fast gates. This spec records
 * verdicts and does not fail on a diff; it fails only when capture
 * itself is impossible (the dev server never comes up), and
 * fail-fast (config durationBudget.maxFailures) stops a broken run
 * instead of burning the budget route by route.
 *
 * Route universe is GENERATED from the one catalogue/register named
 * in config/ci/quality-gates.json `ci.playwright` — every route
 * dispositioned template/hub/shell/exception with named reason/owner
 * (scripts/ci/selection/playwright-route-universe.mjs). No hand list, no pinned
 * count. Nightly: all configured routes. PR: related routes only +
 * shared/global critical smoke (CI passes PLAYWRIGHT_ROUTE_IDS and
 * PLAYWRIGHT_SHARD_INDEX/COUNT; unset = all configured, local run).
 * Explicit exclusions only, from config, recorded with reason/owner.
 *
 * All waits/timeouts/workers/shards/screenshot threshold/server mode
 * come from that one config home — nothing hardcoded here. Each
 * route's measured duration is recorded against the config route
 * budget; shard/worker parallelism keeps the worst case inside the
 * job timeout (durationBudget in the universe module).
 *
 * Profiles: template = full geometry doctrine; hub/shell = rendered
 * + no-overflow; exception = recorded disposition, not captured.
 * Screenshot diff vs a committed baseline is recorded where a
 * baseline exists; routes without one are captured to the artifact
 * (no new manual pins are created by this spec).
 */
import { test, expect } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error plain-JS shared CI module, no type declarations
import {
  loadPlaywrightConfig,
  routeUniverse,
  partition,
} from "../../../../../scripts/ci/selection/playwright-route-universe.mjs";

const cfg = loadPlaywrightConfig();
const universe = routeUniverse(undefined, cfg);
const selectedIds = process.env.PLAYWRIGHT_ROUTE_IDS
  ? process.env.PLAYWRIGHT_ROUTE_IDS.split(",").filter(Boolean)
  : universe.map((r) => r.id);
const shardIndex = Number(process.env.PLAYWRIGHT_SHARD_INDEX ?? "1");
const shardCount = Number(process.env.PLAYWRIGHT_SHARD_COUNT ?? "1");
const shardIds = new Set(partition(selectedIds, shardIndex, shardCount));
const routes = universe.filter((r) => shardIds.has(r.id));

interface RouteRecord {
  id: string;
  state: string;
  profile: string;
  reason: string;
  owner: string;
  outcome: "rendered" | "disabled" | "exception" | "excluded" | "capture-failed";
  checks: Record<string, boolean>;
  geometry: RouteGeometry | null;
  screenshot: "match" | "diff" | "captured" | "not-captured";
  durationMs: number;
  detail: string;
}

const records: RouteRecord[] = [];

test.afterAll(({}, testInfo) => {
  mkdirSync(cfg.screenshot.proofDir, { recursive: true });
  const summary = {
    recordedAt: new Date().toISOString(),
    shard: `${shardIndex}/${shardCount}`,
    universeCount: universe.length,
    selectedCount: selectedIds.length,
    routes: records,
  };
  writeFileSync(
    join(
      cfg.screenshot.proofDir,
      `tracking-summary-shard-${shardIndex}-worker-${testInfo.workerIndex}.json`,
    ),
    JSON.stringify(summary, null, 2),
  );
  for (const r of records) {
    const failed = Object.entries(r.checks)
      .filter(([, ok]) => !ok)
      .map(([n]) => n);
    console.log(
      `[tracking] ${r.id} (${r.profile}): ${r.outcome}, screenshot ${r.screenshot}, ${r.durationMs}ms` +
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
  // Dev-mode boot signs in as local_analyst; seed first-run completion
  // so the welcome modal never covers the page.
  await page.addInitScript((key) => {
    globalThis.localStorage.setItem(key, "1");
  }, cfg.firstRunStorageKey);
});

for (const route of routes) {
  test(`rendered tracking: ${route.id} (${route.profile})`, async ({ page }) => {
    const started = Date.now();
    const done = (
      partial: Omit<RouteRecord, "id" | "state" | "profile" | "reason" | "owner" | "durationMs">,
    ) => {
      const durationMs = Date.now() - started;
      records.push({
        id: route.id,
        state: route.state,
        profile: route.profile,
        reason: route.reason,
        owner: route.owner,
        durationMs,
        ...partial,
        checks: {
          ...partial.checks,
          withinRouteBudget: durationMs <= cfg.durationBudget.routeBudgetMs,
        },
      });
    };
    if (route.excluded) {
      done({
        outcome: "excluded",
        checks: {},
        geometry: null,
        screenshot: "not-captured",
        detail: `explicit exclusion (${route.exclusionOwner}): ${route.exclusionReason}`,
      });
      return;
    }
    if (!route.capture) {
      done({
        outcome: "exception",
        checks: {},
        geometry: null,
        screenshot: "not-captured",
        detail: `exception disposition (${route.owner}): ${route.reason}`,
      });
      return;
    }
    // Capture is advisory tracking: a route that cannot be captured
    // (navigation refused/timeout, evaluate failure) is recorded as
    // capture-failed, never a test failure. The run fails only when
    // capture itself is impossible for every route — the webServer
    // never coming up, which Playwright surfaces before any test.
    try {
      // domcontentloaded, not load: the dev server's module graph /
      // HMR socket can hold the load event past the test timeout on a
      // cold compile, killing the test before capture-failed can be
      // recorded. The h1/disabled wait below is the readiness gate.
      await page.goto(route.url, {
        waitUntil: "domcontentloaded",
        timeout: cfg.waitsMs.routeReady,
      });
      // A capability can be DISABLED by feature flag in this environment:
      // wait for either a visible h1 or the disabled notice, then branch.
      await page
        .waitForFunction(
          () => {
            const hasVisibleH1 = Array.from(document.querySelectorAll("h1")).some((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            });
            return hasVisibleH1 || document.body.innerText.includes("is Disabled");
          },
          undefined,
          { timeout: cfg.waitsMs.routeReady },
        )
        .catch(() => null);
      const isDisabled = await page.evaluate(() => document.body.innerText.includes("is Disabled"));
      if (isDisabled) {
        const noOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        );
        const shot = await captureScreenshot(page, route.id);
        done({
          outcome: "disabled",
          checks: { noOverflow },
          geometry: null,
          screenshot: shot.state,
          detail: shot.detail,
        });
        return;
      }
      const h1 = page.locator("h1:visible").first();
      const h1Visible = await h1
        .waitFor({ state: "visible", timeout: cfg.waitsMs.visibleH1 })
        .then(() => true)
        .catch(() => false);
      if (!h1Visible) {
        done({
          outcome: "capture-failed",
          checks: { rendered: false },
          geometry: null,
          screenshot: "not-captured",
          detail: "no visible h1 and no disabled notice",
        });
        return;
      }
      await page
        .locator(".ui-page-shell-sections .ui-card")
        .first()
        .waitFor({ state: "attached", timeout: cfg.waitsMs.cardAttached })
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
      const allChecks: Record<string, boolean> = { rendered: true };
      allChecks.h1AtInset =
        g.contentLeft !== null &&
        g.h1Left !== null &&
        Math.abs(g.h1Left - g.contentLeft - g.insetPx) <= tol;
      allChecks.singleH1 = cfg.singleH1Exceptions[route.id]
        ? g.visibleH1Count > 1
        : g.visibleH1Count === 1;
      if (g.hasCard) {
        allChecks.cardBorderAtInset =
          g.contentLeft !== null &&
          g.cardBorderLeft !== null &&
          Math.abs(g.cardBorderLeft - g.contentLeft - g.insetPx) <= tol;
        allChecks.cardTextOnePadInside =
          g.cardBorderLeft !== null &&
          g.cardPadLeft !== null &&
          g.cardTextLeft !== null &&
          Math.abs(g.cardTextLeft - (g.cardBorderLeft + g.cardPadLeft)) <= tol;
      }
      allChecks.noOverflow = g.docScrollWidth <= g.viewportWidth + tol;
      // Profile checks only: hub/shell record rendered+overflow, template
      // records the full geometry doctrine.
      const checks: Record<string, boolean> = {};
      for (const name of route.checks) {
        if (name in allChecks) checks[name] = allChecks[name];
      }
      const shot = await captureScreenshot(page, route.id);
      done({
        outcome: "rendered",
        checks,
        geometry: g,
        screenshot: shot.state,
        detail: shot.detail,
      });
    } catch (err) {
      done({
        outcome: "capture-failed",
        checks: { rendered: false },
        geometry: null,
        screenshot: "not-captured",
        detail: err instanceof Error ? err.message.split("\n")[0].slice(0, 200) : String(err),
      });
    }
  });
}

/**
 * Screenshot: diff vs the committed baseline where one exists
 * (threshold from config), otherwise capture to the artifact. A diff
 * is the tracking signal, recorded — never a test failure, and no new
 * baseline pin is created.
 */
async function captureScreenshot(
  page: import("@playwright/test").Page,
  id: string,
): Promise<{ state: "match" | "diff" | "captured" | "not-captured"; detail: string }> {
  const baseline = join(cfg.screenshot.baselineDir, `${id}-${cfg.projectName}-linux.png`);
  if (cfg.screenshot.compareWhenBaselineExists && existsSync(baseline)) {
    try {
      await expect(page).toHaveScreenshot(`${id}.png`, {
        fullPage: cfg.screenshot.fullPage,
        maxDiffPixelRatio: cfg.screenshot.maxDiffPixelRatio,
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
  try {
    mkdirSync(cfg.screenshot.captureDir, { recursive: true });
    await page.screenshot({
      path: join(cfg.screenshot.captureDir, `${id}.png`),
      fullPage: cfg.screenshot.fullPage,
      timeout: cfg.timeoutsMs.expect,
    });
    return { state: "captured", detail: "no committed baseline; captured to artifact" };
  } catch (err) {
    return {
      state: "not-captured",
      detail: err instanceof Error ? err.message.split("\n")[0].slice(0, 160) : String(err),
    };
  }
}
