/**
 * InvHub goal-screen custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const GOAL_SCREEN_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.goal-screen.chart", area: "goal-screen", title: "Goal Screen chart", kind: "custom", customKind: "chart" },
  { id: "invhub.goal-screen.digest", area: "goal-screen", title: "Goal Screen digest", kind: "custom", customKind: "digest" },
  { id: "invhub.goal-screen.kpi", area: "goal-screen", title: "Goal Screen KPI", kind: "custom", customKind: "kpi" },
];
