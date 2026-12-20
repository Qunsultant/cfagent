/**
 * InvHub evaluation custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const EVALUATION_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.evaluation.chart", area: "evaluation", title: "Evaluation chart", kind: "custom", customKind: "chart" },
  { id: "invhub.evaluation.digest", area: "evaluation", title: "Evaluation digest", kind: "custom", customKind: "digest" },
  { id: "invhub.evaluation.kpi", area: "evaluation", title: "Evaluation KPI", kind: "custom", customKind: "kpi" },
];
