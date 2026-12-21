/**
 * InvHub market-screen custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const MARKET_SCREEN_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.market-screen.chart", area: "market-screen", title: "Market Screen chart", kind: "custom", customKind: "chart" },
  { id: "invhub.market-screen.digest", area: "market-screen", title: "Market Screen digest", kind: "custom", customKind: "digest" },
  { id: "invhub.market-screen.kpi", area: "market-screen", title: "Market Screen KPI", kind: "custom", customKind: "kpi" },
];
