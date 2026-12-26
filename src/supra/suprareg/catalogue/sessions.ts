/** #7954 — session picker DERIVED from SupraReg seed definitions. */
import { SESSION_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const SESSIONS: readonly PickerEntry[] = SESSION_DEFINITIONS.map((d, i) =>
  picker("session", d.id, d.shortName, d.description, d.capability, i + 1),
);
