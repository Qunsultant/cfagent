/** #7954 — mode picker + typed mode axes DERIVED from SupraReg seed definitions. */
import { picker, type PickerEntry } from "./types";
import {
  BROKER_MODE_DEFINITIONS,
  MODE_DEFINITIONS,
  SCREEN_MODE_DEFINITIONS,
  SCREENER_DATA_MODE_DEFINITIONS,
} from "../seeds/pickers";

export const MODES: readonly PickerEntry[] = MODE_DEFINITIONS.map((d, i) =>
  picker("mode", d.id, d.shortName, d.description, d.capability, i + 1),
);

/**
 * Issue #8016 — the typed mode axes. MODES above is the platform
 * mode-family picker; the axes below are the values a run actually
 * selects. Every consumer derives: the server vocabulary mode axis
 * (broker modes), the screener data-mode type/options and the
 * screen-mode enum.
 */
export interface ModeEntry {
  id: string;
  label: string;
  description: string;
}

/** Broker account modes a job may select (the vocabulary `mode` axis). */
export const BROKER_MODES = BROKER_MODE_DEFINITIONS;
export type BrokerModeId = (typeof BROKER_MODES)[number]["id"];

/** Screener data modes: which data/broker combination a screen run uses. */
export const SCREENER_DATA_MODES = SCREENER_DATA_MODE_DEFINITIONS;
export type ScreenerDataModeId = (typeof SCREENER_DATA_MODES)[number]["id"];

/** Screen execution modes. */
export const SCREEN_MODES = SCREEN_MODE_DEFINITIONS;
export type ScreenModeId = (typeof SCREEN_MODES)[number]["id"];
