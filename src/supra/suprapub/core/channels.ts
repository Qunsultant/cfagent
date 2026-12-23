/**
 * SupraPub channel registry (#7579 slice 2): the complete list of
 * channels SupraPub delivers on, stated once. A new channel registers
 * here and as an adapter behind the transport port (SW-60); an unknown
 * channel is refused by name, never silently dropped.
 */

/** The channels SupraPub delivers on. A new channel registers here. */
export type SupraPubChannel = "slack" | "email" | "webhook" | "social";

export const SUPRAPUB_CHANNELS: readonly SupraPubChannel[] = [
  "slack",
  "email",
  "webhook",
  "social",
] as const;

export function isSupraPubChannel(value: string): value is SupraPubChannel {
  return (SUPRAPUB_CHANNELS as readonly string[]).includes(value);
}
