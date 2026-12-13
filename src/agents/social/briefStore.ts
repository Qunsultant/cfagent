/**
 * #1077 Phase 5b slice 2 — the durable social brief store
 * contract. Issue #7385: the backing store is D1
 * (`social_briefs`, src/data/d1SocialAdapter.ts); this module
 * keeps the pure helpers and the port interface.
 *
 * The brief is the day's human- or NLQ-provided post content. It is
 * the ONLY content the social goal may publish: the executor never
 * invents text, and a missing brief means noBrief (the goal stays
 * due and retries next tick).
 *
 * Overwrite semantics: the most recent provision wins for that
 * date. A brief stored for a past date never affects past firings;
 * onCron reads only the firing date's brief.
 */

import { zonedDateParts } from "../../schedule";

/** NLQ query cap, shared with the NLQ webhook (server.ts): briefs longer than this are refused, not truncated. */
export const SOCIAL_BRIEF_MAX_CHARS = 4000;

export function briefKey(date: string): string {
  return `social-brief:${date}`;
}

/** YYYY-MM-DD with real month/day ranges. A key is just a namespaced string, so this guards junk, not existence. */
export function isBriefDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const month = Number(m[2]);
  const day = Number(m[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

/**
 * The brief date for a firing: the wall-clock date in the zone,
 * shifted by dayOffset (0 = the firing day, 1 = the next day — the
 * NLQ "for tomorrow" form). Pure; the executor and the NLQ planner
 * share this so plan-time and fire-time dates cannot disagree.
 */
export function resolveBriefDate(nowMs: number, timeZone: string, dayOffset: 0 | 1): string {
  const parts = zonedDateParts(nowMs, timeZone);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day) + dayOffset * 86400000);
  return shifted.toISOString().slice(0, 10);
}

export interface SocialBriefStore {
  /** The stored brief text, or null when absent, corrupt, or malformed-date. Transport failure throws. */
  getBrief(date: string): Promise<string | null>;
  /** Overwrites any existing brief for the date. Throws on a bad date, empty/whitespace text, over-long text, or transport failure. */
  putBrief(date: string, text: string): Promise<void>;
}

