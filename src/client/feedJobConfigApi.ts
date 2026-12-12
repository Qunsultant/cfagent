/**
 * Issue #6799 — feed-job config client over the EXISTING
 * data-providers route (GET/POST /api/data-providers/feed-jobs/config).
 * No new server route. The browser calls /api/... with the session
 * cookie; the server is the authority on whether the viewer is a
 * store operator (GET/POST are operator-only server-side — the UI
 * is never the access control, only the affordance).
 *
 * The GET response carries the effective config view (each entry
 * `{ value, source }`, source = "env" | "d1" | "file") plus the
 * registered jobs with their effective cadence/stale values and
 * sources. POST writes only the values the caller passes; the
 * server validates each entry fail-closed (400 naming the key).
 *
 * Issue #7523 — both calls go through `createPlatformApiClient`
 * (typed over the generated OpenAPI spec); the `ApiFailure` is
 * translated into `FeedJobConfigApiError` so callers keep the
 * status + server message contract.
 */
import { apiTyped, type ApiFailure } from "./jobsApi";
import { platformApiClient } from "./v2/apiClient";

export type FeedJobConfigSource = "env" | "d1" | "file";

export interface FeedJobConfigEntry {
  value: unknown;
  source: FeedJobConfigSource;
}

export interface FeedJobConfigJobView {
  id: string;
  sourceId: string;
  dataset: string;
  cadenceMinutes: number;
  staleAfterMinutes: number;
  cadenceSource: FeedJobConfigSource;
  staleSource: FeedJobConfigSource;
  /** #7416 — per-job options-chains shard count + its source. */
  optionsChainsShards: number;
  optionsChainsShardsSource: FeedJobConfigSource;
}

export interface FeedJobConfigView {
  config: Record<string, FeedJobConfigEntry>;
  jobs: FeedJobConfigJobView[];
}

export class FeedJobConfigApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "FeedJobConfigApiError";
    this.status = status;
  }
}

/**
 * Normalize the generated spec's config view into `FeedJobConfigView`:
 * the spec type carries the response schema's catchall (`value` reads
 * optional there), so the view is built field-by-field rather than
 * cast — a missing `value`/`source` never reaches a renderer.
 */
function toFeedJobConfigView(data: unknown): FeedJobConfigView {
  const raw = (data ?? {}) as {
    config?: Record<string, { value?: unknown; source?: string }>;
    jobs?: Array<Record<string, unknown>>;
  };
  const config: Record<string, FeedJobConfigEntry> = {};
  for (const [key, entry] of Object.entries(raw.config ?? {})) {
    const source = entry?.source;
    config[key] = {
      value: entry?.value,
      source: source === "env" || source === "d1" || source === "file" ? source : "file",
    };
  }
  const jobs: FeedJobConfigJobView[] = (raw.jobs ?? []).map((j) => ({
    id: String(j.id ?? ""),
    sourceId: String(j.sourceId ?? ""),
    dataset: String(j.dataset ?? ""),
    cadenceMinutes: Number(j.cadenceMinutes ?? 0),
    staleAfterMinutes: Number(j.staleAfterMinutes ?? 0),
    cadenceSource: (j.cadenceSource === "env" || j.cadenceSource === "d1" ? j.cadenceSource : "file") as FeedJobConfigSource,
    staleSource: (j.staleSource === "env" || j.staleSource === "d1" ? j.staleSource : "file") as FeedJobConfigSource,
    optionsChainsShards: Number(j.optionsChainsShards ?? 0),
    optionsChainsShardsSource: (j.optionsChainsShardsSource === "env" || j.optionsChainsShardsSource === "d1" ? j.optionsChainsShardsSource : "file") as FeedJobConfigSource,
  }));
  return { config, jobs };
}

export async function getFeedJobConfig(): Promise<FeedJobConfigView> {
  try {
    const data = await apiTyped(
      platformApiClient.GET("/api/data-providers/feed-jobs/config", {}),
    );
    return toFeedJobConfigView(data);
  } catch (err) {
    const failure = err as ApiFailure;
    throw new FeedJobConfigApiError(
      failure.status ?? 500,
      failure.message || "Feed-job config request failed.",
    );
  }
}

export async function saveFeedJobConfig(
  values: Record<string, unknown>,
): Promise<FeedJobConfigView> {
  try {
    const data = await apiTyped(
      platformApiClient.POST("/api/data-providers/feed-jobs/config", {
        body: { values },
      }),
    );
    return toFeedJobConfigView(data);
  } catch (err) {
    const failure = err as ApiFailure;
    throw new FeedJobConfigApiError(
      failure.status ?? 500,
      failure.message || "Feed-job config request failed.",
    );
  }
}
