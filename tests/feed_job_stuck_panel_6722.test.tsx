/** @vitest-environment jsdom */
/**
 * Issue #6722 — the stuck feed-job rendering (piece 2, client side).
 *
 * A feed job whose dispatch is stuck renders "Stuck — running Xm
 * old" in both panels (FeedsPanel's State column and the Data
 * Providers panel's feed-job badge) while its state stays
 * "running", so Cancel keeps showing. A job without the flag is
 * unchanged.
 *
 * Harness follows tests/feed_status_ux_3530.test.tsx: the REAL
 * apiFetch driven against a stubbed global fetch; fixtures typed
 * against the client view of the real server shapes.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DataProvidersPanel } from "../src/client/DataProvidersPanel";
import { FeedsPanel } from "../src/client/FeedsPanel";
import { ToastProvider } from "../src/client/components/ui/Toast";
import {
  type DataProviderView,
  type FeedJobView,
} from "../src/client/dataProvidersApi";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const HEALTH = {
  status: "no-data" as const,
  totalCaptures: 0,
  capturedCount: 0,
  failedCount: 0,
  failureRate: 0,
  lastSuccessAt: null,
  lastFailureAt: null,
  consecutiveFailures: 0,
  totalRawBytes: 0,
  capturesLast24h: 0,
  failuresLast24h: 0,
  byCapability: {},
};

function provider(overrides: Partial<DataProviderView>): DataProviderView {
  return {
    id: "yahoo",
    adapterKind: "yahoo",
    lifecycleState: "enabled",
    enabled: true,
    precedence: 2,
    credentialRef: "env:YAHOO_API_KEY",
    config: {},
    createdAt: "2026-11-06T09:05:00.000Z",
    updatedAt: "2026-11-06T09:05:00.000Z",
    declaredCapabilities: ["quotes"],
    verification: null,
    serving: false,
    health: HEALTH,
    feed: null,
    feedJobs: [],
    ...overrides,
  };
}

function stuckTechnicalsJob(): FeedJobView {
  return {
    jobId: "yahoo-nasdaq100-technicals",
    sourceId: "yahoo",
    dataset: "technicals",
    label: "Yahoo technicals — Nasdaq-100",
    family: "index100",
    feed: null,
    pipeline: {
      state: "running",
      currentRunId: "run-1",
      lastRunStatus: null,
      lastRunAt: null,
      runStartedAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
      stuck: true,
    },
    nextScheduledRun: null,
  };
}

function idleQuotesJob(): FeedJobView {
  return {
    jobId: "yahoo-nasdaq100-quotes",
    sourceId: "yahoo",
    dataset: "quotes",
    label: "Yahoo quotes — Nasdaq-100",
    family: "index100",
    feed: null,
    pipeline: { state: "idle", currentRunId: null, lastRunStatus: "completed", lastRunAt: "2026-11-07T08:00:04.000Z" },
    nextScheduledRun: null,
  };
}

function installFetch(providers: DataProviderView[]) {
  const mock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.includes("/api/etrade/oauth/status")) {
      return Response.json({ authenticated: false, tokenScopes: null }, { status: 200 });
    }
    if (method === "GET" && url.endsWith("/api/data-providers")) {
      return Response.json({ providers, routes: [] }, { status: 200 });
    }
    throw new Error(`unstubbed fetch: ${method} ${url}`);
  });
  vi.stubGlobal("fetch", mock);
}

let container: HTMLDivElement;
let root: Root;

async function flush(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function renderPanel(panel: React.ReactElement) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(ToastProvider, null, panel));
  });
  await flush(60);
}

function buttonWithText(scope: ParentNode, text: string): HTMLButtonElement {
  const btn = [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!btn) {
    throw new Error(`No button "${text}". Buttons: ${[...scope.querySelectorAll("button")].map((b) => b.textContent?.trim()).join(", ")}`);
  }
  return btn as HTMLButtonElement;
}

async function click(scope: ParentNode, text: string) {
  const btn = buttonWithText(scope, text);
  await act(async () => {
    btn.click();
  });
  await flush(60);
}

function buttonsNamed(name: string): HTMLButtonElement[] {
  return Array.from(container.querySelectorAll("button")).filter(
    (b) => b.textContent?.trim() === name,
  ) as HTMLButtonElement[];
}

beforeEach(() => {
  document.body.innerHTML = "";
  // #3978: panel tabs are URL-synced, so a tab click in one test writes
  // ?providerTab= into the shared jsdom URL and would leak into the
  // next test's initial tab. Every test starts from a clean URL.
  window.history.replaceState(null, "", "/");
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root.unmount();
    });
  }
  container?.remove();
  vi.unstubAllGlobals();
});

describe("6722 stuck feed-job rendering", () => {
  it("DataProvidersPanel renders 'Stuck — running 45m old' and shows Cancel for the stuck job", async () => {
    installFetch([provider({ feedJobs: [stuckTechnicalsJob(), idleQuotesJob()] })]);
    await renderPanel(React.createElement(DataProvidersPanel));
    await click(container, "yahoo");
    expect(container.textContent).toContain("Stuck — running 45m old");
    // The stuck job's state stays "running", so Cancel gates on —
    // exactly one Cancel (the idle job has none).
    expect(buttonsNamed("Cancel")).toHaveLength(1);
    // The idle job is unchanged.
    expect(container.textContent).toContain("idle");
  });

  it("FeedsPanel renders 'Stuck — running 45m old' and shows Cancel for the stuck job", async () => {
    installFetch([provider({ feedJobs: [stuckTechnicalsJob(), idleQuotesJob()] })]);
    await renderPanel(React.createElement(FeedsPanel));
    expect(container.textContent).toContain("Stuck — running 45m old");
    expect(buttonsNamed("Cancel")).toHaveLength(1);
    expect(container.textContent).toContain("idle");
  });

  it("a running job without the flag renders plain 'running' with no Stuck text", async () => {
    const running = stuckTechnicalsJob();
    const pipeline = { ...running.pipeline! };
    delete pipeline.stuck;
    installFetch([provider({ feedJobs: [{ ...running, pipeline }, idleQuotesJob()] })]);
    await renderPanel(React.createElement(DataProvidersPanel));
    await click(container, "yahoo");
    expect(container.textContent).not.toContain("Stuck");
    expect(buttonsNamed("Cancel")).toHaveLength(1);
  });
});
