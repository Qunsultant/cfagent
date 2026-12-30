/** One-home extraction #7614: nlqPorts -> src/supra/supravia/core/copilotPorts (Facade/Adapter/Strategy seams preserved, deps injected). */
import type { NLQStockScreenRunResult } from "../../../agents/queryPorts";
import {
  listScheduledReports,
  resolveCanonicalReportBody,
  type ScheduledReportHit,
} from "../../../services/scheduledReports";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec";
import { CopilotPortsDeps } from "./copilotPortsPart1";
export function parseStoredScreenBody(text: string): StoredScreenBody | null {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.success !== "boolean" || typeof parsed.timestamp !== "string") return null;
    return {
      timestamp: parsed.timestamp,
      ...(typeof parsed.universe === "string" ? { universe: parsed.universe } : {}),
      ...(typeof parsed.sector === "string" ? { sector: parsed.sector } : {}),
      success: parsed.success,
      totalScanned: typeof parsed.totalScanned === "number" ? parsed.totalScanned : 0,
      matchedCount: typeof parsed.matchedCount === "number" ? parsed.matchedCount : 0,
      ...(typeof parsed.filterSummary === "string" ? { filterSummary: parsed.filterSummary } : {}),
      ...(typeof parsed.discoveryMessage === "string"
        ? { discoveryMessage: parsed.discoveryMessage }
        : {}),
      ...(typeof parsed.error === "string" ? { error: parsed.error } : {}),
      ...(typeof parsed.pdfKey === "string" ? { pdfKey: parsed.pdfKey } : {}),
      ...(Array.isArray(parsed.rejections)
        ? {
            rejections: parsed.rejections as Array<{
              symbol: string;
              reason: string;
            }>,
          }
        : {}),
      allStocks: Array.isArray(parsed.allStocks)
        ? (parsed.allStocks as NLQStockScreenRunResult["allStocks"])
        : [],
      opportunities: Array.isArray(parsed.opportunities)
        ? (parsed.opportunities as NLQStockScreenRunResult["opportunities"])
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * Read back the canonical screener reports stored at or
 * after the run started (the store seam keys created_at to
 * the run's own timestamp, which follows the workflow
 * start). User-scoped via listScheduledReports (#584
 * EP-003 strict filter when the login is known — it always
 * is here). Bodies stored out-of-line resolve through R2.
 */
export async function readStoredScreenBodies(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
  userLogin: string,
  startedAtIso: string,
): Promise<StoredScreenBody[]> {
  void execution;
  void universal;
  let hits: ScheduledReportHit[];
  try {
    hits = await listScheduledReports(deps.env, {
      userLogin,
      sourceFilter: "screener",
      limit: 100,
    });
  } catch {
    return [];
  }
  const bodies: StoredScreenBody[] = [];
  for (const hit of hits) {
    if (hit.createdAt < startedAtIso) continue;
    const text = await resolveCanonicalReportBody(deps.env, hit);
    if (!text) continue;
    const body = parseStoredScreenBody(text);
    if (body) bodies.push(body);
  }
  return bodies;
}

export function resultFromStoredBody(body: StoredScreenBody): NLQStockScreenRunResult {
  return {
    timestamp: body.timestamp,
    universe: body.universe ?? "",
    sector: body.sector ?? "",
    success: body.success,
    totalScanned: body.totalScanned,
    matchedCount: body.matchedCount,
    ...(body.filterSummary ? { filterSummary: body.filterSummary } : {}),
    discoveryMessage: body.discoveryMessage ?? "",
    ...(body.error ? { error: body.error } : {}),
    ...(body.pdfKey ? { pdfKey: body.pdfKey } : {}),
    ...(body.rejections ? { rejections: body.rejections } : {}),
    allStocks: body.allStocks,
    opportunities: body.opportunities,
  };
}

/** One stored canonical screener body, parsed (the read-back shape). */
export interface StoredScreenBody {
  timestamp: string;
  universe?: string;
  sector?: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  filterSummary?: string;
  discoveryMessage?: string;
  error?: string;
  pdfKey?: string;
  rejections?: Array<{ symbol: string; reason: string }>;
  allStocks: NLQStockScreenRunResult["allStocks"];
  opportunities: NLQStockScreenRunResult["opportunities"];
}
