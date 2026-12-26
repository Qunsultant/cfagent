/** #7954 — assetType picker DERIVED from SupraReg seed definitions. */
import { ASSET_TYPE_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const ASSET_TYPES: readonly PickerEntry[] = ASSET_TYPE_DEFINITIONS.map((d, i) =>
  picker("assetType", d.id, d.shortName, d.description, d.capability, i + 1),
);
