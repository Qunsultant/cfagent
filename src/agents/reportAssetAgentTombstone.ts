/**
 * ReportAssetAgent binding tombstone (#7214).
 *
 * The REPORT_ASSET_AGENT Durable Object binding stays until a
 * separate owner decision removes it, and Wrangler requires the
 * bound class to be exported from the Worker entrypoint. This class
 * exists only so that binding resolves.
 *
 * Superseded by the SupraDoc engine for generation, the one
 * SupraDoc fetch for reads, and the D1 read projection for listing.
 * Nothing calls it: every door reads and generates through the
 * SupraDoc report-asset seam. It calls nothing: every method below
 * throws the coded deprecation error without touching storage, R2,
 * D1, the generation pipeline, or the network.
 */
import { PortThink } from "../actors/thinkAdapter";

const DEPRECATED_MESSAGE =
  "REPORT_ASSET_AGENT_DEPRECATED: ReportAssetAgent is retired; use the SupraDoc engine for generation, the one SupraDoc fetch for reads, and the D1 read projection for listing.";

function deprecated(): never {
  throw new Error(DEPRECATED_MESSAGE);
}

/**
 * Inert binding tombstone. The class name and PortThink base stay so
 * the existing REPORT_ASSET_AGENT binding and migration history keep
 * resolving; the RPC surface is deliberately unusable.
 */
export class ReportAssetAgent extends PortThink {
  async generateAssetOutcome(_request: unknown): Promise<never> {
    return deprecated();
  }

  async generateAsset(_request: unknown): Promise<never> {
    return deprecated();
  }

  async listAssets(_limit?: number): Promise<never> {
    return deprecated();
  }

  async getAsset(_key: string): Promise<never> {
    return deprecated();
  }

  async handleA2A(_body: unknown, _origin: string): Promise<never> {
    return deprecated();
  }
}
