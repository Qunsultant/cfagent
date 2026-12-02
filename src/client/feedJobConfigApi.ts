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
 */
import { apiFetch } from "./apiFetch";

const BASE = "/api/data-providers/feed-jobs/config";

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

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as {
    error?: unknown;
  };
  return typeof body.error === "string" && body.error.length > 0
    ? body.error
    : `Feed-job config request failed (${response.status}).`;
}

export async function getFeedJobConfig(): Promise<FeedJobConfigView> {
  const response = await apiFetch(BASE);
  if (!response.ok) {
    throw new FeedJobConfigApiError(response.status, await readError(response));
  }
  return (await response.json()) as FeedJobConfigView;
}

export async function saveFeedJobConfig(
  values: Record<string, unknown>,
): Promise<FeedJobConfigView> {
  const response = await apiFetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ values }),
  });
  if (!response.ok) {
    throw new FeedJobConfigApiError(response.status, await readError(response));
  }
  return (await response.json()) as FeedJobConfigView;
}
