/**
 * InvHub discovery custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const DISCOVERY_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.discovery.chart", area: "discovery", title: "Discovery chart", kind: "custom", customKind: "chart" },
  { id: "invhub.discovery.digest", area: "discovery", title: "Discovery digest", kind: "custom", customKind: "digest" },
  { id: "invhub.discovery.kpi", area: "discovery", title: "Discovery KPI", kind: "custom", customKind: "kpi" },
];
