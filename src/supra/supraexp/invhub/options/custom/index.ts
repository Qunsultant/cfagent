/**
 * InvHub options custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const OPTIONS_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.options.chart", area: "options", title: "Options chart", kind: "custom", customKind: "chart" },
  { id: "invhub.options.digest", area: "options", title: "Options digest", kind: "custom", customKind: "digest" },
  { id: "invhub.options.kpi", area: "options", title: "Options KPI", kind: "custom", customKind: "kpi" },
];
