/**
 * SupraTap slice D — platform capability leverage by contract.
 *
 * Every platform capability is either consumed through a generated
 * operation / published contract, or explicitly not consumed with
 * its boundary stated (solution §9 utilization table). This module
 * is that contract in code:
 *
 * - Consumed now, through generated operations on latest main:
 *   SupraFlo (job execution), SupraTik (scheduling), SupraVia (the
 *   one gateway transport), SupraReg (generated operation catalogue
 *   identity — refs carry the catalogue fields), SupraSet and
 *   SupraLin through their served operation surfaces (set_/lin_,
 *   recorded verbatim until their definitions generate api_/mcp_
 *   names), SupraSec governed-halt read (api_sec_get_governed_halt).
 * - Hook ports, bound by the host when the owning capability's
 *   operation lands: SupraBrk breaker admission and SupraObs SLI
 *   recording (homes are in draft PR #9171, not on main — not
 *   duplicated here), SupraQue ingest events, SupraRec/SupraLin
 *   ledger, SupraPre pre-execution refusal, SupraAud/SupraIVV
 *   audit and conformance verdicts. Unbound hooks are named in the
 *   outcome, never silently assumed.
 * - Not consumed directly, boundary stated in the registry:
 *   SupraWho (identity arrives as validated claims), SupraExp
 *   (presents the generated interface; no data path back),
 *   SupraOps (generation/QA pipeline, not a runtime call).
 *
 * No import in this module reaches another capability: only
 * SupraTap's own ports. That is the protocol-only boundary, and a
 * contract test pins it.
 */
import {
  GatewayOperationError,
  type OperationRef,
} from "../ports/gatewayOperationClient";
import { SUPRATAP_CONSUMED_OPERATIONS } from "./capabilityLeverageRegistry";
import type { CapabilityLeverageDeps, LeveragedOutcome } from "./leverageHooks";
import {
  parseValidatedClaims,
  type ValidatedClaims,
} from "../ports/validatedClaims";

const HOOK_NAMES = [
  "breaker",
  "sli",
  "events",
  "ledger",
  "preExecution",
  "audit",
] as const;

/**
 * One leveraged operation call, in contract order: validate claims
 * fail-closed, pre-execution refusal, breaker admission, invoke
 * through the gateway client, then SLI, ledger, event and audit
 * hooks over the settled outcome. A refusal at any gate invokes
 * nothing downstream and refuses by name.
 */
export async function executeLeveragedOperation<T = unknown>(
  deps: CapabilityLeverageDeps,
  input: {
    ref: OperationRef;
    input: unknown;
    claims: ValidatedClaims;
    sourceId?: string;
    dataset?: string;
    universe?: string;
    run?: {
      runId?: string;
      jobId?: string;
      scheduleId?: string;
      traceId?: string;
    };
    eventType?: string;
  },
): Promise<LeveragedOutcome<T>> {
  const claims = parseValidatedClaims(input.claims);
  const unboundHooks = HOOK_NAMES.filter((name) => !deps[name]);
  const started = (deps.now ?? Date.now)();
  const settle = async (
    outcome: "success" | "failure" | "refused",
    detail: unknown,
  ): Promise<void> => {
    const latencyMs = Math.max(0, (deps.now ?? Date.now)() - started);
    await deps.sli?.record({
      ref: input.ref,
      sourceId: input.sourceId,
      dataset: input.dataset,
      universe: input.universe,
      outcome,
      latencyMs,
    });
    await deps.ledger?.record({
      ref: input.ref,
      runId: input.run?.runId,
      outcome,
      detail,
    });
    if (outcome === "success" && input.eventType) {
      await deps.events?.publish({
        type: input.eventType,
        ref: input.ref,
        runId: input.run?.runId,
        payload: detail,
      });
    }
    await deps.audit?.verdict({
      ref: input.ref,
      runId: input.run?.runId,
      outcome,
      detail,
    });
  };

  if (deps.preExecution) {
    const verdict = await deps.preExecution.check({
      ref: input.ref,
      sourceId: input.sourceId,
      claims,
    });
    if (!verdict.allowed) {
      await settle("refused", { reason: verdict.reason });
      throw new GatewayOperationError(
        "FAILURE_SUPRATAP_PRE_EXECUTION_REFUSED",
        input.ref,
        verdict.reason ?? "pre-execution check refused the call",
      );
    }
  }
  if (deps.breaker) {
    const admission = await deps.breaker.admit({
      ref: input.ref,
      sourceId: input.sourceId,
      claims,
    });
    if (!admission.admitted) {
      await settle("refused", { reason: admission.reason });
      throw new GatewayOperationError(
        "FAILURE_SUPRATAP_BREAKER_OPEN",
        input.ref,
        admission.reason ??
          `breaker admission refused${admission.retryAfterMs ? `; retry after ${admission.retryAfterMs}ms` : ""}`,
      );
    }
  }
  try {
    const result = await deps.client.invoke<T>({
      ref: input.ref,
      input: input.input,
      claims,
      run: input.run,
    });
    await settle("success", result.data);
    return { ...result, unboundHooks };
  } catch (error) {
    await settle("failure", {
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

/**
 * Typed capability clients over the one gateway client. Each method
 * is exactly one consumed operation from the registry above; adding
 * a capability is adding its generated operation ref, not new
 * transport code.
 */
export function createSupraTapCapabilityClients(deps: CapabilityLeverageDeps) {
  const call = <T>(
    ref: OperationRef,
    input: unknown,
    claims: ValidatedClaims,
    extra: Partial<Parameters<typeof executeLeveragedOperation>[1]> = {},
  ) => executeLeveragedOperation<T>(deps, { ref, input, claims, ...extra });
  return {
    flo: {
      runFeedJob: (input: unknown, claims: ValidatedClaims) =>
        call(SUPRATAP_CONSUMED_OPERATIONS.supraflo.runFeedJob, input, claims, {
          eventType: "supratap.feed_job.submitted",
        }),
      getFeedJobStatus: (input: unknown, claims: ValidatedClaims) =>
        call(
          SUPRATAP_CONSUMED_OPERATIONS.supraflo.getFeedJobStatus,
          input,
          claims,
        ),
    },
    tik: {
      scheduleCreate: (input: unknown, claims: ValidatedClaims) =>
        call(
          SUPRATAP_CONSUMED_OPERATIONS.supratik.scheduleCreate,
          input,
          claims,
        ),
      scheduleList: (input: unknown, claims: ValidatedClaims) =>
        call(SUPRATAP_CONSUMED_OPERATIONS.supratik.scheduleList, input, claims),
    },
    set: {
      getSetting: (key: string, claims: ValidatedClaims) =>
        call(SUPRATAP_CONSUMED_OPERATIONS.supraset.getSetting, { key }, claims),
      getResearchConfig: (claims: ValidatedClaims) =>
        call(
          SUPRATAP_CONSUMED_OPERATIONS.supraset.getResearchConfig,
          {},
          claims,
        ),
    },
    lin: {
      recordAuditEvent: (input: unknown, claims: ValidatedClaims) =>
        call(
          SUPRATAP_CONSUMED_OPERATIONS.supralin.recordAuditEvent,
          input,
          claims,
        ),
    },
    sec: {
      governedHaltRead: (claims: ValidatedClaims) =>
        call(
          SUPRATAP_CONSUMED_OPERATIONS.suprasec.governedHaltRead,
          {},
          claims,
        ),
    },
  };
}

export type {
  AuditVerdictPort,
  BreakerAdmissionPort,
  CapabilityLeverageDeps,
  IngestEventPublisherPort,
  LeveragedOutcome,
  PreExecutionPort,
  RunLedgerPort,
  SliRecorderPort,
} from "./leverageHooks";
export {
  CAPABILITY_LEVERAGE_REGISTRY,
  SUPRATAP_CONSUMED_OPERATIONS,
  type CapabilityLeverageEntry,
  type LeverageDisposition,
} from "./capabilityLeverageRegistry";
