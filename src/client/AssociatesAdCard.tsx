/**
 * Issue #6976 (S3) — Amazon Associates affiliate product card.
 *
 * Renders one sponsored offer whose destination is an Amazon product
 * link as an Associates card on the sponsored /ads surface: title,
 * optional image, optional price, CTA, and the FTC affiliate
 * disclosure on EVERY card. The CTA is a real anchor (the Button
 * primitive's href branch), so the card is keyboard-operable by
 * construction — no div with onClick, the shape the WCAG gate
 * (#3830) fails. Clicks are tracked through the existing /ads click
 * endpoint via the `onTrackClick` callback the surface already owns;
 * the anchor navigates naturally to the tagged URL, so no second
 * window opens. Associates pays commission on qualifying purchases,
 * not CPM/CPC — this card touches no earnings path: the ledger
 * records the click only, never fabricated earnings.
 *
 * Image and price render only when the product carries them — the
 * card never invents a product image or a price. Today the /ads
 * records carry neither (no Product Advertising API feed yet); the
 * props are the seam a product feed lands on.
 */
import React from "react";
import { Badge, Button, Card, CardHeader } from "./components/ui";
import {
  FTC_ASSOCIATES_DISCLOSURE,
  buildAssociatesUrl,
} from "./associates";
import type { AdItem } from "./chat/types";

export interface AssociatesAdCardProps {
  /** The sponsored offer (a stored /ads record pointing at Amazon). */
  ad: AdItem;
  /** The platform's Associates tracking ID (from config, never hardcoded). */
  trackingId: string;
  /** Product image URL, when the product carries one. Never invented. */
  imageUrl?: string;
  /** Product price as displayed (e.g. "$24.99"), when the product carries one. Never invented. */
  price?: string;
  /** Click tracking through the surface's existing click endpoint. */
  onTrackClick: (ad: AdItem) => void;
}

export function AssociatesAdCard({
  ad,
  trackingId,
  imageUrl,
  price,
  onTrackClick,
}: AssociatesAdCardProps) {
  const taggedUrl = buildAssociatesUrl(ad.url, trackingId);
  return (
    <Card>
      <div className="ui-stack">
        <div className="ui-row">
          <Badge size="xs" uppercase>
            {ad.badge}
          </Badge>
          <span className="ui-meta-sm">Sponsored by {ad.sponsor}</span>
        </div>

        {imageUrl ? (
          <img src={imageUrl} alt={ad.title} />
        ) : null}

        <CardHeader title={ad.title} />
        <p className="ui-meta">{ad.tagline}</p>

        {price ? <p className="ui-meta">{price}</p> : null}

        <div className="ui-row">
          <Badge size="xs" tone="neutral">
            👁️ {ad.impressions} impressions
          </Badge>
          <Badge size="xs" tone="neutral">
            🖱️ {ad.clicks} clicks
          </Badge>
        </div>

        <div>
          <Button
            type="button"
            variant="primary"
            href={taggedUrl}
            target="_blank"
            onClick={() => onTrackClick(ad)}
          >
            {ad.ctaText}
          </Button>
        </div>

        <p className="ui-meta-sm">{FTC_ASSOCIATES_DISCLOSURE}</p>
      </div>
    </Card>
  );
}
