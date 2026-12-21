/**
 * InvHub etf custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const ETF_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.etf.chart", area: "etf", title: "ETF chart", kind: "custom", customKind: "chart" },
  { id: "invhub.etf.digest", area: "etf", title: "ETF digest", kind: "custom", customKind: "digest" },
  { id: "invhub.etf.kpi", area: "etf", title: "ETF KPI", kind: "custom", customKind: "kpi" },
];
