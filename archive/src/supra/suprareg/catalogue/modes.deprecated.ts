// superseded-by: src/supra/suprareg/catalogue/modes.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7954 — mode picker DERIVED from SupraReg seed definitions.
 * #8016: the typed mode axes (broker / screener-data / screen modes)
 * are defined once in the same seed home (../seeds/pickers.ts) and
 * derived here; every consumer derives from these lists. */
import {
  BROKER_MODE_DEFINITIONS,
  MODE_DEFINITIONS,
  SCREENER_DATA_MODE_DEFINITIONS,
  SCREEN_MODE_DEFINITIONS,
  type ModeSeedDefinition,
} from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const MODES: readonly PickerEntry[] = MODE_DEFINITIONS.map((d, i) =>
  picker("mode", d.id, d.shortName, d.description, d.capability, i + 1),
);

export interface ModeEntry {
  id: string;
  label: string;
  description: string;
}

const modeEntries = <const D extends readonly ModeSeedDefinition[]>(defs: D) =>
  defs.map((d) => ({ id: d.id, label: d.label, description: d.description })) as unknown as {
    readonly [K in keyof D]: { id: D[K]["id"]; label: string; description: string };
  };

/** Broker account modes a job may select (the vocabulary `mode` axis). */
export const BROKER_MODES = modeEntries(BROKER_MODE_DEFINITIONS);
export type BrokerModeId = (typeof BROKER_MODES)[number]["id"];

/** Screener data modes: which data/broker combination a screen run uses. */
export const SCREENER_DATA_MODES = modeEntries(SCREENER_DATA_MODE_DEFINITIONS);
export type ScreenerDataModeId = (typeof SCREENER_DATA_MODES)[number]["id"];

/** Screen execution modes. */
export const SCREEN_MODES = modeEntries(SCREEN_MODE_DEFINITIONS);
export type ScreenModeId = (typeof SCREEN_MODES)[number]["id"];
