/**
 * InvHub bonds custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const BONDS_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.bonds.chart", area: "bonds", title: "Bonds chart", kind: "custom", customKind: "chart" },
  { id: "invhub.bonds.digest", area: "bonds", title: "Bonds digest", kind: "custom", customKind: "digest" },
  { id: "invhub.bonds.kpi", area: "bonds", title: "Bonds KPI", kind: "custom", customKind: "kpi" },
];
