/**
 * InvHub opphunt custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const OPPHUNT_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.opphunt.chart", area: "opphunt", title: "Opportunity Hunt chart", kind: "custom", customKind: "chart" },
  { id: "invhub.opphunt.digest", area: "opphunt", title: "Opportunity Hunt digest", kind: "custom", customKind: "digest" },
  { id: "invhub.opphunt.kpi", area: "opphunt", title: "Opportunity Hunt KPI", kind: "custom", customKind: "kpi" },
];
