/** @deprecated superseded-by: src/supra/supratap/core/feedSnapshotPayload.ts (#7665 residency slice 3; consumers import @supra/tap; zero callers of this path). Archived path-mirrored, content preserved. */
/**
 * Feed-snapshot job payload contract (leaf): descriptors only,
 * never snapshot bytes. Shared by the async-job payload union
 * (src/types.ts) and the feed snapshot job without pulling the
 * job/trading graph into either.
 */
import type { StrategyRequest } from "../trading/options/strategyRequest";

/**
 * The load-shape a snapshot was produced with. These are the
 * SnapshotParams fields that shape WHICH contracts passed the screen;
 * a generate-time request whose filters differ from the artifact's
 * load params must NOT silently run on it (see
 * resolveFeedSnapshotForSymbol's filter-match rule). maxQuoteAgeSeconds
 * is a load-time quote filter only — generate-time freshness is the
 * artifact's maxAgeSeconds staleness rule, a separate control.
 */
export interface FeedSnapshotLoadParams {
  symbol?: string;
  minDte?: number;
  maxDte?: number;
  minVolume?: number;
  minOpenInterest?: number;
  maxSpreadPct?: number;
  maxQuoteAgeSeconds?: number;
  contractLimit?: number;
  dataMode?: string;
  expirationDteBands?: unknown;
}

export interface FeedSnapshotJobPayload {
  userLogin: string;
  environment?: string;
  symbols: Array<{ symbol: string; loadParams?: FeedSnapshotLoadParams }>;
  /** When present, feed completion plans a generate stage running
   *  these requests against the fresh artifacts. */
  chainTo?: {
    requests: StrategyRequest[];
    emailTo?: string;
    slackChannel?: string;
    webhookUrl?: string;
  };
}

export interface FeedSnapshotJobResult {
  status: "completed" | "partial";
  artifacts: Array<{
    artifactId: string;
    symbol: string;
    asOf: string;
    dataSource: string;
    contractCount: number;
    loadParams: FeedSnapshotLoadParams;
  }>;
  failures: Array<{ symbol: string; error: string }>;
  chainTo?: FeedSnapshotJobPayload["chainTo"];
  reason?: string;
}
