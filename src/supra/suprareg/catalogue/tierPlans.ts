/** #7954 — tierPlan picker DERIVED from SupraSub seed definitions. */
import { TIER_PLAN_DEFINITIONS } from "../../suprasub/seeds/tierPlans";
import { picker, type PickerEntry } from "./types";

export const TIER_PLANS: readonly PickerEntry[] = TIER_PLAN_DEFINITIONS.map((d, i) =>
  picker("tierPlan", d.id, d.shortName, d.description, d.capability, i + 1),
);
