/**
 * @vitest-environment jsdom
 *
 * Issue #6974 (S2) — AmazonAdUnit renders the real APS slot with
 * test config and the house fallback without config; composition:
 * the unit renders in its real ReferralsTab mount with test config.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AmazonAdUnit } from "../src/client/AmazonAdUnit";
import { APSTAG_SCRIPT_URL } from "../src/client/aps";
import { ReferralsTab, type ReferralsTabProps } from "../src/client/chat/tabs/ReferralsTab";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const TEST_PUBLISHER_ID = "1234";
const TEST_SLOT = "aps-slot-1";
const TEST_AD = {
  id: "ext_amazon_house",
  title: "House test campaign",
  tagline: "A stored house ad, not an Amazon-served unit.",
  ctaText: "Learn More →",
  targetUrl: "https://example.com/house",
  network: "amazon",
};

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  window.history.pushState(null, "", "/");
  delete (window as any).apstag;
  document
    .querySelectorAll(`script[src="${APSTAG_SCRIPT_URL}"]`)
    .forEach((el) => el.remove());
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container.remove();
  delete (window as any).apstag;
  document
    .querySelectorAll(`script[src="${APSTAG_SCRIPT_URL}"]`)
    .forEach((el) => el.remove());
  vi.restoreAllMocks();
});

async function renderEl(el: React.ReactElement) {
  root = createRoot(container);
  await act(async () => {
    root!.render(el);
  });
}

function stubApstag() {
  const init = vi.fn();
  (window as any).apstag = { init };
  const script = document.createElement("script");
  script.src = APSTAG_SCRIPT_URL;
  document.head.appendChild(script);
  return init;
}

describe("AmazonAdUnit real APS path (#6974)", () => {
  it("renders the slot div and inits apstag with test config", async () => {
    const init = stubApstag();
    await renderEl(
      <AmazonAdUnit
        format="leaderboard"
        publisherId={TEST_PUBLISHER_ID}
        slot={TEST_SLOT}
      />,
    );
    const slotDiv = container.querySelector(`#${TEST_SLOT}.aps-ad-slot`);
    expect(slotDiv).not.toBeNull();
    expect(init).toHaveBeenCalledWith({
      pubID: TEST_PUBLISHER_ID,
      adServer: "googletag",
    });
    // No house creative renders on the real path.
    expect(container.textContent).not.toContain("House test campaign");
    expect(container.textContent).not.toContain("Sponsored");
  });

  it("loads the APS tag script when none is present yet", async () => {
    (window as any).apstag = { init: vi.fn() };
    await renderEl(
      <AmazonAdUnit publisherId={TEST_PUBLISHER_ID} slot={TEST_SLOT} />,
    );
    const script = document.querySelector(
      `script[src="${APSTAG_SCRIPT_URL}"]`,
    );
    expect(script).not.toBeNull();
    expect(container.querySelector(`#${TEST_SLOT}`)).not.toBeNull();
  });
});

describe("AmazonAdUnit house fallback (#6974)", () => {
  it("renders nothing without config and without a stored ad", async () => {
    await renderEl(<AmazonAdUnit />);
    expect(container.querySelector(".aps-ad-slot")).toBeNull();
    expect(container.textContent?.trim()).toBe("");
    expect(
      document.querySelector(`script[src="${APSTAG_SCRIPT_URL}"]`),
    ).toBeNull();
    expect((window as any).apstag).toBeUndefined();
  });

  it("renders the house campaign for a stored ad — never a fake Amazon ad", async () => {
    await renderEl(<AmazonAdUnit ad={TEST_AD} />);
    expect(container.querySelector(".aps-ad-slot")).toBeNull();
    expect(container.textContent).toContain("House test campaign");
    // No fake-Amazon chrome on the fallback.
    expect(container.textContent).not.toContain("Amazon Ads");
    expect(container.textContent).not.toContain("Verified");
    expect(container.textContent).not.toContain("AdChoices");
    expect(container.textContent).not.toContain("Amazon Publisher");
    // The fallback is honestly badged as a sponsored house unit.
    expect(container.textContent).toContain("Sponsored");
    // No APS tag load without config.
    expect(
      document.querySelector(`script[src="${APSTAG_SCRIPT_URL}"]`),
    ).toBeNull();
    expect((window as any).apstag).toBeUndefined();
  });

  it("falls back when a publisher ID is configured but no slot is", async () => {
    await renderEl(<AmazonAdUnit publisherId={TEST_PUBLISHER_ID} slot="" ad={TEST_AD} />);
    expect(container.querySelector(".aps-ad-slot")).toBeNull();
    expect(container.textContent).toContain("House test campaign");
    expect(
      document.querySelector(`script[src="${APSTAG_SCRIPT_URL}"]`),
    ).toBeNull();
  });

  it("falls back for a malformed publisher ID", async () => {
    await renderEl(
      <AmazonAdUnit publisherId="ca-pub-1234" slot={TEST_SLOT} ad={TEST_AD} />,
    );
    expect(container.querySelector(".aps-ad-slot")).toBeNull();
    expect(container.textContent).toContain("House test campaign");
  });
});

const referralsProps: ReferralsTabProps = {
  activeShareRefId: null,
  adBannerConfig: {
    enabled: true,
    showSponsorSpotlight: false,
    showAdNetworkStrip: false,
    showGoogleAdUnits: false,
    showAmazonAdUnits: true,
    tabVisibility: { referrals: true },
  },
  amazonAdsEnabled: true,
  amazonPublisherId: TEST_PUBLISHER_ID,
  amazonSlotId: TEST_SLOT,
  categories: [],
  copiedReferral: false,
  copiedShareRefId: null,
  discordCopied: false,
  externalAds: [],
  fetchReferrals: vi.fn(),
  googleAdsEnabled: true,
  googlePublisherId: "",
  googleSlotId: "",
  handleCopyDiscordEmbed: vi.fn(),
  handleCopyPersonalRef: vi.fn(),
  handleCopyRefDiscordEmbed: vi.fn(),
  handleCreateReferral: vi.fn(),
  handleDeleteReferral: vi.fn(),
  handleExternalAdClick: vi.fn(),
  handleReferralClick: vi.fn(),
  newRefCategory: "",
  newRefReward: "",
  newRefTitle: "",
  newRefUrl: "",
  personalReferralUrl: "",
  refFormError: "",
  refFormSuccess: "",
  referrals: [],
  referralsLoading: false,
  savingRef: false,
  setActiveShareRefId: vi.fn(),
  setNewRefCategory: vi.fn(),
  setNewRefReward: vi.fn(),
  setNewRefTitle: vi.fn(),
  setNewRefUrl: vi.fn(),
  user: { login: "tester", name: "Tester", avatar: "" } as any,
};

describe("AmazonAdUnit composition in its real mount (#6974)", () => {
  it("renders the real APS slot in the ReferralsTab mount with test config", async () => {
    const init = stubApstag();
    await renderEl(<ReferralsTab {...referralsProps} />);
    const slotDiv = container.querySelector(`#${TEST_SLOT}.aps-ad-slot`);
    expect(slotDiv).not.toBeNull();
    expect(init).toHaveBeenCalledWith({
      pubID: TEST_PUBLISHER_ID,
      adServer: "googletag",
    });
  });

  it("renders nothing billable in the mount without config", async () => {
    await renderEl(
      <ReferralsTab
        {...referralsProps}
        amazonPublisherId=""
        amazonSlotId=""
      />,
    );
    expect(container.querySelector(".aps-ad-slot")).toBeNull();
    expect(
      document.querySelector(`script[src="${APSTAG_SCRIPT_URL}"]`),
    ).toBeNull();
  });
});
