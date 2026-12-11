/** @vitest-environment jsdom */
/**
 * Issue #6604 (P0, #6593) — PatternsPanel pins: the panel reads the
 * stock catalog from the catalog API (not the code read model),
 * renders the #2884 read-model shape, and seeds through the
 * create-entry form (draft → review → activate).
 *
 * Harness follows tests/approvals_panel.test.tsx: react-dom/client
 * in jsdom, direct component renders, stubbed fetch.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PatternsPanel, catalogEntryToFileJson } from "../src/client/PatternsPanel";
import type { CatalogEntry } from "../src/data/catalogPorts";
import { getFileDefinition } from "../src/data/catalogDefinitions";
import { P0_SEED_ENTRIES } from "./fixtures/catalog-p0-seed-entries";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(node);
  });
  await flush();
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  if (root) root.unmount();
  if (container) container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function apiEntry(
  input: (typeof P0_SEED_ENTRIES)[number],
  status: "draft" | "active" = "draft",
): CatalogEntry {
  return {
    ...input,
    status,
    version: 1,
    createdAt: "2026-11-28T00:00:00.000Z",
    updatedAt: "2026-11-28T00:00:00.000Z",
  } as CatalogEntry;
}

type FetchCall = { url: string; method: string; body?: unknown };

function mockFetch(state: {
  entries: CatalogEntry[];
  failListWith?: { status: number; error: string };
  definitions?: Array<Record<string, unknown>>;
}) {
  const calls: FetchCall[] = [];
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
    calls.push({ url, method, body });
    if (url === "/api/catalog/definitions/load" && method === "POST") {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          created: 1,
          updated: 1,
          skipped: 1,
          activated: 73,
          entries: state.entries,
          catalogVersion: "catalog-test-1",
        }),
      } as unknown as Response;
    }
    if (url === "/api/catalog/definitions" && method === "GET") {
      return {
        ok: true,
        status: 200,
        json: async () => ({ definitions: state.definitions ?? [] }),
      } as unknown as Response;
    }
    if (url.startsWith("/api/catalog/entries") && method === "GET") {
      if (state.failListWith) {
        return {
          ok: false,
          status: state.failListWith.status,
          json: async () => ({ error: state.failListWith?.error }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ entries: state.entries }),
      } as unknown as Response;
    }
    if (url === "/api/catalog/entries" && method === "POST") {
      const created = {
        ...(body as Record<string, unknown>),
        version: 1,
        createdAt: "2026-11-28T00:00:00.000Z",
        updatedAt: "2026-11-28T00:00:00.000Z",
      } as CatalogEntry;
      state.entries.push(created);
      return {
        ok: true,
        status: 201,
        json: async () => ({ entry: created }),
      } as unknown as Response;
    }
    const updateMatch = /\/api\/catalog\/entries\/([^/]+)$/.exec(url);
    if (updateMatch && method === "PUT") {
      const id = decodeURIComponent(updateMatch[1]);
      const entry = state.entries.find((e) => e.id === id);
      if (!entry) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: "catalog_unknown_id" }),
        } as unknown as Response;
      }
      const patch = body as { definition: CatalogEntry["definition"]; gates: Record<string, number> };
      entry.definition = patch.definition;
      entry.gates = patch.gates;
      entry.version += 1;
      entry.status = "draft";
      return {
        ok: true,
        status: 200,
        json: async () => ({ entry }),
      } as unknown as Response;
    }
    const statusMatch = /\/api\/catalog\/entries\/([^/]+)\/status$/.exec(url);
    if (statusMatch && method === "POST") {
      const id = decodeURIComponent(statusMatch[1]);
      const entry = state.entries.find((e) => e.id === id);
      if (!entry) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: "catalog_unknown_id" }),
        } as unknown as Response;
      }
      entry.status = (body as { status: "active" }).status;
      return {
        ok: true,
        status: 200,
        json: async () => ({ entry }),
      } as unknown as Response;
    }
    return { ok: true, status: 200, json: async () => ({}) } as unknown as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function setTextareaValue(textarea: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function clickButton(button: HTMLButtonElement) {
  act(() => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function buttonsByText(text: string): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll("button")).filter(
    (b) => b.textContent?.trim() === text,
  );
}

describe("PatternsPanel (catalog API + seeding surface)", () => {
  it("lists catalog entries from the API in the #2884 read-model shape", async () => {
    const state = { entries: P0_SEED_ENTRIES.map((e) => apiEntry(e)) };
    mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    expect(container.textContent).toContain("Stock Trend / Breakout");
    expect(container.textContent).toContain("Mean Reversion (dip)");
    expect(container.textContent).toContain("Price above rising 50-day SMA");
    // Guardrail shown, unmapped guardrail named — never converted.
    expect(container.textContent).toContain("volumeRatioMin = 1.2");
    expect(container.textContent).toContain("not mappable to a screen filter");
    // #7542: paired strategies reference canonical ids only — the
    // bull_call_spread pending-P2 entry merged into call_debit_spread,
    // so no pending-P2 badge renders.
    expect(container.textContent).not.toContain("paired strategy pending P2");
  });

  it("Apply hands the catalog-derived filter to the hub", async () => {
    // The real API lists id-asc, so trend_breakout is last.
    const state = {
      entries: P0_SEED_ENTRIES.map((e) => apiEntry(e)).sort((a, b) =>
        a.id.localeCompare(b.id),
      ),
    };
    mockFetch(state);
    const onApply = vi.fn();
    await render(<PatternsPanel onApplyPattern={onApply} />);
    await flush();
    const applyButtons = buttonsByText("Apply to New Screen");
    expect(applyButtons).toHaveLength(5);
    clickButton(applyButtons[4]);
    await flush();
    expect(onApply).toHaveBeenCalledTimes(1);
    const [filter, patternId, pattern] = onApply.mock.calls[0] as [
      Record<string, unknown>,
      string,
      { id: string; version: string },
    ];
    expect(patternId).toBe("trend_breakout");
    expect(filter).toEqual({ momentum: "bullish_breakout" });
    expect(pattern.version).toBe("1");
  });

  it("an empty catalog shows the empty notice and the create form — no silent code fallback", async () => {
    const state = { entries: [] as CatalogEntry[] };
    mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    expect(container.textContent).toContain("No catalog entries yet");
    expect(container.textContent).toContain("Create catalog entry");
    expect(container.textContent).not.toContain("Stock Trend / Breakout");
  });

  it("a failed list shows the named error and no entries", async () => {
    const state = {
      entries: [] as CatalogEntry[],
      failListWith: { status: 503, error: "catalog_unavailable" },
    };
    mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    expect(container.textContent).toContain("catalog_unavailable");
    expect(container.textContent).not.toContain("Stock Trend / Breakout");
  });

  it("the form creates a draft through POST, then the draft is reviewed and activated", async () => {
    const state = { entries: [] as CatalogEntry[] };
    const { calls } = mockFetch(state);
    await render(<PatternsPanel />);
    await flush();

    const meanReversion = P0_SEED_ENTRIES.find((e) => e.id === "mean_reversion")!;
    setInputValue(
      container.querySelector('input[aria-label="Canonical id"]') as HTMLInputElement,
      "mean_reversion",
    );
    setInputValue(
      container.querySelector('input[aria-label="Name"]') as HTMLInputElement,
      "Mean Reversion (dip)",
    );
    setTextareaValue(
      container.querySelector('textarea[aria-label="Definition (JSON)"]') as HTMLTextAreaElement,
      JSON.stringify(meanReversion.definition, null, 2),
    );
    setTextareaValue(
      container.querySelector('textarea[aria-label="Gates (JSON)"]') as HTMLTextAreaElement,
      JSON.stringify(meanReversion.gates),
    );
    clickButton(buttonsByText("Create as draft")[0]);
    await flush();

    const post = calls.find((c) => c.url === "/api/catalog/entries" && c.method === "POST");
    expect(post).toBeDefined();
    expect(post?.body).toMatchObject({
      id: "mean_reversion",
      kind: "stock",
      status: "draft",
      owner: "cio",
    });
    expect(container.textContent).toContain("created as a draft");
    expect(container.textContent).toContain("Mean Reversion (dip)");
    expect(buttonsByText("Activate")).toHaveLength(1);

    clickButton(buttonsByText("Activate")[0]);
    await flush();
    const statusCall = calls.find(
      (c) => c.url === "/api/catalog/entries/mean_reversion/status" && c.method === "POST",
    );
    expect(statusCall?.body).toEqual({ status: "active" });
    expect(container.textContent).toContain("activated");
    expect(container.textContent).toContain("active · v1");
  });

  it("an invalid definition is rejected client-side with no POST", async () => {
    const state = { entries: [] as CatalogEntry[] };
    const { calls } = mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    setInputValue(
      container.querySelector('input[aria-label="Canonical id"]') as HTMLInputElement,
      "mean_reversion",
    );
    setInputValue(
      container.querySelector('input[aria-label="Name"]') as HTMLInputElement,
      "Mean Reversion (dip)",
    );
    setTextareaValue(
      container.querySelector('textarea[aria-label="Definition (JSON)"]') as HTMLTextAreaElement,
      "not json",
    );
    clickButton(buttonsByText("Create as draft")[0]);
    await flush();
    expect(container.textContent).toContain("not valid JSON");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("Load file definitions creates missing, updates differing, skips identical", async () => {
    const trend = P0_SEED_ENTRIES.find((e) => e.id === "trend_breakout")!;
    const mean = P0_SEED_ENTRIES.find((e) => e.id === "mean_reversion")!;
    const base = P0_SEED_ENTRIES.find((e) => e.id === "baseBreakout")!;
    const state = {
      entries: [apiEntry(trend), apiEntry(base)],
      definitions: [
        { ...trend, inDb: true, definitionMatches: true, currentVersion: 1, currentStatus: "draft" },
        { ...mean, inDb: false, definitionMatches: null, currentVersion: null, currentStatus: null },
        { ...base, inDb: true, definitionMatches: false, currentVersion: 1, currentStatus: "draft" },
      ],
    };
    const { calls } = mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    clickButton(buttonsByText("Load file definitions")[0]);
    await flush();
    const loads = calls.filter(
      (c) => c.url === "/api/catalog/definitions/load" && c.method === "POST",
    );
    expect(loads).toHaveLength(1);
    expect(loads[0].body).toEqual({ activateKinds: ["options"] });
    expect(container.textContent).toContain("1 created");
    expect(container.textContent).toContain("1 new versions");
    expect(container.textContent).toContain("1 already in sync");
    expect(container.textContent).toContain("73 options entries active");
  });

  it("file-backed and UI-test entries are badged; indicators are listed with Activate", async () => {
    const trend = P0_SEED_ENTRIES.find((e) => e.id === "trend_breakout")!;
    const rsiFile = getFileDefinition("rsi")!;
    const rsiEntry: CatalogEntry = {
      ...rsiFile,
      status: "draft",
      version: 1,
      fileBacked: true,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const uiTest: CatalogEntry = {
      ...apiEntry(trend),
      id: "ui_test_pattern",
      name: "UI Test Pattern",
      fileBacked: false,
    };
    const state = {
      entries: [{ ...apiEntry(trend), fileBacked: true }, uiTest, rsiEntry],
    };
    mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    expect(container.textContent).toContain("UI test");
    const fileBadges = Array.from(container.querySelectorAll("*")).filter(
      (el) => el.textContent === "file",
    );
    expect(fileBadges.length).toBeGreaterThanOrEqual(1);
    expect(container.textContent).toContain("UI Test Pattern");
    expect(container.textContent).toContain("Relative Strength Index (RSI)");
    expect(container.textContent).toContain("Indicators & signals");
    // Indicator cards carry Activate + Export only — no Apply.
    expect(buttonsByText("Apply to New Screen")).toHaveLength(2);
    expect(buttonsByText("Activate")).toHaveLength(3);
  });

  it("draft indicator and signal entries activate through the status endpoint", async () => {
    const rsiFile = getFileDefinition("rsi")!;
    const signalFile = getFileDefinition("screener_overbought")!;
    const rsiEntry: CatalogEntry = {
      ...rsiFile,
      status: "draft",
      version: 1,
      fileBacked: true,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const signalEntry: CatalogEntry = {
      ...signalFile,
      status: "draft",
      version: 1,
      fileBacked: true,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const state = { entries: [rsiEntry, signalEntry] };
    const { calls } = mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    expect(container.textContent).toContain("Relative Strength Index (RSI)");
    expect(container.textContent).toContain("Screener: Overbought");
    expect(buttonsByText("Apply to New Screen")).toHaveLength(0);
    expect(buttonsByText("Activate")).toHaveLength(2);

    // The first Activate button is the indicator's (list order).
    clickButton(buttonsByText("Activate")[0]);
    await flush();
    const statusCall = calls.find(
      (c) => c.url === "/api/catalog/entries/rsi/status" && c.method === "POST",
    );
    expect(statusCall?.body).toEqual({ status: "active" });
    expect(container.textContent).toContain("activated");
    expect(container.textContent).toContain("active · v1");
    // The signal is still a draft, so one Activate button remains.
    expect(buttonsByText("Activate")).toHaveLength(1);
  });

  it("an active indicator shows no Activate button", async () => {
    const rsiFile = getFileDefinition("rsi")!;
    const signalFile = getFileDefinition("screener_overbought")!;
    const rsiEntry: CatalogEntry = {
      ...rsiFile,
      status: "active",
      version: 1,
      fileBacked: true,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const signalEntry: CatalogEntry = {
      ...signalFile,
      status: "draft",
      version: 1,
      fileBacked: true,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const state = { entries: [rsiEntry, signalEntry] };
    mockFetch(state);
    await render(<PatternsPanel />);
    await flush();
    expect(container.textContent).toContain("Relative Strength Index (RSI)");
    expect(container.textContent).toContain("active · v1");
    expect(buttonsByText("Activate")).toHaveLength(1);
  });

  it("catalogEntryToFileJson produces the file shape for a UI entry", async () => {
    const trend = P0_SEED_ENTRIES.find((e) => e.id === "trend_breakout")!;
    const uiEntry: CatalogEntry = {
      ...apiEntry(trend),
      id: "ui_test_pattern",
      name: "UI Test Pattern",
      status: "draft",
    };
    // The form-created entry has no details.entryKind — the export
    // stamps it as a pattern file.
    const file = catalogEntryToFileJson(uiEntry);
    expect(file).toMatchObject({
      id: "ui_test_pattern",
      kind: "stock",
      name: "UI Test Pattern",
      status: "draft",
      owner: "cio",
    });
    expect((file.definition.details as Record<string, unknown>).entryKind).toBe("pattern");
    expect(file.gates).toEqual(uiEntry.gates);
    // A file-backed entry round-trips its layer.
    const fileEntry = catalogEntryToFileJson({ ...apiEntry(trend), fileBacked: true });
    expect((fileEntry.definition.details as Record<string, unknown>).entryKind).toBe("pattern");
    expect(fileEntry.definition.parameters).toEqual(trend.definition.parameters);
  });
});
