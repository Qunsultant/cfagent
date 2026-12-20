/**
 * InvHub trading custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const TRADING_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.trading.chart", area: "trading", title: "Trading chart", kind: "custom", customKind: "chart" },
  { id: "invhub.trading.digest", area: "trading", title: "Trading digest", kind: "custom", customKind: "digest" },
  { id: "invhub.trading.kpi", area: "trading", title: "Trading KPI", kind: "custom", customKind: "kpi" },
];
