/** #7954 — channel picker DERIVED from SupraReg seed definitions. */
import { CHANNEL_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const CHANNELS: readonly PickerEntry[] = CHANNEL_DEFINITIONS.map((d, i) =>
  picker("channel", d.id, d.shortName, d.description, d.capability, i + 1),
);
