/**
 * Screener universe registry (issue #270).
 *
 * Universes are selectors over the live listings directory, never stored
 * ticker arrays. The exact selected listing snapshot is then passed into
 * quote acquisition once for each run.
 *
 * The listings directory is not market data (just "which symbols exist"),
 * so using it for universe membership is consistent with the E*TRADE-only
 * quote policy (#261). All prices/quotes come from E*TRADE (+ Yahoo history).
 */

import {
  SCREENER_UNIVERSES as CATALOGUE_UNIVERSES,
  type UniverseSlug,
} from "../supra/suprareg/catalogue/universes";
import type { NasdaqStockListing } from "@supra/tap";
import { DEFAULT_SCREENER_CONFIG, type ScreenerConfig } from "./screenerConfig";

/**
 * Issue #8016 — the universe definition (id, name, description) lives
 * once in the SupraReg catalogue; this registry derives its table
 * from it and keeps only the selector/shard logic, which is unique
 * code that consumes the catalogue ids. The historical upper-case
 * spelling is the case fold of the catalogue id.
 */
export type UniverseId = Uppercase<UniverseSlug>;

export interface UniverseDef {
  id: UniverseId;
  name: string;
  description: string;
  /** Default max symbols to quote (E*TRADE load control). */
  defaultMaxSymbols: number;
  /** Shardable: included when user selects ALL. */
  shardable: boolean;
}

function buildUniverses(): Record<UniverseId, UniverseDef> {
  const caps = DEFAULT_SCREENER_CONFIG.universes.defaultMaxSymbols;
  return Object.fromEntries(
    CATALOGUE_UNIVERSES.map((entry) => {
      const id = entry.id.toUpperCase() as UniverseId;
      return [
        id,
        {
          id,
          name: entry.shortName,
          description: entry.description,
          defaultMaxSymbols: caps[id],
          // ALL is a shard plan over the other universes, not shardable itself.
          shardable: entry.id !== "all",
        },
      ];
    }),
  ) as Record<UniverseId, UniverseDef>;
}

export const UNIVERSES: Record<UniverseId, UniverseDef> = buildUniverses();

/**
 * Issue #6032 — the accepted set for a single OODA run: the screener
 * universes a run can actually resolve. `ALL` is NOT here: it is a
 * shard plan ("auto-sharded into parallel per-universe runs"), not a
 * universe a single run can resolve, so selecting it would yield zero
 * symbols. One set, read by the config validator, the provider and the
 * settings API — never re-listed per surface.
 */
export const RESEARCH_UNIVERSE_IDS: readonly UniverseId[] = (
  Object.keys(UNIVERSES) as UniverseId[]
).filter((id) => id !== "ALL");

/** The accepted universe ids, in registry order (the refusal names these). */
export function researchUniverseIds(): UniverseId[] {
  return [...RESEARCH_UNIVERSE_IDS];
}

/** Narrowing guard over the accepted set (a string from stored config). */
export function isResearchUniverseId(value: unknown): value is UniverseId {
  return typeof value === "string" && (RESEARCH_UNIVERSE_IDS as readonly string[]).includes(value);
}

/**
 * Issue #6032 — normalise a stored/requested id (trim + upper-case) and
 * return it only when it is in the accepted set. `null` is the refusal
 * signal: no caller resolves a universe it cannot name.
 */
export function normalizeResearchUniverseId(raw: string | null | undefined): UniverseId | null {
  if (raw == null) return null;
  const normalized = raw.trim().toUpperCase();
  return isResearchUniverseId(normalized) ? normalized : null;
}

/** Code the run record and the report carry for an unresolvable universe. */
export const RESEARCH_UNIVERSE_UNKNOWN_CODE = "research_universe_unknown";

/**
 * Issue #6032 — a named refusal for a universe that cannot be resolved for
 * a single run. Carries the offending id and the accepted set so every
 * surface (route, report, log) can say what was wrong and what is allowed.
 */
export class ResearchUniverseRefusal extends Error {
  readonly code = RESEARCH_UNIVERSE_UNKNOWN_CODE;
  constructor(
    readonly universe: string,
    readonly accepted: readonly string[],
    reason?: string,
  ) {
    super(
      `[${RESEARCH_UNIVERSE_UNKNOWN_CODE}] "${universe}" is not a research universe` +
        (reason ? ` (${reason})` : "") +
        `. Accepted: ${accepted.join(", ")}.`,
    );
    this.name = "ResearchUniverseRefusal";
  }
}

/** True when `error` is a universe refusal (the pipeline narrows with this). */
export function isResearchUniverseRefusal(error: unknown): error is ResearchUniverseRefusal {
  return error instanceof ResearchUniverseRefusal;
}

export function shardableUniverses(): UniverseId[] {
  return (Object.keys(UNIVERSES) as UniverseId[]).filter((id) => UNIVERSES[id].shardable);
}

/**
 * Issue #2867 (Phase 2 Slice 7 under #2764) — the one shard policy,
 * shared by the REST broker, the NLQ chat-screen command builder,
 * the mesh door's command builder, and the job-definition param
 * derivation: universe "ALL" fans out to every shardable universe,
 * any other universe is its own single shard. Lives with the
 * universe registry (leaf) so seed/param consumers derive shards
 * without importing the execution broker graph.
 */
export function shardsForUniverse(universe: string): Array<{ shardId: string; universe: string }> {
  return universe === "ALL"
    ? shardableUniverses().map((u) => ({ shardId: u, universe: u }))
    : [{ shardId: universe, universe }];
}

function byMarketCapDesc(a: NasdaqStockListing, b: NasdaqStockListing): number {
  return (b.marketCap ?? 0) - (a.marketCap ?? 0);
}

function isEtfListing(l: NasdaqStockListing): boolean {
  const name = `${l.companyName} ${l.symbol}`.toUpperCase();
  return (
    name.includes("ETF") ||
    l.etf?.toUpperCase() === "Y" ||
    name.includes("ULTRA") ||
    name.includes("DIREXION") ||
    name.includes("PROSHARES")
  );
}

function isLeveragedEtfListing(l: NasdaqStockListing): boolean {
  if (!isEtfListing(l)) return false;
  const metadata = `${l.companyName} ${l.industry || ""} ${l.sector || ""}`;
  return /\b(?:1\.5|2|3|4|5|-1|-2|-3)x\b|\bleveraged?\b|\bultra(?:pro)?\b|\binverse\b|\bdaily\s+(?:bull|bear)\b/i.test(
    metadata,
  );
}

/**
 * Resolve a universe to its symbol listings. Pure selector over the
 * listings directory — no market data involved.
 */
export function resolveUniverse(
  id: UniverseId,
  allListings: NasdaqStockListing[],
  config: ScreenerConfig = DEFAULT_SCREENER_CONFIG,
): NasdaqStockListing[] {
  const u = config.universes;
  const sorted = [...allListings].sort(byMarketCapDesc);
  switch (id) {
    case "NASDAQ100":
      return sorted
        .filter((l) => String(l.exchange || "").toUpperCase() === "NASDAQ")
        .slice(0, u.nasdaq100Size);
    case "SP100":
      return sorted.slice(0, u.sp100Size);
    case "SP500":
      return sorted.slice(0, u.sp500Size);
    case "RUSSELL2000":
      return sorted.slice(u.russell2000Start, u.russell2000End);
    case "ETF":
      return allListings.filter(isEtfListing);
    case "LEV_ETF": {
      return allListings.filter(isLeveragedEtfListing);
    }
    case "ALL":
      // Issue #6032 — "ALL" is a shard plan (per-universe runs), not a
      // universe a single run can resolve. Returning [] published an empty
      // run that looked like a genuine zero-qualification night.
      throw new ResearchUniverseRefusal(
        "ALL",
        RESEARCH_UNIVERSE_IDS,
        "a shard plan is not resolvable for a single run",
      );
    default:
      // Issue #5516: the configured default is a string until it reaches the
      // registry (defaultUniverseId is registry-free by design), so the one
      // place that indexes UNIVERSES is also the one place that refuses an id
      // it does not hold.
      throw new ResearchUniverseRefusal(String(id), RESEARCH_UNIVERSE_IDS);
  }
}
