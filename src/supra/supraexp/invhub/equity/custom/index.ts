/**
 * InvHub equity custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const EQUITY_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.equity.chart", area: "equity", title: "Price chart", kind: "custom", customKind: "chart" },
  { id: "invhub.equity.digest", area: "equity", title: "Morning digest", kind: "custom", customKind: "digest" },
  { id: "invhub.equity.kpi", area: "equity", title: "KPI cards", kind: "custom", customKind: "kpi" },
];
