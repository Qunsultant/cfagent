/**
 * SupraTap provider envelope (#8044) — shared Strategy/Decorator helpers
 * for data-provider adapters: provenance tagging + fetch-outcome tracking.
 * Moved as-is from src/trading/dataProviders/adapters.ts; every provider
 * adapter (etrade here, siblings in their slices) consumes this one copy.
 */
import type { DataProvider, DataResult } from "../../../../trading/dataProviders/contract";
import {
  trackFetchOutcome,
  type FetchOutcomeMeta,
  type FetchOutcomeRecorder,
} from "../../../../trading/dataProviders/fetchOutcome";

/** Tag a wrapped result with its provenance envelope (payload by reference). */
export function tag<T>(
  providerId: DataProvider["id"],
  capability: DataProvider["capabilities"][number],
  result: T
): DataResult<T> {
  return { providerId, capability, result };
}

/**
 * E7 (issue #1248): run one fetch through the outcome decorator
 * when a recorder is wired, or plainly when none is. The recorder
 * is created from the capture-deps seam (capture.sql) by the
 * adapter factories unless a caller injects one — verifier probes
 * inject the store recorder directly, so a failed verify records
 * fetch_failed rows without a full capture wiring.
 */
export async function trackedFetch<T>(
  recorder: FetchOutcomeRecorder | undefined,
  meta: FetchOutcomeMeta,
  fetchFn: () => Promise<T>
): Promise<T> {
  return recorder ? trackFetchOutcome(recorder, meta, fetchFn) : fetchFn();
}

