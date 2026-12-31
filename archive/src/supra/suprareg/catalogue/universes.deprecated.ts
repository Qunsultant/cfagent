// superseded-by: src/supra/suprareg/catalogue/universes.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — ONE universe picker (indices + sectors together,
 * kind/source in capability metadata) DERIVED from SupraTap seed
 * definitions, plus the ALL shard plan entry (#7838: the screener
 * gateway's ALL shard plan is a catalogue universe entry, though it is
 * not itself a universe definition). #8016: the screener subset
 * (SCREENER_UNIVERSES) is the same derivation filtered to the
 * screener family — never a second list. */
import {
  ALL_UNIVERSES_SHARD_PLAN,
  SCREENER_UNIVERSE_DEFINITIONS,
  UNIVERSE_DEFINITIONS,
} from "../../supratap/seeds/universes";
import { picker, type PickerEntry } from "./types";

export const UNIVERSES: readonly PickerEntry[] = [
  ...UNIVERSE_DEFINITIONS.map((d, i) =>
    picker("universe", d.id, d.pickerLabel,
      d.description ?? `${d.kind} universe via ${d.source}; run input, never baked into a job definition.`,
      `${d.kind}:${d.source}`, i + 1)),
  picker("universe", ALL_UNIVERSES_SHARD_PLAN.toLowerCase(), "All universes",
    "Auto-sharded into parallel per-universe runs", "screener:shard-plan",
    UNIVERSE_DEFINITIONS.length + 1),
];

/** Screener-resolvable universes + the ALL shard plan, canonical order. */
export const SCREENER_UNIVERSES: readonly PickerEntry[] = [
  ...SCREENER_UNIVERSE_DEFINITIONS.map((d, i) =>
    picker("universe", d.id, d.pickerLabel, d.description ?? "",
      "screenUniverse", i + 1)),
  picker("universe", ALL_UNIVERSES_SHARD_PLAN.toLowerCase(), "All universes",
    "Auto-sharded into parallel per-universe runs", "screenUniverse",
    SCREENER_UNIVERSE_DEFINITIONS.length + 1),
];

export type UniverseSlug = (typeof SCREENER_UNIVERSES)[number]["id"];
