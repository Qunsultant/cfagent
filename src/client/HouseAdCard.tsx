/**
 * Shared house-campaign card (extracted from GoogleAdUnit, issue
 * #6974 S2): the honestly-badged "Sponsored" rendering for a stored
 * house ad record, used by every network unit's fallback path. The
 * `google-ad-*` class names are the existing house-card styling
 * hooks in the frozen stylesheet — they style the house campaign
 * card, whatever network unit renders it. No network badge, no
 * AdChoices link, no "Verified" claim, no publisher footer.
 */
import React, { useEffect, useRef } from "react";
import { apiFetch as fetch } from "./apiFetch";
import { Button, CardHeader } from "./components/ui";
import { isAdBeaconsPaused } from "./adBeacons";

export interface HouseAdCampaign {
  id?: string;
  title: string;
  tagline: string;
  ctaText?: string;
  targetUrl: string;
}

export interface HouseAdCardProps {
  campaign: HouseAdCampaign;
  /** Stored-record id for impression/click tracking; absent for a built-in default. */
  adId?: string;
  onTrackClick?: (ad: any) => void;
}

export function HouseAdCard({ campaign, adId, onTrackClick }: HouseAdCardProps) {
  const trackedRef = useRef(false);

  // House path only: automatically track impression once per mount —
  // unless the user paused ad beacons from the Workflow Runs toolbar
  // (#2786 Part 2). Pausing stops the tracking fetch only; the ad
  // still renders.
  useEffect(() => {
    if (!trackedRef.current && adId && !isAdBeaconsPaused()) {
      trackedRef.current = true;
      try {
        fetch("/api/external-ads/impression", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: adId }),
        }).catch(() => {});
      } catch {
        // Ignore
      }
    }
  }, [adId]);

  // One activation path for mouse and keyboard: the card body is a
  // keyboard-operable control (role="button" + tabIndex + onKeyDown,
  // the LeftNavBar pinned pattern) — the WCAG gate (#3830) fails on
  // a div with onClick and none of the three.
  const activate = () => {
    if (onTrackClick) {
      onTrackClick(campaign);
    } else if (adId && !isAdBeaconsPaused()) {
      try {
        fetch("/api/external-ads/click", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: adId }),
        }).catch(() => {});
      } catch {
        // Ignore
      }
    }
    window.open(campaign.targetUrl, "_blank", "noopener,noreferrer");
  };

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    activate();
  };

  const displayUrl = campaign.targetUrl
    ? new URL(campaign.targetUrl).hostname.replace(/^www\./, "")
    : "google.com/ads";

  return (
    <>
      <div className="google-ad-header">
        <div className="google-ad-badge-group">
          <span className="google-ad-pill">Ad</span>
          <span className="google-ad-label">Sponsored</span>
        </div>
      </div>

      {/* Main Ad Body */}
      <div className="google-ad-body" onClick={handleClick}
        role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(); } }}
        aria-label={`Ad: ${campaign.title}`}>
        <div className="google-ad-content">
          <div className="google-ad-url-row">
            <span className="google-ad-display-url">https://{displayUrl}</span>
          </div>
          <CardHeader title={campaign.title} />
          <p className="google-ad-description">{campaign.tagline}</p>
        </div>

        <div className="google-ad-action-area">
          <Button type="button" className="google-ad-cta-btn">
            {campaign.ctaText || "Learn More →"}
          </Button>
        </div>
      </div>
    </>
  );
}
