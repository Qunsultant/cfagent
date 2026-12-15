/** Issue #7743 — catalogue: accountType picker. */
import { picker, type PickerEntry } from "./types";

export const ACCOUNT_TYPES: readonly PickerEntry[] = [
  picker("accountType", "margin", "margin", "Account type margin.", "account", 1),
  picker("accountType", "cash", "cash", "Account type cash.", "account", 2),
  picker("accountType", "retirement", "retirement", "Account type retirement.", "account", 3),
];
