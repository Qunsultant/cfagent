/**
 * @vitest-environment jsdom
 *
 * Issue #2723: Consolidate provider connectivity into Platform Admin Data Providers
 * in a tabular presentation with standardized action buttons and streamline ScreenersHub.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DataProvidersPanel } from "../src/client/DataProvidersPanel";
import { ToastProvider } from "../src/client/components/ui/Toast";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const here = dirname(fileURLToPath(import.meta.url));
const dppSrc = readFileSync(
  join(here, "..", "src", "client", "DataProvidersPanel.tsx"),
  "utf8",
);
const screenersSrc = readFileSync(
  join(here, "..", "src", "client", "StockHub.tsx"),
  "utf8",
);

describe("Data Providers consolidation & tabular presentation (#2723)", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    // #3978: panel tabs are URL-synced, so a tab click in one test
    // writes ?providerTab= into the shared jsdom URL and would leak
    // into the next test's initial tab. Every test starts clean.
    window.history.replaceState(null, "", "/");
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container?.remove();
    vi.unstubAllGlobals();
  });

  it("source defines tabular structure and StockHub callout link (#2896)", () => {
    // Tail slice 1 (issue #5016): the table is the ui-table primitive now.
    expect(dppSrc).toContain("ui-table");
    expect(dppSrc).toContain("<Table");
    expect(dppSrc).toContain('header: "Provider"');
    expect(dppSrc).toContain('header: "Connectivity & Session"');
    expect(dppSrc).toContain('header: "Actions"');

    // StockHub (ex-ScreenersHub stocks tabs, #2896) no longer mounts ProviderConnectivityDashboard, but keeps callout link
    expect(screenersSrc).not.toContain("<ProviderConnectivityDashboard />");
    expect(screenersSrc).toContain('id="provider-dashboard"');
    // #7320 S1: the callout address comes from the registry now — the
    // link is built by deepLinkHrefForNavNode, not a hand-written
    // `?tab=` literal; the rendered value is the Data Hub address
    // (`?tab=data-hub&view=data-providers`, #4585), not the retired
    // Platform Admin one.
    expect(screenersSrc).toContain('deepLinkHrefForNavNode("data-hub", "data-providers")');
    expect(screenersSrc).not.toContain("?tab=platform-admin&view=data-providers");
  });

  it("renders tabular table with consolidated E*TRADE session scopes and standard buttons", async () => {
    const mockProviders = [
      {
        id: "etrade",
        adapterKind: "etrade",
        lifecycleState: "enabled",
        enabled: true,
        precedence: 1,
        credentialRef: "env:ETRADE_KEY",
        declaredCapabilities: ["quotes", "optionsChains"],
        serving: true,
        health: {
          status: "healthy",
          totalCaptures: 100,
          capturedCount: 95,
          failedCount: 5,
          failureRate: 0.05,
          capturesLast24h: 20,
          failuresLast24h: 1,
          totalRawBytes: 50000,
          byCapability: {},
        },
      },
      {
        id: "alpaca",
        adapterKind: "alpaca",
        lifecycleState: "registered",
        enabled: false,
        precedence: 2,
        credentialRef: null,
        declaredCapabilities: ["quotes"],
        serving: false,
        health: null,
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith("/api/data-providers")) {
          return Response.json({ providers: mockProviders, routes: [] }, { status: 200 });
        }
        if (url.includes("/api/etrade/oauth/status")) {
          return Response.json(
            {
              authenticated: true,
              tokenScopes: {
                loginScoped: true,
                unscoped: true,
                internalId: false,
                aliasLogin: false,
              },
            },
            { status: 200 },
          );
        }
        throw new Error(`unstubbed: ${url}`);
      }),
    );

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <DataProvidersPanel />
        </ToastProvider>,
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // #3978: the full 12-column table with the connectivity and action
    // columns lives on the provider tab now; the overview shows the
    // summary columns only. The fixture has no display name, so the
    // tab label is the id.
    const etradeTab = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "etrade",
    ) as HTMLButtonElement;
    await act(async () => {
      etradeTab.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Verifies table element exists (tail slice 1, issue #5016: ui-table).
    const table = container.querySelector("table.ui-table");
    expect(table).not.toBeNull();

    // Verifies headers
    const ths = Array.from(table!.querySelectorAll("th")).map((th) => th.textContent?.trim());
    expect(ths).toEqual([
      "Provider",
      "Lifecycle & State",
      "Health & Telemetry",
      "Feed Jobs",
      // #3536 pin update (§7): the Enrich Jobs column joins the table.
      "Enrich Jobs",
      // #3537 pin update (§7): the Analyze Jobs column joins the table.
      "Analyze Jobs",
      // #3538 pin update (§7): the Generate Jobs column joins the table.
      "Generate Jobs",
      // #3539 pin update (§7): the Deliver Jobs column joins the table.
      "Deliver Jobs",
      // #3540 pin update (§7): the Pipeline column joins the table.
      "feedsrc — Feed chain",
      "Capabilities & Routes",
      "Connectivity & Session",
      "Actions",
    ]);

    // Verifies E*TRADE row has consolidated token scope presence
    const etradeRow = container.querySelector('[data-provider-id="etrade"]');
    expect(etradeRow).not.toBeNull();
    expect(etradeRow!.textContent).toContain("Panel (signed-in session): connected");
    expect(etradeRow!.textContent).toContain("login-scoped: present");
    expect(etradeRow!.textContent).toContain("internal-id: absent");

    // Verifies consistent standard buttons on etrade row
    const etradeButtons = Array.from(etradeRow!.querySelectorAll("button")).map((b) => b.textContent?.trim());
    expect(etradeButtons).toEqual(["Configure", "Verify", "Disable", "Deprovision"]);

    // Verifies consistent standard buttons on alpaca row
    // #3978: the alpaca row lives on its own tab.
    const alpacaTab = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "alpaca",
    ) as HTMLButtonElement;
    await act(async () => {
      alpacaTab.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const alpacaRow = container.querySelector('[data-provider-id="alpaca"]');
    expect(alpacaRow).not.toBeNull();
    const alpacaButtons = Array.from(alpacaRow!.querySelectorAll("button")).map((b) => b.textContent?.trim());
    expect(alpacaButtons).toEqual(["Configure", "Verify", "Enable", "Deprovision"]);
  });
});
