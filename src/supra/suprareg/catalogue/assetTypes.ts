/** Issue #7743 — catalogue: assetType picker. */
import { picker, type PickerEntry } from "./types";

export const ASSET_TYPES: readonly PickerEntry[] = [
  picker("assetType", "stock", "stock", "Asset type stock.", "asset", 1),
  picker("assetType", "options", "options", "Asset type options.", "asset", 2),
  picker("assetType", "futures", "futures", "Asset type futures.", "asset", 3),
  picker("assetType", "forex", "forex", "Asset type forex.", "asset", 4),
  picker("assetType", "crypto", "crypto", "Asset type crypto.", "asset", 5),
  picker("assetType", "bonds", "bonds", "Asset type bonds.", "asset", 6),
  picker("assetType", "commodities", "commodities", "Asset type commodities.", "asset", 7),
];
