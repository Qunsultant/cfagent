/** #7827 item 1 — index projection of the one universe picker. */
import { UNIVERSE_DEFINITIONS } from "@supra/tap/seed-definitions";
import { picker, type PickerEntry } from "./types";

export const INDEXES: readonly PickerEntry[] = UNIVERSE_DEFINITIONS.filter(
  (d) => d.kind !== "sector",
).map((d, i) =>
  picker(
    "index",
    d.id,
    d.label ?? d.id,
    `Index definition via ${d.source}.`,
    `index:${d.source}`,
    i + 1,
  ),
);
