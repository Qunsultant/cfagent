/**
 * InvHub sandbox custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const SANDBOX_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.sandbox.chart", area: "sandbox", title: "Sandbox chart", kind: "custom", customKind: "chart" },
  { id: "invhub.sandbox.digest", area: "sandbox", title: "Sandbox digest", kind: "custom", customKind: "digest" },
  { id: "invhub.sandbox.kpi", area: "sandbox", title: "Sandbox KPI", kind: "custom", customKind: "kpi" },
];
