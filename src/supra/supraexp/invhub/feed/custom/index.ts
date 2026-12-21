/**
 * InvHub feed custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const FEED_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.feed.chart", area: "feed", title: "Feed chart", kind: "custom", customKind: "chart" },
  { id: "invhub.feed.digest", area: "feed", title: "Feed digest", kind: "custom", customKind: "digest" },
  { id: "invhub.feed.kpi", area: "feed", title: "Feed KPI", kind: "custom", customKind: "kpi" },
];
