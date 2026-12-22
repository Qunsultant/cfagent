/** #7954 — horizon picker DERIVED from SupraReg seed definitions. */
import { HORIZON_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const HORIZONS: readonly PickerEntry[] = HORIZON_DEFINITIONS.map((d, i) =>
  picker("horizon", d.id, d.shortName, d.description, d.capability, i + 1),
);
