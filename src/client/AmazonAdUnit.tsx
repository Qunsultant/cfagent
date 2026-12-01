/**
 * Issue #6974 (S2) — Amazon Publisher Services (APS) UAM unit,
 * mirroring GoogleAdUnit. The APS tag loads and inits only when a
 * valid publisher ID and a slot are configured; anything else renders
 * the house campaign (or nothing when no stored ad exists) — an
 * unconfigured state renders nothing billable and never a fake
 * "Amazon" ad. Amazon owns measurement on the real path, so no
 * impression/click posts for an Amazon-served unit.
 *
 * UAM only: bid fetching hands off to the ad server (Google Ad
 * Manager follow-on) — this slice loads and inits the tag and renders
 * the slot container; it does not call `apstag.fetchBids`.
 */
import React, { useEffect, useRef } from "react";
import { APSTAG_SCRIPT_URL, isValidApsPublisherId } from "./aps";
import { HouseAdCard } from "./HouseAdCard";
import { Stack } from "./components/ui";

export interface AmazonAdUnitProps {
  format?: "leaderboard" | "rectangle" | "responsive" | "mobile";
  slot?: string;
  publisherId?: string;
  ad?: {
    id?: string;
    title: string;
    tagline: string;
    ctaText?: string;
    targetUrl: string;
    network?: string;
    cpmRate?: number;
    cpcRate?: number;
  };
  onTrackClick?: (ad: any) => void;
  className?: string;
}

export function AmazonAdUnit({
  format = "responsive",
  slot = "",
  publisherId = "",
  ad,
  onTrackClick,
  className = "",
}: AmazonAdUnitProps) {
  const initializedRef = useRef(false);

  const isReal = isValidApsPublisherId(publisherId) && slot.trim() !== "";

  // Real path: load the APS tag once per page, then init it with the
  // configured publisher ID. The loader script (if already present
  // from another unit) inits immediately; otherwise init runs on load.
  useEffect(() => {
    if (!isReal || initializedRef.current) return;
    initializedRef.current = true;
    const init = () => {
      try {
        window.apstag?.init({ pubID: publisherId, adServer: "googletag" });
      } catch {
        // Ignore — the slot stays empty if the tag never loads.
      }
    };
    const existing = document.querySelector(
      `script[src="${APSTAG_SCRIPT_URL}"]`,
    );
    if (existing) {
      init();
      return;
    }
    const script = document.createElement("script");
    script.src = APSTAG_SCRIPT_URL;
    script.async = true;
    script.onload = init;
    script.onerror = () => {};
    document.head.appendChild(script);
  }, [isReal]);

  if (isReal) {
    return (
      <Stack className={`amazon-ad-container format-${format} ${className}`}>
        <div id={slot} className="aps-ad-slot" />
      </Stack>
    );
  }

  if (!ad) return null;

  return (
    <Stack className={`amazon-ad-container format-${format} ${className}`}>
      {/* House campaign — NOT an Amazon-served ad: no "Amazon Ads"
          badge, no AdChoices link, no "Verified" claim. */}
      <HouseAdCard campaign={ad} adId={ad.id} onTrackClick={onTrackClick} />
    </Stack>
  );
}
