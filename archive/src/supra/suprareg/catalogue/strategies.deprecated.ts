// superseded-by: src/supra/suprareg/catalogue/strategies.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — strategy picker DERIVED from SupraRes seed definitions
 * (one strategy home; screener surface untouched). */
import { listFileDefinitions } from "../../suprares/seeds/definitions";
import { picker, type PickerEntry } from "./types";

export const STRATEGIES: readonly PickerEntry[] = listFileDefinitions("strategy")
  .map((d, i) => picker("strategy", d.id, d.name,
    `${d.kind} strategy definition (SupraRes assets).`, `strategy:${d.kind}`, i + 1,
    d.status === "active" ? "configured" : "registered"));
