/**
 * InvHub capital custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const CAPITAL_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.capital.chart", area: "capital", title: "Capital chart", kind: "custom", customKind: "chart" },
  { id: "invhub.capital.digest", area: "capital", title: "Capital digest", kind: "custom", customKind: "digest" },
  { id: "invhub.capital.kpi", area: "capital", title: "Capital KPI", kind: "custom", customKind: "kpi" },
];
