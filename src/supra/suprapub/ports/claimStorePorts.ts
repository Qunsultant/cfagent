/**
 * SupraPub claim-store ports (#7579 slice 2): the exactly-once claim
 * discipline behind `deliverOnce`, stated as ports. Implementations
 * live in core/suppression.ts (in-memory / injected store) and
 * core/suppressor.ts (the D1 `mas_delivery_claims` store, the only
 * production store, #7165).
 */

/** Synchronous claim store backing (DO-resident residencies). */
export interface DeliverySuppressionStore {
  has(runId: string, destination: string): boolean;
  add(runId: string, destination: string): void;
  /** Optional: remove a claim (send-failure release). Absent = release is a no-op. */
  delete?(runId: string, destination: string): void;
}

/** Synchronous suppressor: first claim wins, duplicates are suppressed. */
export interface DeliverySuppressor {
  tryClaim(runId: string, destination: string): boolean;
  wasClaimed(runId: string, destination: string): boolean;
  release(runId: string, destination: string): void;
}

/** Async claim store backing (door/RPC residencies, #4438). */
export interface AsyncDeliverySuppressionStore {
  has(runId: string, destination: string): Promise<boolean>;
  add(runId: string, destination: string): Promise<void>;
  delete?(runId: string, destination: string): Promise<void>;
}

/** Async suppressor: the claim discipline `deliverOnce` consumes. */
export interface AsyncDeliverySuppressor {
  tryClaim(runId: string, destination: string): Promise<boolean>;
  wasClaimed(runId: string, destination: string): Promise<boolean>;
  release(runId: string, destination: string): Promise<void>;
}
