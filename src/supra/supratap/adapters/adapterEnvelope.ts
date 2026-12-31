/**
 * SupraTap adapter envelope (#8044) — shared Strategy/Decorator helpers
 * for provider AND broker data adapters: provenance tagging, fetch-outcome
 * tracking, and the capture-deps seam. Moved as-is from
 * src/trading/dataProviders/adapters.ts; every data adapter (E*TRADE broker
 * adapter here, siblings in their slices) consumes this one copy.
 */
import type { DataProvider, DataResult } from "../../../trading/dataProviders/contract";
import {
  trackFetchOutcome,
  type FetchOutcomeMeta,
  type FetchOutcomeRecorder,
} from "../../../trading/dataProviders/fetchOutcome";
import type {
  CaptureBlobEnv,
  CaptureBlobStorage,
  DataCaptureRecord,
  DataCaptureRetentionClass,
  RecordCaptureInput,
} from "../../../trading/dataProviders/captureStore";
import type { ProviderCaptureStore  } from "@supra/tap/data/ports/providerCapturePorts";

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
 * is created from the capture-deps seam by the adapter factories
 * unless a caller injects one — verifier probes inject the store
 * recorder directly, so a failed verify records fetch_failed rows
 * without a full capture wiring.
 */
export async function trackedFetch<T>(
  recorder: FetchOutcomeRecorder | undefined,
  meta: FetchOutcomeMeta,
  fetchFn: () => Promise<T>
): Promise<T> {
  return recorder ? trackFetchOutcome(recorder, meta, fetchFn) : fetchFn();
}

/**
 * Capture wiring for a data adapter (E1, issue #1133): the blob seam's
 * two halves plus the D1 capture port. Supplied by whoever constructs
 * the adapter in a context that owns storage; absent, the adapter is
 * the plain parity wrapper and captures nothing. Every adapter's
 * capture deps alias this shape, so the port threads uniformly.
 */
export interface AdapterCaptureDeps {
  blobStorage: CaptureBlobStorage;
  env: CaptureBlobEnv;
  retentionClass?: DataCaptureRetentionClass;
  /**
   * #7530 DO-exit: the D1 capture port is the only row path.
   * Required — capture deps without it are refused by name
   * (fail closed), never silently dropped.
   */
  capturePort: ProviderCaptureStore;
}

/** Named refusal: capture deps wired without the D1 capture port. */
export class FeedCaptureUnwiredError extends Error {
  readonly code = "FEED_CAPTURE_UNWIRED" as const;
  constructor() {
    super("FEED_CAPTURE_UNWIRED: capture deps have no D1 capture port (fail closed, #7530)");
    this.name = "FeedCaptureUnwiredError";
  }
}

/**
 * #2303: one capture write through the deps — the D1 capture port,
 * the only row path since the #7530 DO-exit. Same never-throws
 * contract as the shared flows in src/supra/supratap/ports/providerCapturePorts.ts.
 */
export async function recordCaptureViaDeps(
  capture: AdapterCaptureDeps,
  blobDeps: { storage: CaptureBlobStorage; env: CaptureBlobEnv },
  input: RecordCaptureInput
): Promise<DataCaptureRecord | null> {
  if (!capture.capturePort) {
    throw new FeedCaptureUnwiredError();
  }
  return capture.capturePort.recordCapture(blobDeps, input);
}

/** #2303: the outcome recorder for the deps — the D1 capture port's. */
export function outcomeRecorderForDeps(capture: AdapterCaptureDeps): FetchOutcomeRecorder {
  if (!capture.capturePort) {
    throw new FeedCaptureUnwiredError();
  }
  return capture.capturePort.createFetchOutcomeRecorder();
}
