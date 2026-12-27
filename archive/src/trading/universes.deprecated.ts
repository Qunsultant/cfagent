// superseded-by: src/trading/universes.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7956 — screener universe PROJECTION. Universes are defined once
 * in `src/supra/supratap/seeds/universes.ts` (22); this module
 * derives the screener family (the `screener` subset, submitted
 * under historical upper-case spellings) plus `ALL`, which is a
 * shard plan, not a universe. Selectors over the live listings
 * directory, never stored ticker arrays.
 */
import type { NasdaqStockListing } from "../services/nasdaqListings";
import {
  UNIVERSES as CATALOGUE_UNIVERSES,
  type UniverseSlug,
} from "../supra/suprareg/catalogue/universes";
import { DEFAULT_SCREENER_CONFIG, type ScreenerConfig } from "./screenerConfig";
import { SCREENER_UNIVERSE_DEFINITIONS, ALL_UNIVERSES_SHARD_PLAN } from "../supra/supratap/seeds/universes";

export { ALL_UNIVERSES_SHARD_PLAN };

export type UniverseId =
  | "NASDAQ100" | "SP100" | "SP500" | "RUSSELL2000" | "ETF" | "LEV_ETF" | "ALL";

export interface UniverseDef {
  id: UniverseId;
  name: string;
  description: string;
  defaultMaxSymbols: number;
  shardable: boolean;
}

function buildUniverses(): Record<UniverseId, UniverseDef> {
  const d = DEFAULT_SCREENER_CONFIG.universes.defaultMaxSymbols;
  const entries = SCREENER_UNIVERSE_DEFINITIONS.map((def) => {
    const id = def.alias as UniverseId;
    return [id, {
      id,
      name: def.pickerLabel,
      description: def.description ?? "",
      defaultMaxSymbols: d[id],
      shardable: true,
    }] as const;
  });
  return Object.fromEntries([
    ...entries,
    [ALL_UNIVERSES_SHARD_PLAN, {
      id: ALL_UNIVERSES_SHARD_PLAN,
      name: "All universes",
      description: "Auto-sharded into parallel per-universe runs",
      defaultMaxSymbols: d[ALL_UNIVERSES_SHARD_PLAN],
      shardable: false,
    }],
  ]) as Record<UniverseId, UniverseDef>;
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
  return (
    typeof value === "string" &&
    (RESEARCH_UNIVERSE_IDS as readonly string[]).includes(value)
  );
}

/**
 * Issue #6032 — normalise a stored/requested id (trim + upper-case) and
 * return it only when it is in the accepted set. `null` is the refusal
 * signal: no caller resolves a universe it cannot name.
 */
export function normalizeResearchUniverseId(
  raw: string | null | undefined,
): UniverseId | null {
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
  return (Object.keys(UNIVERSES) as UniverseId[]).filter(
    (id) => UNIVERSES[id].shardable
  );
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
  return /\b(?:1\.5|2|3|4|5|-1|-2|-3)x\b|\bleveraged?\b|\bultra(?:pro)?\b|\binverse\b|\bdaily\s+(?:bull|bear)\b/i.test(metadata);
}

/**
 * Resolve a universe to its symbol listings. Pure selector over the
 * listings directory — no market data involved.
 */
export function resolveUniverse(
  id: UniverseId,
  allListings: NasdaqStockListing[],
  config: ScreenerConfig = DEFAULT_SCREENER_CONFIG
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
