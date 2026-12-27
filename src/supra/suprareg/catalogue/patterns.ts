/** #7827 item 1 — pattern picker DERIVED from SupraRes seed definitions. */
import { listFileDefinitions } from "@supra/res/client";
import { picker, type PickerEntry } from "./types";

export const PATTERNS: readonly PickerEntry[] = listFileDefinitions("pattern").map((d, i) =>
  picker(
    "pattern",
    d.id,
    d.name,
    `${d.kind} pattern definition (SupraRes assets).`,
    `pattern:${d.kind}`,
    i + 1,
    d.status === "active" ? "configured" : "registered",
  ),
);
