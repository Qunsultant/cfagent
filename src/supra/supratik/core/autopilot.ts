/**
 * SupraTik core — the monthly Autopilot evaluation, direct (#7215).
 *
 * The one Stock Copilot loop is not the only monthly check that
 * moved: `autopilot.evaluate` no longer posts the representative
 * dry-run intent to `POST /api/autopilot/evaluate` on the
 * OrchestratorAgent. It calls the SAME verdict function the
 * endpoint calls — `evaluateAndRecordAutopilotVerdict` — in
 * process on this host, after the SAME pre-steps the endpoint
 * runs (tenant broker selection, validated execution-account
 * binding). The verdict is recorded by that function (D1 verdict
 * store, same as the endpoint path), and the result shape the
 * tick records is unchanged (`AutopilotMonthlyEvaluationResult`).
 *
 * The evaluation only checks the live policy envelope against
 * live limits and live account state; it never places orders
 * (dryRun: true, and the verdict function itself only
 * evaluates). The session id is the monthly schedule's caller id
 * — the same string the HTTP version stamped as `requestedBy` —
 * so the verdict row still names its caller.
 */
import type { AgentContext } from "agents";
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import {
  AUTOPILOT_MONTHLY_EVALUATION_INTENT,
  AUTOPILOT_MONTHLY_EVALUATION_REQUESTED_BY,
  type AutopilotMonthlyEvaluationResult,
} from "../../../services/autopilotMonthlyEvaluation";
import {
  AUTOPILOT_STATE_KEY,
  evaluateAndRecordAutopilotVerdict,
  type AutopilotDeps,
} from "../../../agents/orchestrator/autopilot";
import { readTenantBrokerSelection } from "../../../services/providerConnections";
import { resolveValidatedExecutionAccountContext } from "../../../services/accountBindings";
import { tradingTypeFor } from "../../../trading/brokerCatalog";

export type { AutopilotMonthlyEvaluationResult };

/** The host surface the direct monthly evaluation needs. */
export interface DirectAutopilotEvaluationHost {
  env: Env;
  ensureTables: () => AgentContext["storage"]["sql"];
  getOrm: () => DatabaseORM;
  audit: AutopilotDeps["audit"];
}

/**
 * Run the monthly Autopilot policy check directly on this host.
 * Fail-visible contract (the feed-job rule): every failure mode
 * returns `{ ok: false, error }` and the goal stays due for its
 * next monthly tick — no silent no-op, no substituted identity,
 * no invented verdict.
 */
export async function runAutopilotMonthlyEvaluationDirect(
  host: DirectAutopilotEvaluationHost,
  serviceLogin: string | null,
): Promise<AutopilotMonthlyEvaluationResult> {
  if (!serviceLogin) {
    return {
      ok: false,
      error:
        "no service identity configured (SERVICE_USER_LOGIN) — monthly Autopilot evaluation skipped, goal left due",
    };
  }
  try {
    const brokerRead = await readTenantBrokerSelection(host.env);
    if (brokerRead.status !== "ok") {
      return {
        ok: false,
        error: `No broker selection is configured for this tenant: ${brokerRead.error}`,
      };
    }
    const evaluateBroker = brokerRead.brokerId;
    const evaluateMode = tradingTypeFor(evaluateBroker, "paper");
    const bindingRes = await resolveValidatedExecutionAccountContext(
      host.env,
      serviceLogin,
      {
        broker: evaluateBroker,
        mode: evaluateMode,
        accountType: "stock",
        scope: "autopilot",
      },
    );
    if (!bindingRes.ok) {
      return { ok: false, error: bindingRes.error };
    }
    const { verdict } = await evaluateAndRecordAutopilotVerdict(
      undefined,
      undefined,
      {
        env: host.env,
        ensureTables: host.ensureTables,
        getOrm: host.getOrm,
        audit: host.audit,
      },
      AUTOPILOT_STATE_KEY,
      {
        userLogin: serviceLogin,
        requestedEnv: undefined,
        sessionId: AUTOPILOT_MONTHLY_EVALUATION_REQUESTED_BY,
        dryRun: true,
        binding: bindingRes.context,
        intent: {
          symbol: AUTOPILOT_MONTHLY_EVALUATION_INTENT.symbol,
          action: AUTOPILOT_MONTHLY_EVALUATION_INTENT.action,
          quantity: AUTOPILOT_MONTHLY_EVALUATION_INTENT.quantity,
          orderType: AUTOPILOT_MONTHLY_EVALUATION_INTENT.orderType,
          estimatedPrice: null,
          estimatedTotal: null,
        },
      },
    );
    const passed = verdict.passed === true;
    const bindingRule =
      typeof verdict.bindingRule === "string" ? verdict.bindingRule : null;
    return {
      ok: true,
      verdictId: verdict.verdictId,
      passed,
      bindingRule,
      descriptor: `monthly policy check: verdict ${verdict.verdictId} — ${passed ? "passed" : "blocked"}${bindingRule ? ` (${bindingRule})` : ""}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: `monthly Autopilot evaluation failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
