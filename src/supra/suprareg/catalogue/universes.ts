/**
 * #7827 item 1 — universe picker DERIVED from the one universe
 * definition list (SupraTap seeds): indices, listings-derived
 * lists and sectors together in one picker, kind/source in the
 * capability metadata, plus the ALL shard-plan entry (a plan over
 * universes, not a universe). The trading screener registry reads
 * the screener subset (SCREENER_UNIVERSES); the historical
 * upper-case submitted spelling is the definition alias.
 */
import { picker, type PickerEntry } from "./types";
import {
  ALL_UNIVERSES_SHARD_PLAN,
  SCREENER_UNIVERSE_DEFINITIONS,
  UNIVERSE_DEFINITIONS,
  type ScreenerUniverseSlug,
} from "@supra/tap/seed-definitions";

const ALL_ENTRY: PickerEntry = picker(
  "universe",
  ALL_UNIVERSES_SHARD_PLAN.toLowerCase(),
  "All universes",
  "Auto-sharded into parallel per-universe runs",
  "universe:shard-plan",
  UNIVERSE_DEFINITIONS.length + 1,
);

export const UNIVERSES: readonly PickerEntry[] = [
  ...UNIVERSE_DEFINITIONS.map((d, i) =>
    picker(
      "universe",
      d.id,
      d.pickerLabel,
      d.description ?? `${d.kind} universe via ${d.source}.`,
      `universe:${d.kind}:${d.source}`,
      i + 1,
    ),
  ),
  ALL_ENTRY,
];

/** Screener-resolvable subset + ALL, in definition order. */
export const SCREENER_UNIVERSES: readonly PickerEntry[] = [
  ...SCREENER_UNIVERSE_DEFINITIONS.map((d) => UNIVERSES.find((u) => u.id === d.id)!),
  ALL_ENTRY,
];

export type UniverseSlug = ScreenerUniverseSlug;
