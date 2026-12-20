/**
 * InvHub commodities custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const COMMODITIES_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.commodities.chart", area: "commodities", title: "Commodities chart", kind: "custom", customKind: "chart" },
  { id: "invhub.commodities.digest", area: "commodities", title: "Commodities digest", kind: "custom", customKind: "digest" },
  { id: "invhub.commodities.kpi", area: "commodities", title: "Commodities KPI", kind: "custom", customKind: "kpi" },
];
