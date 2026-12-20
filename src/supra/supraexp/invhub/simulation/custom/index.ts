/**
 * InvHub simulation custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const SIMULATION_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.simulation.chart", area: "simulation", title: "Simulation chart", kind: "custom", customKind: "chart" },
  { id: "invhub.simulation.digest", area: "simulation", title: "Simulation digest", kind: "custom", customKind: "digest" },
  { id: "invhub.simulation.kpi", area: "simulation", title: "Simulation KPI", kind: "custom", customKind: "kpi" },
];
