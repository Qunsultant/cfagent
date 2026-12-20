/**
 * InvHub planning custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const PLANNING_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.planning.chart", area: "planning", title: "Planning chart", kind: "custom", customKind: "chart" },
  { id: "invhub.planning.digest", area: "planning", title: "Planning digest", kind: "custom", customKind: "digest" },
  { id: "invhub.planning.kpi", area: "planning", title: "Planning KPI", kind: "custom", customKind: "kpi" },
];
