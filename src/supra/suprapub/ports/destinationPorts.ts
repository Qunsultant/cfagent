/**
 * SupraPub destination port (#7579 slice 2): how a delivery's claim
 * destination is resolved from its channel and recipient. The one
 * implementation is core/destinations.ts; identity verification of
 * the recipient stays with the channel adapters' existing gates.
 */
import type { SupraPubChannel } from "../core/channels";

export interface DestinationResolverPort {
  destinationFor(channel: SupraPubChannel, destination?: string): string;
  scopedClaimRunId(runId: string, tenantId?: string | null): string;
}
