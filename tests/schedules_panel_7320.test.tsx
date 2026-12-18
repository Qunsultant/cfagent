/** @vitest-environment jsdom */
/**
 * Issue #7320 slice 2 — the Schedules reorg + vocabulary, pinned by
 * rendering the panel (the bulk toolbar's labels are pinned in
 * tests/bulk_schedules_5878.test.tsx; this file pins the reorg).
 *
 * Pinned:
 *  - 7320-S2-P01 creation lives on its own view: the list has one
 *    `+ New Schedule` button that navigates to `?view=create`, and
 *    `view=create` is a registered SchedulesHome view rendering
 *    `ScheduleCreatePanel`.
 *  - 7320-S2-P02 the audit trail lives on the Run ledger view only:
 *    `SchedulesHome`'s runs TabPanel renders
 *    `ScheduleAuditTrailPanel`; the manager and the list panel never
 *    render `AuditTrailSection`.
 *  - 7320-S2-P03 exactly one bulk trio, scoped to the active kind:
 *    with the filter on All there are exactly three bulk buttons
 *    (`Pause/Resume/Trigger all schedules [now]`); no second trio.
 *  - 7320-S2-P04 one verb: no `Run` verb anywhere on the list
 *    (buttons, titles, or text) — the verb is `Trigger` everywhere.
 *  - 7320-S2-P05 no numbers in labels: no button carries a count
 *    (`(N)`), and an empty kind hides (no `System` tab when the
 *    list has no system schedules).
 *  - 7320-S2-P06 SW-21: a failed load renders the error + Retry,
 *    never an empty state; Retry re-fetches and the list appears.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { SchedulesPanel } from "../src/client/SchedulesPanel";
import { ToastProvider } from "../src/client/components/ui/Toast";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const optionsItem = {
  id: "opt-1",
  type: "interval",
  callback: "autonomousOptionsAnalysis",
  intervalSeconds: 3600,
  payload: { symbols: ["AAPL"], userLogin: "trader1", environment: "TEST" },
};

const screenItem = {
  id: "screen-1",
  type: "cron",
  callback: "autonomousMarketScreen",
  cron: "0 14 * * 1-5",
  payload: { universe: "SP500", userLogin: "trader1", environment: "TEST" },
};

let container: HTMLDivElement;
let root: Root | null = null;

function installFetch(schedules: any[] | Error) {
  vi.stubGlobal(
    "fetch",
    async (input: any, init: any = {}) => {
      const url = String(input);
      if (url.includes("api_tik_schedule_list") && String(init.method || "GET").toUpperCase() === "GET") {
        if (schedules instanceof Error) {
          return { ok: false, status: 500, json: async () => ({ error: "boom" }) };
        }
        return { ok: true, status: 200, json: async () => ({ count: schedules.length, schedules }) };
      }
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    },
  );
}

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

async function waitFor(fn: () => boolean, what: string, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await flush(50);
  }
  throw new Error(`timeout waiting for ${what}; body: ${document.body.textContent?.slice(0, 700)}`);
}

async function waitForText(text: string) {
  await waitFor(() => (document.body.textContent ?? "").includes(text), `"${text}"`);
}

async function click(el: Element | null) {
  if (!el) throw new Error("click target missing");
  await act(async () => {
    (el as HTMLElement).click();
  });
  await flush(40);
}

function buttons(): HTMLElement[] {
  // #7494: page actions are buttons OR links — the create action and the
  // trigger verb navigate, so they render as anchors with real hrefs.
  return [...document.querySelectorAll("button, a")] as HTMLElement[];
}

function buttonIn(scope: ParentNode, text: string): HTMLElement {
  const btn = buttons().find((b) => (b.textContent ?? "").includes(text));
  if (!btn) throw new Error(`button "${text}" not found`);
  return btn;
}

function buttonOrNull(scope: ParentNode, text: string): HTMLElement | null {
  return buttons().find((b) => (b.textContent ?? "").includes(text)) ?? null;
}

async function renderPanel(schedules: any[] | Error) {
  installFetch(schedules);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <ToastProvider>
        <SchedulesPanel activeEnv="TEST" />
      </ToastProvider>,
    );
  });
  await flush(60);
}

beforeEach(() => {
  document.body.innerHTML = "";
  window.history.pushState({}, "", "/?tab=schedules&view=list");
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  vi.unstubAllGlobals();
});

describe("Schedules reorg + vocabulary (#7320 slice 2)", () => {
  it("S2-P01 creation is its own view behind + New Schedule", async () => {
    await renderPanel([optionsItem, screenItem]);
    await waitForText("Options Market Screen");
    await click(buttonIn(document, "+ New Schedule"));
    expect(window.location.search).toContain("view=create");
    const homeView = readFileSync("src/client/schedulesHomeView.ts", "utf8");
    expect(homeView).toContain('"create"');
    expect(homeView).toContain('create: "New schedule"');
    const home = readFileSync("src/client/SchedulesHome.tsx", "utf8");
    expect(home).toContain("ScheduleCreatePanel");
    expect(home).toContain('tabId="create"');
  });

  it("S2-P02 the audit trail lives on the Run ledger view only", async () => {
    const home = readFileSync("src/client/SchedulesHome.tsx", "utf8");
    expect(home).toContain("ScheduleAuditTrailPanel");
    for (const file of [
      "src/client/ScheduledOptionsManager.tsx",
      "src/client/SchedulesPanel.tsx",
    ]) {
      expect(readFileSync(file, "utf8")).not.toContain("AuditTrailSection");
    }
    const audit = readFileSync("src/client/ScheduleAuditTrailPanel.tsx", "utf8");
    expect(audit).toContain("/api/audit?limit=40");
  });

  it("S2-P03 exactly one bulk trio, scoped to the active kind", async () => {
    await renderPanel([optionsItem, screenItem]);
    await waitForText("Options Market Screen");
    const bulk = buttons().filter((b) =>
      /^(Pause|Resume|Trigger) (all|Options|Screen|System) schedules/.test(
        (b.textContent ?? "").trim(),
      ),
    );
    expect(bulk.map((b) => (b.textContent ?? "").trim())).toEqual([
      "Pause all schedules",
      "Resume all schedules",
      "Trigger all schedules now",
    ]);
  });

  it("S2-P04 one verb: no Run verb anywhere on the list", async () => {
    await renderPanel([optionsItem, screenItem]);
    await waitForText("Options Market Screen");
    const texts = buttons().map((b) => (b.textContent ?? "") + "|" + (b.title ?? ""));
    expect(texts.join(" ")).not.toMatch(/\bRun\b/);
    expect(document.body.textContent).not.toContain("Run all");
    expect(document.body.textContent).not.toContain("Run Options");
  });

  it("S2-P05 no numbers in labels; an empty kind hides", async () => {
    await renderPanel([optionsItem, screenItem]);
    await waitForText("Options Market Screen");
    for (const b of buttons()) {
      expect(b.textContent ?? "").not.toMatch(/\(\d+\)/);
    }
    expect(buttonOrNull(document, "System")).toBeNull();
    expect(buttonOrNull(document, "Options")).toBeTruthy();
  });

  it("S2-P06 a failed load renders the error + Retry, never an empty state", async () => {
    await renderPanel(new Error("boom"));
    await waitForText("Schedules could not be loaded");
    expect(document.body.textContent).not.toContain("No schedules in this group.");
    expect(buttonOrNull(document, "Retry")).toBeTruthy();
    // Retry re-fetches: the mock now serves the list.
    installFetch([optionsItem, screenItem]);
    await click(buttonIn(document, "Retry"));
    await waitForText("Options Market Screen");
  });
});
