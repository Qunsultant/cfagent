/**
 * InvHub risk custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const RISK_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.risk.chart", area: "risk", title: "Risk chart", kind: "custom", customKind: "chart" },
  { id: "invhub.risk.digest", area: "risk", title: "Risk digest", kind: "custom", customKind: "digest" },
  { id: "invhub.risk.kpi", area: "risk", title: "Risk KPI", kind: "custom", customKind: "kpi" },
];
