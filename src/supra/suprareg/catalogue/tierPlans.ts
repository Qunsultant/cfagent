/** Issue #7743 — catalogue: tierPlan picker. */
import { picker, type PickerEntry } from "./types";

export const TIER_PLANS: readonly PickerEntry[] = [
  picker("tierPlan", "free", "Free", "Free plan.", "plan", 1),
  picker("tierPlan", "pay-per-use", "PayPerUse", "Pay per use / credits.", "plan", 2),
  picker("tierPlan", "subscribed", "Subscribed", "Subscription plan.", "plan", 3),
];
