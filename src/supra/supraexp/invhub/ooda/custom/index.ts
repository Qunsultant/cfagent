/**
 * InvHub ooda custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const OODA_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.ooda.chart", area: "ooda", title: "OODA chart", kind: "custom", customKind: "chart" },
  { id: "invhub.ooda.digest", area: "ooda", title: "OODA digest", kind: "custom", customKind: "digest" },
  { id: "invhub.ooda.kpi", area: "ooda", title: "OODA KPI", kind: "custom", customKind: "kpi" },
];
