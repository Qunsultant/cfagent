// superseded-by: src/supra/suprareg/catalogue/sectors.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — sector projection of the one universe definition
 * list (SupraTap seeds): the 11 GICS sectors in GICS code order.
 * #8016: the picker id is the sector slug; the stored `sector-<slug>`
 * spelling is the seed definition id itself, never restated. */
import { SECTOR_DEFINITIONS } from "../../supratap/seeds/universes";
import { picker, type PickerEntry } from "./types";

export const SECTORS: readonly PickerEntry[] = SECTOR_DEFINITIONS.map((d, i) =>
  picker("sector", d.id.replace(/^sector-/, ""), d.gicsName ?? d.id,
    `GICS sector ${d.gicsName}.`, "sector", i + 1),
);

export type SectorSlug = (typeof SECTORS)[number]["id"];

/** Stored sector-list spelling (`sector-<slug>`), the seed id. */
export type SectorId = `sector-${SectorSlug}`;

/** All sector keys, in GICS code order. */
export const SECTOR_IDS: SectorId[] = SECTOR_DEFINITIONS.map(
  (d) => d.id as SectorId,
);

/** Wikipedia GICS Sector cell value per sector key. */
export const SECTOR_GICS_NAME: Record<SectorId, string> = Object.fromEntries(
  SECTOR_DEFINITIONS.map((d) => [d.id, d.gicsName]),
) as Record<SectorId, string>;
