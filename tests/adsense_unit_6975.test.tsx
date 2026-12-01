/**
 * @vitest-environment jsdom
 *
 * Issue #6975 (S1) — GoogleAdUnit renders the real <ins> embed with
 * test config and the house fallback without config; composition:
 * the unit renders in its real RevenueTab mount with test config.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { GoogleAdUnit } from "../src/client/GoogleAdUnit";
import { RevenueTab, type RevenueTabProps } from "../src/client/chat/tabs/RevenueTab";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const TEST_PUBLISHER_ID = "ca-pub-1234567890123456";
const TEST_SLOT = "1234567890";

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  window.history.pushState(null, "", "/");
  delete (window as any).adsbygoogle;
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container.remove();
  delete (window as any).adsbygoogle;
  vi.restoreAllMocks();
});

async function renderEl(el: React.ReactElement) {
  root = createRoot(container);
  await act(async () => {
    root!.render(el);
  });
}

function tabButtons(c: HTMLElement) {
  return [...c.querySelectorAll('[role="tab"]')] as HTMLButtonElement[];
}

async function clickTab(label: string) {
  const btn = tabButtons(container).find((b) => b.textContent?.trim() === label)!;
  expect(btn).toBeTruthy();
  await act(async () => {
    btn.click();
  });
}

describe("GoogleAdUnit real embed (#6975)", () => {
  it("renders the <ins> unit and queues the AdSense fill with test config", async () => {
    await renderEl(
      <GoogleAdUnit
        format="leaderboard"
        publisherId={TEST_PUBLISHER_ID}
        slot={TEST_SLOT}
      />,
    );
    const ins = container.querySelector("ins.adsbygoogle");
    expect(ins).not.toBeNull();
    expect(ins!.getAttribute("data-ad-client")).toBe(TEST_PUBLISHER_ID);
    expect(ins!.getAttribute("data-ad-slot")).toBe(TEST_SLOT);
    expect(ins!.getAttribute("data-ad-format")).toBe("horizontal");
    expect(ins!.getAttribute("data-full-width-responsive")).toBe("true");
    expect((window as any).adsbygoogle?.length).toBe(1);
    // No house creative renders on the real path.
    expect(container.textContent).not.toContain("Google Cloud Vertex AI");
    expect(container.textContent).not.toContain("Sponsored");
  });

  it("maps the responsive format to the auto ad format", async () => {
    await renderEl(
      <GoogleAdUnit format="responsive" publisherId={TEST_PUBLISHER_ID} slot={TEST_SLOT} />,
    );
    expect(
      container.querySelector("ins.adsbygoogle")!.getAttribute("data-ad-format"),
    ).toBe("auto");
  });
});

describe("GoogleAdUnit house fallback (#6975)", () => {
  it("renders the house campaign without config — never a fake Google ad", async () => {
    await renderEl(<GoogleAdUnit />);
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
    expect(container.textContent).toContain("Google Cloud Vertex AI & TPU v5e");
    // No fake-Google chrome on the fallback.
    expect(container.textContent).not.toContain("Google Ads");
    expect(container.textContent).not.toContain("Verified");
    expect(container.textContent).not.toContain("AdChoices");
    expect(container.textContent).not.toContain("Google Publisher");
    expect(container.textContent).not.toContain("Google Ad Network");
    // The fallback is honestly badged as a sponsored house unit.
    expect(container.textContent).toContain("Sponsored");
    // No AdSense script load and no fill queued without config.
    expect(document.querySelector('script[src*="adsbygoogle"]')).toBeNull();
    expect((window as any).adsbygoogle).toBeUndefined();
  });

  it("falls back when a publisher ID is configured but no slot is", async () => {
    await renderEl(<GoogleAdUnit publisherId={TEST_PUBLISHER_ID} slot="" />);
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
    expect(container.textContent).toContain("Google Cloud Vertex AI & TPU v5e");
    expect((window as any).adsbygoogle).toBeUndefined();
  });

  it("falls back for a malformed publisher ID", async () => {
    await renderEl(<GoogleAdUnit publisherId="ca-pub-abc" slot={TEST_SLOT} />);
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
    expect(container.textContent).toContain("Google Cloud Vertex AI & TPU v5e");
  });
});

const revenueProps: RevenueTabProps = {
  adBannerConfig: {
    enabled: true,
    showSponsorSpotlight: false,
    showAdNetworkStrip: false,
    showGoogleAdUnits: true,
    showAmazonAdUnits: false,
    tabVisibility: { referrals: true, ads: true },
  },
  ads: [],
  browseTable: vi.fn(),
  catErrorMsg: "",
  catSuccessMsg: "",
  categories: [],
  extAdErrorMsg: "",
  extAdSuccessMsg: "",
  externalAds: [],
  fetchCategories: vi.fn(),
  fetchExternalAds: vi.fn(),
  fetchRevenueSummary: vi.fn(),
  fetchTables: vi.fn(),
  googleAdFormat: "responsive",
  googleAdsEnabled: true,
  googlePublisherId: TEST_PUBLISHER_ID,
  googleSlotId: TEST_SLOT,
  handleCreateCategory: vi.fn(),
  handleCreateExternalAd: vi.fn(),
  handleDeleteCategory: vi.fn(),
  handleExternalAdClick: vi.fn(),
  newCatDesc: "",
  newCatIcon: "",
  newCatName: "",
  newCatOrder: "",
  newExtCpc: "",
  newExtCpm: "",
  newExtCta: "",
  newExtNetwork: "direct",
  newExtPlacement: "header_leaderboard",
  newExtTagline: "",
  newExtTitle: "",
  newExtUrl: "",
  revenueLoading: false,
  revenueSummary: null,
  savingCat: false,
  savingExtAd: false,
  setGoogleAdFormat: vi.fn(),
  setGoogleAdsEnabled: vi.fn(),
  setNewCatDesc: vi.fn(),
  setNewCatIcon: vi.fn(),
  setNewCatName: vi.fn(),
  setNewCatOrder: vi.fn(),
  setNewExtCpc: vi.fn(),
  setNewExtCpm: vi.fn(),
  setNewExtCta: vi.fn(),
  setNewExtNetwork: vi.fn(),
  setNewExtPlacement: vi.fn(),
  setNewExtTagline: vi.fn(),
  setNewExtTitle: vi.fn(),
  setNewExtUrl: vi.fn(),
  setSelectedBrowseTable: vi.fn(),
  setTab: vi.fn(),
  tables: [],
};

describe("GoogleAdUnit composition in its real mount (#6975)", () => {
  it("renders the real <ins> in the RevenueTab preview with test config", async () => {
    await renderEl(<RevenueTab {...revenueProps} />);
    await clickTab("Google Ads");
    const ins = container.querySelector("ins.adsbygoogle");
    expect(ins).not.toBeNull();
    expect(ins!.getAttribute("data-ad-client")).toBe(TEST_PUBLISHER_ID);
    expect(ins!.getAttribute("data-ad-slot")).toBe(TEST_SLOT);
    expect((window as any).adsbygoogle?.length).toBe(1);
  });

  it("shows the configured publisher ID and slot as read-only values", async () => {
    await renderEl(<RevenueTab {...revenueProps} />);
    await clickTab("Google Ads");
    const values = [...container.querySelectorAll("input")].map(
      (i) => (i as HTMLInputElement).value,
    );
    expect(values).toContain(TEST_PUBLISHER_ID);
    expect(values).toContain(TEST_SLOT);
    const readonly = [...container.querySelectorAll("input")].filter(
      (i) => (i as HTMLInputElement).readOnly,
    );
    expect(readonly.length).toBeGreaterThanOrEqual(2);
  });
});
