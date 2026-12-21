/**
 * InvHub futures custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const FUTURES_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.futures.chart", area: "futures", title: "Futures chart", kind: "custom", customKind: "chart" },
  { id: "invhub.futures.digest", area: "futures", title: "Futures digest", kind: "custom", customKind: "digest" },
  { id: "invhub.futures.kpi", area: "futures", title: "Futures KPI", kind: "custom", customKind: "kpi" },
];
