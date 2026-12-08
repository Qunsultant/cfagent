/** @vitest-environment jsdom */
/**
 * Issue #5878 — bulk pause / resume / run-now on the Schedules home.
 *
 * Pins the toolbar: Pause all schedules / Resume all schedules /
 * Trigger all schedules now over the whole list (issue #7320 slice 2:
 * one verb `Trigger`, noun labels with the scope noun, never a count),
 * plus the same three verbs over the kind the filter currently
 * shows; every bulk action confirms (naming the scope and its count)
 * before it runs, posts one `{ scope }` call, and shows the per-row
 * summary — counts plus each refused row with its reason — without
 * stopping on a refusal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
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
let recorded: Array<{ url: string; method: string; body: any }> = [];

function bulkSummary(verb: string, scope: string) {
  const past = verb === "pause" ? "Paused" : verb === "resume" ? "Resumed" : "Triggered";
  return {
    success: true,
    verb,
    scope,
    total: 2,
    applied: 1,
    already: 0,
    refused: 1,
    results: [
      { id: "opt-1", kind: "options", outcome: verb === "pause" ? "paused" : verb === "resume" ? "resumed" : "triggered" },
      {
        id: "token-renewal",
        kind: "system",
        outcome: "refused",
        reason: `Schedule 'token-renewal' is a derived record with no alarm to ${verb}.`,
      },
    ],
    // Issue #7320 — the mock mirrors the real server contract: the
    // summary carries the service-composed outcome (`code` +
    // `message`), which the panel renders verbatim as the Notice
    // title. The sentence is composed exactly as the service
    // composes it (see tests/bulk_schedules_5878.test.ts).
    code: `bulk.${verb}.partial`,
    message: `${past} 1 of 2 schedules · 1 refused.`,
  };
}

function installFetch(schedules: any[]) {
  recorded = [];
  vi.stubGlobal("fetch", async (input: any, init: any = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    recorded.push({ url, method, body });
    if (url === "/api/schedules" && method === "GET") {
      return { ok: true, status: 200, json: async () => ({ count: schedules.length, schedules }) };
    }
    const bulk = url.match(/^\/api\/schedules\/(pause|resume|trigger)$/);
    if (bulk && method === "POST") {
      return { ok: true, status: 200, json: async () => bulkSummary(bulk[1], body?.scope) };
    }
    return { ok: true, status: 200, json: async () => ({ success: true }) };
  });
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

function buttonIn(scope: ParentNode, text: string): HTMLButtonElement {
  const btn = [...scope.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));
  if (!btn) throw new Error(`button "${text}" not found`);
  return btn as HTMLButtonElement;
}

function buttonOrNull(scope: ParentNode, text: string): HTMLButtonElement | null {
  return (
    ([...scope.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text)) as HTMLButtonElement | undefined) ?? null
  );
}

async function renderPanel(schedules: any[]) {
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
  await waitForText("Options Market Screen");
}

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  vi.unstubAllGlobals();
});

describe("bulk schedule toolbar (#5878)", () => {
  it("renders Pause all schedules / Resume all schedules / Trigger all schedules now over the whole list", async () => {
    await renderPanel([optionsItem, screenItem]);
    for (const label of ["Pause all schedules", "Resume all schedules", "Trigger all schedules now"]) {
      expect(buttonOrNull(document, label)).toBeTruthy();
    }
    // No kind-scoped buttons while the filter is All.
    expect(buttonOrNull(document, "Pause Options")).toBeNull();
  });

  it("confirms before pausing all, posts one scoped call, and shows the per-row summary", async () => {
    await renderPanel([optionsItem, screenItem]);
    await click(buttonIn(document, "Pause all schedules"));
    const dialog = document.querySelector(".sched-confirm-modal") as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain("Pause all schedules?");
    expect(dialog.textContent).toContain("Pause all schedules (2 schedules in scope)");
    // Nothing posted yet — the confirm gates the call.
    expect(recorded.filter((r) => r.url === "/api/schedules/pause")).toHaveLength(0);
    await click(buttonIn(dialog, "Pause all schedules"));
    // Issue #7320 — the Notice title is the service's sentence,
    // rendered verbatim (not the old client-composed "Paused 1 schedule").
    await waitForText("Paused 1 of 2 schedules · 1 refused.");
    const pauseCalls = recorded.filter((r) => r.url === "/api/schedules/pause" && r.method === "POST");
    expect(pauseCalls).toHaveLength(1);
    expect(pauseCalls[0].body).toEqual({ scope: "all" });
    // The summary names the refused row and its reason.
    expect(document.body.textContent).toContain("1 refused");
    expect(document.body.textContent).toContain("token-renewal");
    expect(document.body.textContent).toContain("derived record");
  });

  it("offers the same three verbs over the filtered kind, scoped to it", async () => {
    await renderPanel([optionsItem, screenItem]);
    await click(buttonIn(document, "Options"));
    await flush(40);
    expect(buttonOrNull(document, "Pause Options schedules")).toBeTruthy();
    expect(buttonOrNull(document, "Resume Options schedules")).toBeTruthy();
    expect(buttonOrNull(document, "Trigger Options schedules now")).toBeTruthy();
    await click(buttonIn(document, "Pause Options schedules"));
    const dialog = document.querySelector(".sched-confirm-modal") as HTMLElement;
    expect(dialog.textContent).toContain("Pause Options schedules?");
    expect(dialog.textContent).toContain("Pause Options schedules (1 schedule in scope)");
    await click(buttonIn(dialog, "Pause Options schedules"));
    // Issue #7320 — the Notice title is the service's sentence,
    // rendered verbatim.
    await waitForText("Paused 1 of 2 schedules · 1 refused.");
    const pauseCalls = recorded.filter((r) => r.url === "/api/schedules/pause" && r.method === "POST");
    expect(pauseCalls).toHaveLength(1);
    expect(pauseCalls[0].body).toEqual({ scope: "options" });
  });

  it("runs all now over the whole list through the trigger route", async () => {
    await renderPanel([optionsItem, screenItem]);
    await click(buttonIn(document, "Trigger all schedules now"));
    const dialog = document.querySelector(".sched-confirm-modal") as HTMLElement;
    expect(dialog.textContent).toContain("Trigger all schedules now?");
    await click(buttonIn(dialog, "Trigger all schedules now"));
    // Issue #7320 — the Notice title is the service's sentence,
    // rendered verbatim (not the old client-composed "Triggered 1 schedule").
    await waitForText("Triggered 1 of 2 schedules · 1 refused.");
    const triggerCalls = recorded.filter((r) => r.url === "/api/schedules/trigger" && r.method === "POST");
    expect(triggerCalls).toHaveLength(1);
    expect(triggerCalls[0].body).toEqual({ scope: "all" });
  });
});
