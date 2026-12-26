/** #7954 — reportFormat picker DERIVED from SupraReg seed definitions. */
import { REPORT_FORMAT_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const REPORT_FORMATS: readonly PickerEntry[] = REPORT_FORMAT_DEFINITIONS.map((d, i) =>
  picker("reportFormat", d.id, d.shortName, d.description, d.capability, i + 1),
);
