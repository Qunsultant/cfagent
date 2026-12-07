/** @vitest-environment jsdom */
/**
 * Issue #6248 (sub-issue of #5094) — broker binding is done in ONE place
 * only: Settings. Every binding affordance outside Settings is removed:
 *
 * - The order ticket carries no Change button and no inline account
 *   selector (the badge display stays — it only shows the active
 *   binding, it cannot change it).
 * - The Assets Hub registry + binding tabs are gone (both mounted the
 *   same AccountBindingSelector; the "registry" view still carried the
 *   Bind Account form, so it was a binding surface too).
 * - The badge's Change button renders ONLY where the surface passes
 *   `onChangeRequest` — i.e. the Settings menu. Every other surface
 *   gets the display-only badge by the shared rule, not by a per-site
 *   hack (Ceos: no partial fix — the fix lives in the shared layer).
 *
 * Settings itself is untouched: BrokerDynamicMenu's badge + selector
 * (and S4's page-variant Change → Environment tab) stay.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ActiveBindingBadge } from "../src/client/ActiveBindingBadge";
import {
  OrderTicketPanel,
  type OrderTicketModel,
} from "../src/client/OrderTicketPanel";
import { invalidateAccountBindings } from "../src/client/accountBindingStore";
import navConfigData from "../src/client/nav-config.json";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const BINDING = {
  broker: "alpaca",
  mode: "paper",
  accountType: "stock",
  scope: "tenant",
  accountId: "PA-100",
  updatedAt: "2026-11-17T00:00:00.000Z",
  updatedBy: "user",
};

function stubBindingFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes("/api/broker/account-binding")) {
        return Response.json({ ok: true, bindings: [BINDING] });
      }
      if (url.includes("/api/broker/accounts")) {
        return Response.json({
          broker: "alpaca",
          result: [{ accountId: "PA-100", accountName: "Alpaca Trading Account" }],
        });
      }
      return Response.json({ ok: true });
    }),
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function mount(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  return { root, container };
}

async function unmount(root: Root, container: HTMLDivElement) {
  await act(async () => {
    root.unmount();
  });
  if (container.parentNode) container.parentNode.removeChild(container);
}

function makeTicket(): OrderTicketModel {
  const noop = () => {};
  return {
    orderSymbol: "AAPL",
    orderAction: "BUY",
    orderType: "LIMIT",
    orderQuantity: 10,
    orderLimitPrice: "180.50",
    orderQuote: null,
    quoteLoading: false,
    previewLoading: false,
    orderError: "",
    orderContext: null,
    orderAssetClass: "equity",
    orderLegs: [],
    activeDraft: null,
    brokerId: "alpaca",
    tradingType: "paper",
    brokerConnected: true,
    onConnectBroker: async () => {},
    setOrderSymbol: noop,
    setOrderAction: noop,
    setOrderType: noop,
    setOrderQuantity: noop,
    setOrderLimitPrice: noop,
    setOrderContext: noop,
    setActiveDraft: noop,
    setLastExecutionResult: noop,
    setOrderError: noop,
    setOrderAssetClass: noop,
    fetchSymbolQuote: async () => {},
    updateOptionLeg: noop,
    addOptionLeg: noop,
    removeOptionLeg: noop,
    setOptionLegs: noop,
    setOptionNetOrderDirection: noop,
    handlePreviewOrder: async () => {},
    sendNlqToChat: noop,
    setRiskSubject: noop,
    seedManualOptions: noop,
  };
}

describe("#6248 — broker binding lives in Settings only", () => {
  beforeEach(() => {
    invalidateAccountBindings();
    stubBindingFetch();
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("badge without onChangeRequest is display-only: no Change button, no event", async () => {
    const { root, container } = mount(
      <ActiveBindingBadge broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      root.render(
        <ActiveBindingBadge broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
      );
    });
    await flush();

    // The display stays: the bound account is still shown.
    expect(container.textContent).toContain("Stock ••••-100");
    // The action is gone: no Change button anywhere.
    const changeButton = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Change"),
    );
    expect(changeButton).toBeUndefined();
    await unmount(root, container);
  });

  it("badge WITH onChangeRequest (Settings) still renders Change and calls it", async () => {
    const onChangeRequest = vi.fn();
    const { root, container } = mount(
      <ActiveBindingBadge
        broker="alpaca"
        mode="paper"
        accountType="stock"
        scope="tenant"
        onChangeRequest={onChangeRequest}
      />,
    );
    await act(async () => {
      root.render(
        <ActiveBindingBadge
          broker="alpaca"
          mode="paper"
          accountType="stock"
          scope="tenant"
          onChangeRequest={onChangeRequest}
        />,
      );
    });
    await flush();

    const changeButton = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Change"),
    );
    expect(changeButton).toBeDefined();
    await act(async () => {
      changeButton!.click();
    });
    expect(onChangeRequest).toHaveBeenCalledTimes(1);
    await unmount(root, container);
  });

  it("order ticket composition: badge display stays, no Change, no inline selector", async () => {
    const { root, container } = mount(<OrderTicketPanel ticket={makeTicket()} />);
    await act(async () => {
      root.render(<OrderTicketPanel ticket={makeTicket()} />);
    });
    await flush();

    // Display stays: the ticket still shows which account an order uses.
    expect(container.textContent).toContain("Stock ••••-100");
    // No binding ACTION on the ticket: no Change button …
    const changeButton = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Change"),
    );
    expect(changeButton).toBeUndefined();
    // … and no inline account selector (its Select carries aria-label "Account").
    expect(container.querySelector('[aria-label="Account"]')).toBeNull();
    expect(container.textContent).not.toContain("No account bound — select an account");
    await unmount(root, container);
  });

  it("nav config: retired Assets Hub deep-links are gone", () => {
    const deepLinks = (navConfigData as { deepLinks: Record<string, unknown> }).deepLinks;
    // #7320 S1: the four live view links now live on the assets-hub
    // sub-menu items' registry `url`s; the override table holds orphans
    // only. The retired registry/binding links are gone from both.
    expect(Object.keys(deepLinks).filter((k) => k.startsWith("assets-hub:"))).toEqual([]);
    const subMenus = (
      navConfigData as {
        subMenus: Record<string, { id: string; url?: string }[]>;
      }
    ).subMenus;
    expect(
      subMenus["assets-hub"]
        .filter((i) => ["forex", "futures", "commodities", "bonds"].includes(i.id))
        .map((i) => i.url),
    ).toEqual([
      "?tab=assets-hub&view=forex",
      "?tab=assets-hub&view=futures",
      "?tab=assets-hub&view=commodities",
      "?tab=assets-hub&view=bonds",
    ]);
  });
});
