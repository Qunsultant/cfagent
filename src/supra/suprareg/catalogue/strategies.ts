/** #7827 item 1 — strategy picker DERIVED from SupraRes seed definitions
 * (one strategy home; screener surface untouched). */
import { listFileDefinitions } from "@supra/res/client";
import { picker, type PickerEntry } from "./types";

export const STRATEGIES: readonly PickerEntry[] = listFileDefinitions("strategy").map((d, i) =>
  picker(
    "strategy",
    d.id,
    d.name,
    `${d.kind} strategy definition (SupraRes assets).`,
    `strategy:${d.kind}`,
    i + 1,
    d.status === "active" ? "configured" : "registered",
  ),
);
