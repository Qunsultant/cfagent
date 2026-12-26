/**
 * #7827 item 1 — sector picker DERIVED from the sector slice of
 * the one universe definition list (SupraTap seeds, GICS code
 * order). The stored `sector-<slug>` spelling is the definition
 * id itself, never restated.
 */
import { picker, type PickerEntry } from "./types";
import { SECTOR_DEFINITIONS, type SectorSlug } from "@supra/tap/seed-definitions";

export type { SectorSlug };

export const SECTORS: readonly PickerEntry[] = SECTOR_DEFINITIONS.map((d, i) =>
  picker(
    "sector",
    d.id.replace(/^sector-/, ""),
    d.gicsName ?? d.pickerLabel,
    `GICS sector ${d.gicsName ?? d.pickerLabel}.`,
    "sector",
    i + 1,
  ),
);

/** Stored sector-list spelling (`sector-<slug>`), the definition id. */
export type SectorId = `sector-${SectorSlug}`;

/** All sector keys, in GICS code order. */
export const SECTOR_IDS: SectorId[] = SECTOR_DEFINITIONS.map((d) => d.id as SectorId);

/** Wikipedia GICS Sector cell value per sector key. */
export const SECTOR_GICS_NAME: Record<SectorId, string> = Object.fromEntries(
  SECTOR_DEFINITIONS.map((d) => [d.id, d.gicsName ?? d.pickerLabel]),
) as Record<SectorId, string>;
