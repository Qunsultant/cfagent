/** #7954 — accountType picker DERIVED from SupraReg seed definitions. */
import { ACCOUNT_TYPE_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const ACCOUNT_TYPES: readonly PickerEntry[] = ACCOUNT_TYPE_DEFINITIONS.map((d, i) =>
  picker("accountType", d.id, d.shortName, d.description, d.capability, i + 1),
);
