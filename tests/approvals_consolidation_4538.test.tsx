/** @vitest-environment jsdom */
/**
 * Issue #4538: the Pending approvals queue moves into the Approvals
 * page (?tab=approvals) — the ONE canonical home. The Fast Order
 * Ticket's queueRail slot and the Queues page's Trade approvals
 * section carry a link to the Approvals page instead of the queue;
 * the hub's dead import of the queue is removed. The queue content
 * and the approval door are unchanged — the Approvals page renders
 * the same component with the same props.
 *
 * Issue #4626 (S1 of #4625) REVERSES the home: the standalone Approvals
 * page retired onto the order approvals sub-tab
 * (`?tab=order&orderTab=approvals`), which is now the ONE canonical
 * home. The queueRail and Queues-page links re-point to the sub-tab;
 * the ApprovalsPanel component itself is kept, unmounted, per the
 * no-deletion rule — its parity pins below still guard the component.
 *
 * Harness follows tests/order_ticket_page_3088.test.tsx (hub render
 * with ToastProvider, stubbed fetch) and tests/approvals_panel.test.tsx
 * (direct panel renders with a stubbed pending draft).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TradeHub } from "../src/client/TradeHub";
import { ToastProvider } from "../src/client/components/ui/Toast";
import { ApprovalsPanel } from "../archive/src/client/ApprovalsPanel.deprecated";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const fetchCalls: Array<{ url: string; method: string }> = [];

const DRAFT = {
  id: "tr-1",
  status: "previewed",
  symbol: "NVDA",
  action: "BUY",
  quantity: 10,
  orderType: "LIMIT",
  price: 180.5,
  totalValue: 1805,
  proposerDid: "did:agent:openaimp:trading",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  previewNotes: "",
};

function okJson(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as any;
}

function mockFetch() {
  const fetchMock = vi.fn(async (input: any, init?: any) => {
    const url = String(input);
    fetchCalls.push({ url, method: init?.method ?? "GET" });
    if (url.startsWith("/api/v2/sec/etrade/oauth/status")) {
      return okJson({ authenticated: true, environment: "TEST", renewable: true });
    }
    if (url.startsWith("/api/etrade/status")) {
      return okJson({
        oauthAuthenticated: true,
        activeEnvironment: "TEST",
        environment: "TEST",
        configured: true,
        hasApiKey: true,
      });
    }
    if (url.startsWith("/api/etrade/positions")) return okJson({ account: null, positions: [] });
    if (url.startsWith("/api/broker/orders")) return okJson({ trades: [DRAFT] });
    if (url === "/api/trading/reports/pending") return okJson({ pending: [] });
    if (url === "/api/jobs?limit=30") return okJson({ jobs: [] });
    if (url === "/api/ops/dlq/records") return okJson({ records: [] });
    return okJson({});
  });
  vi.stubGlobal("fetch", fetchMock);
}

async function flush(ms = 40) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function renderNode(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(node);
  });
  await flush();
}

async function renderOrderPage(tab: "stock" | "options" | "risk") {
  window.history.pushState(null, "", `?tab=order&orderTab=${tab}`);
  await renderNode(
    <ToastProvider>
      <TradeHub activeSubTab="order" />
    </ToastProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  fetchCalls.length = 0;
  mockFetch();
});

afterEach(() => {
  if (root) root.unmount();
  if (container) container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.pushState(null, "", "/");
});

/** The rail link: the anchor inside the "Pending approvals" section — not the left-nav Approvals entry. */
function railLink(): HTMLAnchorElement | null {
  const links = Array.from(container.querySelectorAll('a[href="?tab=order&orderTab=approvals"]'));
  return (
    (links.find((a) => {
      const section = a.closest("section");
      return section?.querySelector("h2")?.textContent?.trim() === "Pending approvals";
    }) as HTMLAnchorElement | undefined) ?? null
  );
}

function queueDomMarkersAbsent(expectedHeadings: number) {
  // The queue's description / empty state / refresh button are
  // distinctive; the link section keeps exactly one "Pending
  // approvals" heading (its own title) on the order page, none on
  // the Queues page. NOTE: /api/broker/orders is NOT a queue
  // signal on the hub-rendered order page — the hub itself fetches
  // it for its order history (TradeHub fetchOrders) — so
  // absence is pinned on DOM markers here, and on the fetch only
  // where the queue was the sole consumer (Queues page).
  const text = container.textContent ?? "";
  expect(text).not.toContain("No pending approvals");
  expect(text).not.toContain("Proposed orders awaiting human authorization");
  expect(text).not.toContain("↻ Refresh");
  const headings = Array.from(container.querySelectorAll("h2, h3, h4")).filter(
    (h) => (h.textContent ?? "").trim() === "Pending approvals",
  );
  expect(headings).toHaveLength(expectedHeadings);
}

describe("Approvals consolidation (issue #4538)", () => {
  it("stock tab: no queue, link to the approvals sub-tab in its place", async () => {
    await renderOrderPage("stock");
    expect(container.textContent).toContain("Equity / ETF Order Ticket");
    queueDomMarkersAbsent(1);
    expect(railLink()).not.toBeNull();
  });

  it("options tab: no queue, link to the approvals sub-tab in its place", async () => {
    await renderOrderPage("options");
    expect(container.textContent).toContain("Options Order Ticket");
    queueDomMarkersAbsent(1);
    expect(railLink()).not.toBeNull();
  });

  it("risk tab: no queue, no rail — the rail lives on the asset tabs only (issue 4628)", async () => {
    await renderOrderPage("risk");
    expect(new URLSearchParams(window.location.search).get("orderTab")).toBe("risk");
    queueDomMarkersAbsent(0);
    expect(railLink()).toBeNull();
  });

  it("Approvals page parity: refresh, approve/reject, and expiry all present on a pending draft", async () => {
    await renderNode(<ApprovalsPanel />);
    const text = container.textContent ?? "";
    expect(text).toContain("BUY 10 × NVDA");
    const buttons = Array.from(container.querySelectorAll("button")).map((b) =>
      b.textContent?.trim(),
    );
    expect(buttons).toContain("↻ Refresh");
    expect(buttons).toContain("Approve");
    expect(buttons).toContain("Reject");
    expect(text).toMatch(/expires in \d+m/);
  });

  it("Approvals page parity: empty state when nothing is pending", async () => {
    // Re-stub with no trades: the queue's empty state is part of the parity surface.
    vi.unstubAllGlobals();
    const fetchMock = vi.fn(async (input: any) => {
      const url = String(input);
      if (url === "/api/broker/orders") return okJson({ trades: [] });
      if (url === "/api/trading/reports/pending") return okJson({ pending: [] });
      return okJson({});
    });
    vi.stubGlobal("fetch", fetchMock);
    await renderNode(<ApprovalsPanel />);
    expect(container.textContent).toContain("No pending approvals");
  });

  it("source pin: one queue component, one home — the order approvals sub-tab (#4626)", () => {
    const ticket = readFileSync("src/client/OrderTicketPanel.tsx", "utf8");
    // Issue #4538 made the Approvals page the one home. Issue #4573 adds the
    // queue as an order sub-tab (additive: the page, the #4538 links and the
    // Queues-page link all stay). Issue #4626 reverses the home: the
    // standalone page retires onto the sub-tab, so the pin becomes "one
    // COMPONENT, one home" — the sub-tab — and every link to the retired
    // address re-points to it (the sub-tab's own self-link is gone).
    expect(ticket).toContain('import { TradingApprovalsQueue } from "./TradingApprovalsQueue";');
    expect(ticket).toContain("<TradingApprovalsQueue />");
    expect(ticket).not.toContain("function TradingApprovalsQueue");
    expect(ticket).toContain("queueRail=");
    // #7320 S1: the address comes from the registry now — the link is
    // built by routeHref, not a hand-written `?tab=` literal; the
    // rendered value is unchanged (`?tab=order&orderTab=approvals`).
    expect(ticket).toContain('routeHref("order", { orderTab: "approvals" })');
    expect(ticket).not.toContain('href="?tab=approvals"');
    expect(ticket).not.toContain("Open the full Approvals page");
    // Issue #4574: the Queues page is retired (its DLQ lives on the
    // Schedules dead-letter-queue view); the page file stays, deprecated
    // in place, and carries no queue — the one-home pin for the queue
    // itself lives in tests/schedules_navigation_4574.test.tsx.
    const queues = readFileSync("src/client/QueuesPage.tsx", "utf8");
    expect(queues).toContain("@deprecated");
    expect(queues).not.toContain("TradingApprovalsQueue");
    // #7320 S1: the address comes from the registry now — the link is
    // built by routeHref, not a hand-written `?tab=` literal; the
    // rendered value is unchanged (`?tab=order&orderTab=approvals`).
    expect(queues).toContain('routeHref("order", { orderTab: "approvals" })');
    expect(queues).not.toContain('href="?tab=approvals"');
    const hub = readFileSync("src/client/TradeHub.tsx", "utf8");
    expect(hub).not.toContain("TradingApprovalsQueue");
    const panel = readFileSync("archive/src/client/ApprovalsPanel.deprecated.tsx", "utf8");
    expect(panel).toContain("<TradingApprovalsQueue />");
  });
});
