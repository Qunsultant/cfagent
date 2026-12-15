/** Issue #7743 — catalogue: sector picker. */
import { picker, type PickerEntry } from "./types";

export const SECTORS: readonly PickerEntry[] = [
  picker("sector", "communication-services", "communication-services", "Sector communication-services.", "sector", 1),
  picker("sector", "consumer-discretionary", "consumer-discretionary", "Sector consumer-discretionary.", "sector", 2),
  picker("sector", "consumer-staples", "consumer-staples", "Sector consumer-staples.", "sector", 3),
  picker("sector", "energy", "energy", "Sector energy.", "sector", 4),
  picker("sector", "financials", "financials", "Sector financials.", "sector", 5),
  picker("sector", "health-care", "health-care", "Sector health-care.", "sector", 6),
  picker("sector", "industrials", "industrials", "Sector industrials.", "sector", 7),
  picker("sector", "information-technology", "information-technology", "Sector information-technology.", "sector", 8),
  picker("sector", "materials", "materials", "Sector materials.", "sector", 9),
  picker("sector", "real-estate", "real-estate", "Sector real-estate.", "sector", 10),
  picker("sector", "utilities", "utilities", "Sector utilities.", "sector", 11),
];
