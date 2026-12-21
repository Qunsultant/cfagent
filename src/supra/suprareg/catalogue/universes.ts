/** #7827 item 1 — ONE universe picker (indices + sectors together,
 * kind/source in capability metadata) DERIVED from SupraTap seed definitions. */
import { ALL_UNIVERSES_SHARD_PLAN, UNIVERSE_DEFINITIONS } from "../../supratap/seeds/universes";
import { picker, type PickerEntry } from "./types";

export const UNIVERSES: readonly PickerEntry[] = [
  ...UNIVERSE_DEFINITIONS.map((d, i) =>
    picker("universe", d.id, d.label ?? d.id,
      `${d.kind} universe via ${d.source}; run input, never baked into a job definition.`,
      `${d.kind}:${d.source}`, i + 1)),
  // #7838: the screener door's ALL shard plan is a catalogue
  // universe entry (auto-sharded), though it is not itself a
  // universe definition above.
  ...[ALL_UNIVERSES_SHARD_PLAN].map((plan) =>
    picker("universe", plan.toLowerCase(), "All universes", "Auto-sharded into parallel per-universe runs.", "screenUniverse", UNIVERSE_DEFINITIONS.length + 1)),
];
