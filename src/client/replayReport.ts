/**
 * Issue #2863 — client helper for report replay (POST /api/reports/replay).
 *
 * A replay is NOT a new run: the server returns the persisted report
 * with replay provenance (charged: false, liveFetch: false). The
 * x-user-login header is set by server.ts from the verified session,
 * so callers pass no identity here.
 */
import { platformApiClient } from "./v2/apiClient";
export interface ReplayResponse {
  ok: boolean;
  replay?: {
    kind: string;
    reportKind?: string;
    originalRunId?: string;
    generationId?: string;
    replayedAt?: string;
    matchedCount?: number;
    totalScanned?: number;
    partial?: boolean;
    partialReasons?: string[];
    artifacts?: { pdfKey?: string; xlsxKey?: string; csvKey?: string; reportUrl?: string };
    body?: unknown;
    /** Issue #2909 (G2): the pinned pattern, object form or legacy string form. */
    patternRef?: string | { patternId: string; version: string };
    presetRef?: string | { presetId: string; resolvedAt?: string };
    patternQualifications?: string[];
  };
  error?: string;
}

export async function replayReport(args: {
  reportId?: string;
  runId?: string;
  symbol?: string;
}): Promise<ReplayResponse> {
  // Issue #7387: no CSRF header is attached — Hono's built-in csrf
  // middleware (origin-based) is the one mechanism.
  const { data, error, response } = await platformApiClient.POST("/api/reports/replay", { body: args });
  const body = (response.ok ? data : error) as { replay?: unknown; error?: string } | undefined;
  if (!response.ok) {
    return { ok: false, error: body?.error || `Replay failed (HTTP ${response.status}).` };
  }
  return { ok: true, replay: body?.replay as unknown as ReplayResponse["replay"] };
}

/** One-line human summary for a replay envelope, for Notices. */
export function replaySummary(replay: NonNullable<ReplayResponse["replay"]>): string {
  if (replay.reportKind === "research") {
    return `Replayed stored research report for run ${replay.originalRunId ?? "unknown"} — no live re-fetch, no re-charge.`;
  }
  const counts =
    typeof replay.matchedCount === "number" && typeof replay.totalScanned === "number"
      ? `${replay.matchedCount} matched of ${replay.totalScanned} scanned`
      : "rows reproduced from persisted data";
  const pattern =
    typeof replay.patternRef === "string"
      ? ` Pattern ${replay.patternRef}.`
      : replay.patternRef
        ? ` Pattern ${replay.patternRef.patternId} (v${replay.patternRef.version}) pinned.`
        : "";
  return `Replayed report from run ${replay.originalRunId ?? "unknown"} — ${counts}.${pattern} No live re-fetch, no re-charge.`;
}
