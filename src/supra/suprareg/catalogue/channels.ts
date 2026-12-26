/** #7954 — channel picker DERIVED from SupraReg seed definitions. */
import { CHANNEL_DEFINITIONS } from "../seeds/pickers";
import { picker, type PickerEntry } from "./types";

export const CHANNELS: readonly PickerEntry[] = CHANNEL_DEFINITIONS.map((d, i) =>
  picker("channel", d.id, d.shortName, d.description, d.capability, i + 1),
);

/**
 * Deliver-job channel vocabulary (#7884/#7758): the channels a
 * deliver job may use, in recorded-default order. One definition
 * in the SupraReg catalogue — SupraSet `pub.deliverJob.channels`
 * validation/defaults and SupraPub deliverJobs both consume this
 * list; no local copy. `ux` is the platform's own surfaces by
 * verified read-back (distinct from the `ui` picker entry).
 */
export const DELIVER_CHANNEL_IDS = ["slack", "email", "webhook", "ux"] as const;
export type DeliverChannelId = (typeof DELIVER_CHANNEL_IDS)[number];
