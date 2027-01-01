/**
 * SupraTap slice D — leverage hook ports. Each port is the contract
 * with one owning capability whose generated operation is not on
 * main yet; the host binds the adapter when it lands. Unbound hooks
 * are named in outcomes, never silently assumed.
 */
import type {
  GatewayOperationClient,
  OperationRef,
} from "../ports/gatewayOperationClient";
import type { ValidatedClaims } from "../ports/validatedClaims";

/** SupraBrk admission decision per source operation. */
export interface BreakerAdmissionPort {
  admit(input: {
    ref: OperationRef;
    sourceId?: string;
    claims: ValidatedClaims;
  }): Promise<{ admitted: boolean; reason?: string; retryAfterMs?: number }>;
}

/** SupraObs SLI sample per operation outcome. */
export interface SliRecorderPort {
  record(sample: {
    ref: OperationRef;
    sourceId?: string;
    dataset?: string;
    universe?: string;
    outcome: "success" | "failure" | "refused";
    latencyMs: number;
    completeness?: number;
  }): Promise<void>;
}

/** SupraQue ingest/change signal publication. */
export interface IngestEventPublisherPort {
  publish(event: {
    type: string;
    ref: OperationRef;
    runId?: string;
    payload: unknown;
  }): Promise<void>;
}

/** SupraRec/SupraLin run ledger record. */
export interface RunLedgerPort {
  record(entry: {
    ref: OperationRef;
    runId?: string;
    outcome: "success" | "failure" | "refused";
    detail: unknown;
  }): Promise<void>;
}

/** SupraPre pre-execution refusal (spend/rate kill-switch). */
export interface PreExecutionPort {
  check(input: {
    ref: OperationRef;
    sourceId?: string;
    claims: ValidatedClaims;
  }): Promise<{ allowed: boolean; reason?: string }>;
}

/** SupraAud/SupraIVV verdict hook over the settled outcome. */
export interface AuditVerdictPort {
  verdict(input: {
    ref: OperationRef;
    runId?: string;
    outcome: "success" | "failure" | "refused";
    detail: unknown;
  }): Promise<void>;
}

export interface CapabilityLeverageDeps {
  client: GatewayOperationClient;
  breaker?: BreakerAdmissionPort;
  sli?: SliRecorderPort;
  events?: IngestEventPublisherPort;
  ledger?: RunLedgerPort;
  preExecution?: PreExecutionPort;
  audit?: AuditVerdictPort;
  now?: () => number;
}

export interface LeveragedOutcome<T = unknown> {
  ref: OperationRef;
  status: number;
  data: T;
  /** Hooks that were not bound on this host, named — never assumed. */
  unboundHooks: string[];
}
