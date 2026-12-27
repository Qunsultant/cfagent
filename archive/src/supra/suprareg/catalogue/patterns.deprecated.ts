// superseded-by: src/supra/suprareg/catalogue/patterns.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — pattern picker DERIVED from SupraRes seed definitions. */
import { listFileDefinitions } from "../../suprares/seeds/definitions";
import { picker, type PickerEntry } from "./types";

export const PATTERNS: readonly PickerEntry[] = listFileDefinitions("pattern")
  .map((d, i) => picker("pattern", d.id, d.name,
    `${d.kind} pattern definition (SupraRes assets).`, `pattern:${d.kind}`, i + 1,
    d.status === "active" ? "configured" : "registered"));
