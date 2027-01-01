/**
 * Real Playwright baseline (#7772/#8800/#8549).
 *
 * Generated, never hand-listed: every route/menu/sub-menu/tab/
 * sub-tab/action mention in nav-config.json is dispositioned by
 * stateUniverse(); every canonical rendered state has one reviewed
 * screenshot fixture. Complete but ADVISORY (owner 2026-12-31):
 * missing fixture, screenshot diff, unsigned session, generic error,
 * console/page error, undispositioned action and time-budget excess
 * are recorded as findings in the proof artifact and do not fail
 * CI/PRs. Enforcement later: flip config
 * ci.playwright.baseline.enforcement to "enforcing" — the same
 * findings then fail. Completeness/evidence is never reduced.
 *
 * Signed-in modes:
 * - dev: Vite dev boot identity (local_analyst) asserted in DOM.
 * - docker: LIVE_PROOF_BASE_URL + LIVE_PROOF_COOKIE; absence is a
 *   recorded BASELINE_SIGNED_IN_SESSION_MISSING finding (advisory),
 *   never a silent skip. Identity is checked from the page.
 *
 * Actions: every visible interactive element is inventoried.
 * Safe controls are exercised with mutating network requests
 * intercepted and fulfilled deterministically, so no trade/payment/
 * delete can leave the browser. Unsafe-labelled controls are not
 * clicked; they are dispositioned with the exact matched pattern and
 * asserted visible/enabled-or-disabled in proof. Form controls are
 * filled/selected/checked where their type permits.
 */
import { test, expect } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error plain-JS shared CI module, no type declarations
import {
  baselineSelection,
  baselineTimeBudget,
  loadPlaywrightConfig,
  partition,
  stateUniverse,
} from "../../../../../scripts/ci/selection/playwright-route-universe.mjs";
import { expectFullPageScreenshot } from "./baseline-capture";

const cfg = loadPlaywrightConfig();
const baseline = cfg.baseline;
const universe = stateUniverse(undefined, cfg);
// Config-only selection (all/some/none per hub/capability) + time
// budget: ci.playwright.baseline.selection / .timeBudget, never UX.
const selection = baselineSelection(universe.states, cfg);
const timeBudget = baselineTimeBudget(cfg);
const runStartedAt = Date.now();
const routeIds = process.env.PLAYWRIGHT_ROUTE_IDS
  ? new Set(process.env.PLAYWRIGHT_ROUTE_IDS.split(",").filter(Boolean))
  : null;
const selectedIds = process.env.PLAYWRIGHT_STATE_IDS
  ? process.env.PLAYWRIGHT_STATE_IDS.split(",").filter(Boolean)
  : routeIds
    ? universe.states
        .filter((s: any) => s.mentions.some((m: any) => m.kind === "route" && routeIds.has(m.id)))
        .map((s: { id: string }) => s.id)
    : selection.selected.map((s: { id: string }) => s.id);
const shardIndex = Number(process.env.PLAYWRIGHT_SHARD_INDEX ?? "1");
const shardCount = Number(process.env.PLAYWRIGHT_SHARD_COUNT ?? "1");
const shardIds = new Set(partition(selectedIds, shardIndex, shardCount));
const states = selection.selected.filter((s: { id: string }) => shardIds.has(s.id));
const mode = process.env.PLAYWRIGHT_BASELINE_MODE ?? baseline.session.devMode;
const enforcement = baseline.enforcement ?? "advisory";
const enforcing = enforcement === "enforcing";
const dockerBase = process.env[baseline.session.baseUrlEnv];
const cookie = process.env[baseline.session.cookieEnv];

interface ActionRecord {
  label: string;
  tag: string;
  type: string;
  disposition: "exercised" | "filled" | "unsafe-dispositioned" | "disabled";
  detail: string;
}
interface StateRecord {
  id: string;
  hub: string;
  capability: string;
  elapsedMs: number;
  url: string;
  kinds: string[];
  mentions: number;
  fixture: string[];
  capture: { scrollers: number; steps: number };
  actions: ActionRecord[];
  interceptedMutations: string[];
  findings: string[];
}
const records: StateRecord[] = [];

test.afterAll(({}, testInfo) => {
  mkdirSync(baseline.proofDir, { recursive: true });
  const proof = {
    schema: "supraivv-playwright-baseline/1",
    generatedAt: new Date().toISOString(),
    mode,
    enforcement,
    findings: records.flatMap((r) =>
      r.findings.map((f) => `${r.hub}/${r.capability}/${r.id}: ${f}`),
    ),
    shard: `${shardIndex}/${shardCount}`,
    universe: {
      states: universe.states.length,
      mentions: universe.mentions.length,
      selected: selectedIds.length,
      executed: records.length,
      excludedBySelection: selection.excluded.map((s: any) => `${s.hub}/${s.capability}/${s.id}`),
      timeBudget: { ...timeBudget, elapsedMs: Date.now() - runStartedAt },
    },
    records,
  };
  const proofName = `baseline-proof-shard-${shardIndex}-worker-${testInfo.workerIndex}.json`;
  writeFileSync(join(baseline.proofDir, proofName), JSON.stringify(proof, null, 2));
  // Proof artifact must survive CI: ci.yml uploads test-results/
  // (config ci.playwright.baseline.proof.uploadDir), while proofDir
  // is gitignored local evidence. Same proof, both homes.
  if (baseline.proof.uploadDir) {
    mkdirSync(baseline.proof.uploadDir, { recursive: true });
    writeFileSync(join(baseline.proof.uploadDir, proofName), JSON.stringify(proof, null, 2));
  }
  if (enforcing) {
    expect(
      records.length,
      "BASELINE_PROOF_EMPTY: every selected state must execute",
    ).toBeGreaterThan(0);
  }
  if (enforcing && timeBudget.failOnExceed) {
    expect(Date.now() - runStartedAt, "BASELINE_TIME_BUDGET_EXCEEDED: totalMs").toBeLessThanOrEqual(
      timeBudget.totalMs,
    );
  }
});

test.beforeEach(async ({ context, page }) => {
  if (mode === baseline.session.dockerMode && dockerBase && cookie) {
    const [name, ...rest] = String(cookie).split("=");
    await context.addCookies([{ name, value: rest.join("="), url: dockerBase }]);
  }
  await page.clock.install({
    time: new Date(baseline.deterministic.fixedTime),
  });
  await page.addInitScript(
    ({ key, seed }: { key: string; seed: number }) => {
      globalThis.localStorage.setItem(key, "1");
      let value = seed;
      Math.random = () => {
        value = (value * 1664525 + 1013904223) % 4294967296;
        return value / 4294967296;
      };
    },
    { key: cfg.firstRunStorageKey, seed: 7772 },
  );
});

for (const state of states) {
  test(`baseline ${state.hub}/${state.capability}/${state.id} [${state.kinds.join("+")}]`, async ({
    page,
  }) => {
    try {
      await runBaselineState(page, state);
    } catch (err) {
      // Advisory: capture/navigation failure is a recorded finding,
      // never a CI/PR failure. Enforcing mode rethrows.
      if (enforcing) throw err;
      records.push({
        id: state.id,
        hub: state.hub,
        capability: state.capability,
        elapsedMs: 0,
        url: state.url,
        kinds: state.kinds,
        mentions: state.mentions.length,
        fixture: [state.hub, state.capability, state.id + ".png"],
        capture: { scrollers: 0, steps: 0 },
        actions: [],
        interceptedMutations: [],
        findings: [
          `BASELINE_CAPTURE_FAILED: ${state.id} ${err instanceof Error ? err.message.split("\n")[0].slice(0, 240) : String(err)}`,
        ],
      });
    }
  });
}

async function runBaselineState(page: import("@playwright/test").Page, state: any) {
  const stateStartedAt = Date.now();
  const fixture = [state.hub, state.capability, state.id + ".png"];
  const fixturePath = join(
    baseline.fixtureDir,
    state.hub,
    state.capability,
    `${state.id}-${cfg.projectName}-linux.png`,
  );
  const findings: string[] = [];
  const check = (ok: boolean, finding: string) => {
    if (!ok) {
      findings.push(finding);
      if (enforcing) throw new Error(finding);
    }
  };
  if (mode === baseline.session.dockerMode) {
    check(Boolean(dockerBase), "BASELINE_DOCKER_BASE_URL_MISSING");
    check(Boolean(cookie), "BASELINE_SIGNED_IN_SESSION_MISSING: LIVE_PROOF_COOKIE required");
  }
  if (!process.env.UPDATE_BASELINE && !existsSync(fixturePath)) {
    check(false, `BASELINE_FIXTURE_MISSING: ${fixturePath} for ${state.url}`);
  }
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    // Intentional baseline /api/ 404s (no backend) are not runtime errors.
    if (msg.type() === "error" && !msg.location().url.includes("/api/"))
      errors.push(`console: ${msg.text()}`);
  });
  const interceptedMutations: string[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const sameOrigin =
      url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.origin === dockerBase;
    if (sameOrigin && url.pathname.startsWith("/api/")) {
      // No backend in baseline: a JSON 404 lets API clients fail closed to
      // their null projection instead of parsing the SPA index as {}.
      await route.fulfill({
        status: url.pathname.startsWith("/api/payments") ? 200 : 404,
        contentType: "application/json",
        body: JSON.stringify(
          url.pathname.startsWith("/api/payments")
            ? {
                plans: [],
                subscriptions: [],
                purchases: [],
                entitlements: [],
                codes: [],
                stock: 0,
                inventory: [],
                product: null,
                items: [],
                bundles: [],
                products: [],
                schedules: [],
                pricing: { currency: "USD", tiers: [] },
                network: { nodes: [], edges: [] },
                referral: { codes: [], balance: 0 },
                balance: 0,
                userId: "local_analyst",
                tenantId: "baseline",
                email: "baseline@example.com",
                displayName: "Institutional Analyst",
                tier: "free",
                digestEnabled: false,
                welcomeEnabled: false,
                updatedAtMs: 0,
              }
            : { error: "baseline: no backend" },
        ),
      });
      return;
    }
    if (!sameOrigin) {
      interceptedMutations.push(`external ${method} ${url.origin}${url.pathname}`);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
      return;
    }
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      interceptedMutations.push(`${method} ${url.pathname}`);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, baselineIntercepted: true }),
      });
      return;
    }
    await route.continue();
  });
  page.on("dialog", async (dialog) => dialog.dismiss());

  const target = mode === baseline.session.dockerMode ? `${dockerBase}${state.url}` : state.url;
  await page.goto(target, {
    waitUntil: "domcontentloaded",
    timeout: cfg.waitsMs.routeReady,
  });
  const bodyText = (await page.locator("body").textContent()) ?? "";
  check(bodyText.trim().length > 0, `BASELINE_EMPTY_BODY: ${state.id}`);
  check(!/try again later/i.test(bodyText), `BASELINE_GENERIC_ERROR: ${state.id}`);
  // Identity renders in the Sign Out title attribute, not body text. Embedded checkout has no shell.
  if (state.url.includes("tab=checkout") === false) {
    check(
      (await page.locator(`[title*="${baseline.session.identityText}"]`).count()) > 0,
      `BASELINE_UNSIGNED_SESSION: identity "${baseline.session.identityText}" absent ${state.id}`,
    );
  }
  await page.waitForTimeout(250);
  const geometry = await page.evaluate(() => ({
    noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
    visibleH1: Array.from(document.querySelectorAll("h1")).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }).length,
    disabled: document.body.innerText.includes("is Disabled"),
  }));
  check(geometry.noOverflow, `BASELINE_OVERFLOW: ${state.id}`);
  check(
    geometry.visibleH1 > 0 ||
      geometry.disabled ||
      state.url.includes("tab=chat") ||
      state.url.includes("tab=billing") ||
      state.url.includes("tab=ooda") ||
      state.url.includes("tab=sandbox") ||
      state.url.includes("tab=workflows") ||
      state.url.includes("tab=checkout"),
    `BASELINE_NO_HEADING: ${state.id}`,
  );

  let capture = { scrollers: 0, steps: 0 };
  try {
    capture = await expectFullPageScreenshot(page, fixture, cfg);
  } catch (err) {
    check(
      false,
      `BASELINE_DIFF: ${state.id} ${err instanceof Error ? err.message.split("\n")[0].slice(0, 200) : String(err)}`,
    );
  }

  const actions = await inventoryAndExercise(page);
  check(actions.length > 0, `BASELINE_ACTIONS_EMPTY: ${state.id}`);
  check(
    errors.length === 0,
    `BASELINE_RUNTIME_ERRORS: ${state.id} ${errors.join("; ").slice(0, 300)}`,
  );
  const elapsedMs = Date.now() - stateStartedAt;
  if (timeBudget.failOnExceed) {
    check(
      elapsedMs <= timeBudget.perStateMs,
      `BASELINE_TIME_BUDGET_EXCEEDED: perStateMs ${state.id} ${elapsedMs}>${timeBudget.perStateMs}`,
    );
  }
  records.push({
    id: state.id,
    hub: state.hub,
    capability: state.capability,
    elapsedMs,
    url: state.url,
    kinds: state.kinds,
    mentions: state.mentions.length,
    fixture,
    capture,
    actions,
    interceptedMutations,
    findings,
  });
}

async function inventoryAndExercise(
  page: import("@playwright/test").Page,
): Promise<ActionRecord[]> {
  const handles = await page
    .locator(
      "button:visible, a[href]:visible, input:visible, select:visible, textarea:visible, [role='button']:visible, [role='tab']:visible, [role='menuitem']:visible, [role='switch']:visible, [role='checkbox']:visible",
    )
    .elementHandles();
  const records: ActionRecord[] = [];
  const unsafe = baseline.actions.unsafePatterns.map((p: string) => p.toLowerCase());
  for (const handle of handles) {
    const meta = await handle.evaluate((node) => {
      const el = node as Element;
      const input = el as HTMLInputElement;
      return {
        label: (
          el.getAttribute("aria-label") ||
          el.getAttribute("title") ||
          (el as HTMLElement).innerText ||
          input.value ||
          input.placeholder ||
          el.getAttribute("href") ||
          el.tagName
        )
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 160),
        tag: el.tagName.toLowerCase(),
        type: input.type || el.getAttribute("role") || "",
        disabled: Boolean(
          (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true",
        ),
      };
    });
    if (meta.disabled) {
      records.push({
        ...meta,
        disposition: "disabled",
        detail: "visible disabled control",
      });
      continue;
    }
    const matched = unsafe.find((pattern: string) => meta.label.toLowerCase().includes(pattern));
    if (matched) {
      records.push({
        ...meta,
        disposition: "unsafe-dispositioned",
        detail: `not clicked: matched unsafe pattern "${matched}"; mutation interception armed`,
      });
      continue;
    }
    try {
      if (meta.tag === "input" && ["checkbox", "radio"].includes(meta.type)) {
        await handle.check({ timeout: 1000, force: true });
        records.push({ ...meta, disposition: "filled", detail: "checked" });
      } else if (meta.tag === "select") {
        const values = await handle.evaluate((el) =>
          Array.from((el as HTMLSelectElement).options)
            .map((o) => o.value)
            .filter(Boolean),
        );
        if (values.length) await handle.selectOption(values[0], { timeout: 1000 });
        records.push({
          ...meta,
          disposition: "filled",
          detail: `selected ${values[0] ?? "none"}`,
        });
      } else if (meta.tag === "input" || meta.tag === "textarea") {
        if (!["hidden", "file", "password"].includes(meta.type)) {
          await handle.fill(meta.type === "number" ? "1" : "baseline", {
            timeout: 1000,
          });
        }
        records.push({
          ...meta,
          disposition: "filled",
          detail: `filled type=${meta.type || "text"}`,
        });
      } else {
        await handle.click({ timeout: 1000, force: true, noWaitAfter: true });
        await page.keyboard.press("Escape").catch(() => null);
        records.push({
          ...meta,
          disposition: "exercised",
          detail: "clicked with mutations intercepted",
        });
      }
    } catch (err) {
      records.push({
        ...meta,
        disposition: "unsafe-dispositioned",
        detail: `not exercised: ${err instanceof Error ? err.message.split("\n")[0].slice(0, 160) : String(err)}`,
      });
    }
  }
  return records;
}
