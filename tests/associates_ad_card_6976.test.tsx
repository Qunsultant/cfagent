/**
 * @vitest-environment jsdom
 *
 * Issue #6976 (S3) — AssociatesAdCard renders the affiliate product
 * card with the configured tracking ID, the FTC disclosure on every
 * card, and click tracking through the existing /ads click endpoint;
 * composition: the card renders in its real AdsTab mount with test
 * config, and never renders a tag or a disclosure without config.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AssociatesAdCard } from "../src/client/AssociatesAdCard";
import {
  FTC_ASSOCIATES_DISCLOSURE,
  buildAssociatesUrl,
} from "../src/client/associates";
import { AdsTab, type AdsTabProps } from "../src/client/chat/tabs/AdsTab";
import type { AdItem } from "../src/client/chat/types";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const TEST_TRACKING_ID = "test-store-20";

const AMAZON_AD: AdItem = {
  id: "ad_amazon_test",
  title: "Test Product",
  tagline: "A test Amazon product, not a live listing.",
  sponsor: "Amazon",
  badge: "AFFILIATE",
  url: "https://www.amazon.com/dp/B0EXAMPLE",
  ctaText: "Buy on Amazon →",
  accentColor: "#f38020",
  impressions: 3,
  clicks: 1,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const GENERIC_AD: AdItem = {
  ...AMAZON_AD,
  id: "ad_generic_test",
  title: "Generic Offer",
  tagline: "A non-Amazon sponsor offer.",
  sponsor: "Example Co",
  badge: "PROMOTED",
  url: "https://example.com/offer",
  ctaText: "Claim Deal →",
};

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  window.history.pushState(null, "", "/");
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container.remove();
  vi.restoreAllMocks();
});

async function renderEl(el: React.ReactElement) {
  root = createRoot(container);
  await act(async () => {
    root!.render(el);
  });
}

function disclosureCount(): number {
  return (
    container.textContent?.match(/As an Amazon Associate/g)?.length ?? 0
  );
}

describe("AssociatesAdCard (#6976)", () => {
  it("renders title, tagline, and a tagged CTA link with test config", async () => {
    await renderEl(
      <AssociatesAdCard
        ad={AMAZON_AD}
        trackingId={TEST_TRACKING_ID}
        onTrackClick={vi.fn()}
      />,
    );
    expect(container.textContent).toContain("Test Product");
    expect(container.textContent).toContain("A test Amazon product");
    const cta = container.querySelector("a.ui-btn") as HTMLAnchorElement;
    expect(cta).not.toBeNull();
    expect(cta.getAttribute("href")).toBe(
      buildAssociatesUrl(AMAZON_AD.url, TEST_TRACKING_ID),
    );
    expect(new URL(cta.getAttribute("href")!).searchParams.get("tag")).toBe(
      TEST_TRACKING_ID,
    );
    expect(cta.getAttribute("target")).toBe("_blank");
  });

  it("renders the FTC disclosure on every card", async () => {
    await renderEl(
      <AssociatesAdCard
        ad={AMAZON_AD}
        trackingId={TEST_TRACKING_ID}
        onTrackClick={vi.fn()}
      />,
    );
    expect(disclosureCount()).toBe(1);
    expect(container.textContent).toContain(FTC_ASSOCIATES_DISCLOSURE);
  });

  it("renders image and price only when the product carries them — never invented", async () => {
    await renderEl(
      <AssociatesAdCard
        ad={AMAZON_AD}
        trackingId={TEST_TRACKING_ID}
        onTrackClick={vi.fn()}
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    // No fabricated earnings: no dollar figure anywhere without a price.
    expect(container.textContent).not.toContain("$");

    await renderEl(
      <AssociatesAdCard
        ad={AMAZON_AD}
        trackingId={TEST_TRACKING_ID}
        imageUrl="https://example.com/product.jpg"
        price="$24.99"
        onTrackClick={vi.fn()}
      />,
    );
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.getAttribute("src")).toBe("https://example.com/product.jpg");
    expect(img.getAttribute("alt")).toBe("Test Product");
    expect(container.textContent).toContain("$24.99");
    expect(container.textContent?.match(/\$/g)?.length).toBe(1);
  });

  it("tracks the click through the surface callback and navigates via the anchor", async () => {
    const onTrackClick = vi.fn();
    await renderEl(
      <AssociatesAdCard
        ad={AMAZON_AD}
        trackingId={TEST_TRACKING_ID}
        onTrackClick={onTrackClick}
      />,
    );
    const cta = container.querySelector("a.ui-btn") as HTMLAnchorElement;
    // Dispatch (not .click()): jsdom has no navigation, and the anchor
    // must not open a second window — the handler only tracks.
    act(() => {
      cta.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onTrackClick).toHaveBeenCalledTimes(1);
    expect(onTrackClick).toHaveBeenCalledWith(AMAZON_AD);
  });
});

function adsTabProps(overrides: Partial<AdsTabProps> = {}): AdsTabProps {
  return {
    adFormError: "",
    adFormSuccess: "",
    ads: [AMAZON_AD, GENERIC_AD],
    adsLoading: false,
    fetchAds: vi.fn(),
    handleAdClick: vi.fn(),
    handleCreateAd: vi.fn(),
    newAdColor: "#38bdf8",
    newAdCta: "",
    newAdSponsor: "",
    newAdTagline: "",
    newAdTitle: "",
    newAdUrl: "",
    savingAd: false,
    associatesTrackingId: TEST_TRACKING_ID,
    onTrackAdClick: vi.fn(),
    setNewAdColor: vi.fn(),
    setNewAdCta: vi.fn(),
    setNewAdSponsor: vi.fn(),
    setNewAdTagline: vi.fn(),
    setNewAdTitle: vi.fn(),
    setNewAdUrl: vi.fn(),
    ...overrides,
  };
}

describe("AssociatesAdCard composition in its real mount (#6976)", () => {
  it("renders the Associates card for the Amazon offer in AdsTab with test config", async () => {
    await renderEl(<AdsTab {...adsTabProps()} />);
    expect(disclosureCount()).toBe(1);
    expect(container.textContent).toContain("Test Product");
    expect(container.textContent).toContain("Generic Offer");
    const tagged = container.querySelector(
      `a.ui-btn[href*="tag=${TEST_TRACKING_ID}"]`,
    );
    expect(tagged).not.toBeNull();
  });

  it("renders no tag and no disclosure in the mount without config", async () => {
    await renderEl(
      <AdsTab
        {...adsTabProps({ associatesTrackingId: undefined, onTrackAdClick: undefined })}
      />,
    );
    expect(disclosureCount()).toBe(0);
    expect(container.querySelector(`a[href*="tag="]`)).toBeNull();
    // Both offers still render as generic cards.
    expect(container.textContent).toContain("Test Product");
    expect(container.textContent).toContain("Generic Offer");
  });

  it("renders no Associates card for a non-Amazon offer even with config", async () => {
    await renderEl(
      <AdsTab {...adsTabProps({ ads: [GENERIC_AD] })} />,
    );
    expect(disclosureCount()).toBe(0);
    expect(container.querySelector(`a[href*="tag="]`)).toBeNull();
    expect(container.textContent).toContain("Generic Offer");
  });

  it("tracks an Associates click through the mount callback", async () => {
    const onTrackAdClick = vi.fn();
    await renderEl(<AdsTab {...adsTabProps({ onTrackAdClick })} />);
    const cta = container.querySelector(
      `a.ui-btn[href*="tag=${TEST_TRACKING_ID}"]`,
    ) as HTMLAnchorElement;
    act(() => {
      cta.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onTrackAdClick).toHaveBeenCalledTimes(1);
    expect(onTrackAdClick).toHaveBeenCalledWith(AMAZON_AD);
  });
});
