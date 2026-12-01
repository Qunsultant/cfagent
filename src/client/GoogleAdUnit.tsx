import React, { useEffect, useRef } from "react";
import { ADSENSE_AD_FORMATS, isValidAdsensePublisherId } from "./adsense";
import { HouseAdCard } from "./HouseAdCard";

export interface GoogleAdUnitProps {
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

const DEFAULT_GOOGLE_CAMPAIGNS = [
  {
    id: "g_ad_vertex",
    title: "Google Cloud Vertex AI & TPU v5e",
    tagline: "Build, deploy, and scale enterprise multimodal AI models with sub-second latency.",
    ctaText: "Start Free with $300 Credits →",
    targetUrl: "https://cloud.google.com/vertex-ai",
    sponsorUrl: "cloud.google.com",
    badge: "Google Cloud AI",
  },
  {
    id: "g_ad_workspace",
    title: "Google Workspace with Gemini Enterprise",
    tagline: "Supercharge developer teams with AI-powered docs, sheets, code summaries, and Google Meet.",
    ctaText: "Try Gemini Free for 14 Days →",
    targetUrl: "https://workspace.google.com",
    sponsorUrl: "workspace.google.com",
    badge: "Google Workspace",
  },
  {
    id: "g_ad_bigquery",
    title: "Google BigQuery Serverless Analytics",
    tagline: "Query petabytes of analytics data in seconds without managing servers or storage infrastructure.",
    ctaText: "Explore BigQuery Studio →",
    targetUrl: "https://cloud.google.com/bigquery",
    sponsorUrl: "cloud.google.com/bigquery",
    badge: "Google Cloud Data",
  },
];

export function GoogleAdUnit({
  format = "responsive",
  slot = "",
  publisherId = "",
  ad,
  onTrackClick,
  className = "",
}: GoogleAdUnitProps) {
  const pushedRef = useRef(false);

  // Issue #6975 (S1): the real embed renders only when a valid
  // publisher ID and a slot are configured; anything else renders
  // the house campaigns — an unconfigured state renders nothing
  // billable and never a fake "Google" ad.
  const isReal = isValidAdsensePublisherId(publisherId) && slot.trim() !== "";

  // Pick campaign: either passed ad or select from default Google campaigns
  const campaign = ad || DEFAULT_GOOGLE_CAMPAIGNS[0];

  // Real path: queue the AdSense fill once per mount. The loader
  // script (in the shell <head>) processes the queue when it loads,
  // so pushing before it arrives is safe. Google owns measurement —
  // no impression/click posts for a Google-served unit.
  useEffect(() => {
    if (!isReal || pushedRef.current) return;
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ignore — the unit stays an empty slot if AdSense never loads.
    }
  }, [isReal]);

  if (isReal) {
    return (
      <div className={`google-ad-container format-${format} ${className}`}>
        <ins
          className="adsbygoogle"
          style={{ display: "block" }}
          data-ad-client={publisherId}
          data-ad-slot={slot}
          data-ad-format={ADSENSE_AD_FORMATS[format]}
          data-full-width-responsive="true"
        />
      </div>
    );
  }

  return (
    <div className={`google-ad-container format-${format} ${className}`}>
      {/* House campaign — NOT a Google-served ad: no "Google Ads" badge,
          no AdChoices link, no "Verified" claim, no publisher footer. */}
      <HouseAdCard campaign={campaign} adId={ad?.id} onTrackClick={onTrackClick} />
    </div>
  );
}
