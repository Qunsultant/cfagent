// superseded-by: src/supra/suprareg/catalogue/indexes.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — index projection of the one universe picker. */
import { UNIVERSE_DEFINITIONS } from "../../supratap/seeds/universes";
import { picker, type PickerEntry } from "./types";

export const INDEXES: readonly PickerEntry[] = UNIVERSE_DEFINITIONS
  .filter((d) => d.kind !== "sector")
  .map((d, i) => picker("index", d.id, d.label ?? d.id,
    `Index definition via ${d.source}.`, `index:${d.source}`, i + 1));
