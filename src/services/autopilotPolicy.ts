/**
 * Autopilot policy envelope service (state, settings-backed limits,
 * verdict evaluation) — Qunsultant/cfagent#7979 (Orchestrator
 * extraction Qunsultant/cfagent#7456, PR5).
 *
 * This deterministic capability lives in the service layer, not in
 * any agent: the Orchestrator is a thin think wrapper and owns no
 * autopilot data, logic, config, or doors. Consumers (Worker route
 * dispatch, the autopilot Worker handler, SupraTik's monthly
 * evaluation) call these functions with env + audit only — no DO
 * handle (no table-ensure, no ORM, no DO storage) crosses this
 * boundary. State and verdicts resolve through the D1 composition
 * root (createAutopilotPorts, env-only): AGENT_DB unbound fails
 * closed in the root, the explicit in-memory mode is the only
 * non-D1 selection, and there is no DO fallback leg.
 *
 * Supersedes src/agents/orchestrator/autopilot.ts (archived under
 * archive/ per gitops section 22, zero consumers).
 */

import { createTradePorts } from "../data/createTradePorts";
import { sessionScopeWhere } from "../data/tradePorts";
import { createAutopilotPorts, type AutopilotPorts } from "../data/createAutopilotPorts";
import type { AgentName, Env } from "../types";
import { getValidTokens, etradeIdentityFromLogin } from "@supra/sec/identity/etradeOAuth";
import { ETradeRestClient } from "../trading";
import { maskAccountId } from "../config/accountBindings";
import { sessionSecretFromEnv } from "../config/sessionSecret";
import type { ExecutionAccountContext } from "../services/accountBindings";
import { AGENT_DIDS } from "../agents/did";
import {
  attestVerdict,
  buildAccountStateFromBalance,
  describeVerdict,
  evaluatePolicy,
  normalizeAutopilotLimits,
  type AutopilotAccountState,
  type OrderIntent,
  type PolicyVerdict,
  type PolicyVerdictAttestation,
} from "../services/riskPolicyEngine";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/autopilotPolicy",
});

/**
 * Ports the autopilot functions receive from the class.
 *
 * Issue #7215 — the state key is one exported constant now
 * (`AUTOPILOT_STATE_KEY`): the module functions take it by value
 * so the stored key string is unchanged, and any host that runs
 * the verdict function (OrchestratorAgent, ScheduledAgent's
 * monthly evaluation) names the same key instead of carrying its
 * own copy of the literal.
 */
export const AUTOPILOT_STATE_KEY = "autopilot_state_v1";
export interface AutopilotDeps {
  env: Env;
  audit: (type: string, agent: AgentName | "judge" | "nlq" | "orchestrator", payload: Record<string, unknown>) => void;
}

export function marketDateKey(now: Date = new Date()): string {
  // Daily order budgets roll at 00:00 UTC. Deliberately simple and
  // deterministic; an exchange-local (America/New_York) rollover is a
  // follow-up that needs tz-aware handling.
  return now.toISOString().slice(0, 10);
}

/** The family's ports over the context's sql handle (#2359). */
function ports(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
): AutopilotPorts {
  void execution;
  void universal;
  // Qunsultant/cfagent#7979: env-only resolution — D1 when AGENT_DB
  // is bound, explicit in-memory mode otherwise, fail closed when
  // neither. No DO sql handle is supplied, so the DO adapter leg is
  // unreachable from autopilot consumers.
  return createAutopilotPorts(deps.env);
}

export async function readAutopilotStateRaw(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  autopilotStateKey: string,
): Promise<Record<string, any>> {
  void execution;
  void universal;
  try {
    const raw = await ports(execution, universal, deps).autopilot.getValue(autopilotStateKey);
    return raw ? (JSON.parse(raw) as Record<string, any>) : {};
  } catch {
    return {};
  }
}

export async function getAutopilotState(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  autopilotStateKey: string,
) {
  void execution;
  void universal;
  const raw = await readAutopilotStateRaw(execution, universal, deps, autopilotStateKey, );
  const today = marketDateKey();
  const storedDate = typeof raw.ordersDate === "string" ? raw.ordersDate : today;
  return {
    running: Boolean(raw.running),
    killSwitch: Boolean(raw.killSwitch),
    killSwitchReason: (raw.killSwitchReason as string | null) ?? null,
    limits: normalizeAutopilotLimits(raw.limits ?? null),
    ordersToday: storedDate === today ? Number(raw.ordersToday) || 0 : 0,
    ordersDate: today,
    peakEquity: typeof raw.peakEquity === "number" && Number.isFinite(raw.peakEquity) ? raw.peakEquity : null,
    updatedAt: (raw.updatedAt as string | null) ?? null,
  };
}

export async function writeAutopilotState(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  autopilotStateKey: string,
  patch: Record<string, unknown>,
): Promise<Awaited<ReturnType<typeof getAutopilotState>>> {
  void execution;
  void universal;
  const current = await getAutopilotState(execution, universal, deps, autopilotStateKey, );
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  try {
    await ports(execution, universal, deps).autopilot.putValue(
      autopilotStateKey,
      JSON.stringify(next),
      next.updatedAt
    );
  } catch (err) {
    structuredLog.warn("autopilot.persist_state_failed", {
      message: "[OrchestratorAgent] Autopilot: failed to persist state:",
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return next as Awaited<ReturnType<typeof getAutopilotState>>;
}

/** Counts a broker submission against today's autonomous order budget. */
export async function incrementAutopilotOrdersToday(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  autopilotStateKey: string,
): Promise<void> {
  void execution;
  void universal;
  const state = await getAutopilotState(execution, universal, deps, autopilotStateKey, );
  await writeAutopilotState(execution, universal, deps, autopilotStateKey, { ordersToday: state.ordersToday + 1, ordersDate: state.ordersDate });
}

/** Best-effort broker balance snapshot; null when unavailable. */
export async function fetchBrokerBalanceSnapshot(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  userLogin: string,
  requestedEnv: unknown,
  // Issue #5100 (F3 of #5094): the validated binding resolution the
  // snapshot was requested for. The snapshot implementation itself is
  // single-broker (#4571 owns any routing change); the resolution only
  // names the binding in the unavailable warn, masked — never a full
  // account id in logs.
  binding?: ExecutionAccountContext,
): Promise<unknown | null> {
  void execution;
  void universal;
  try {
    // Issue #2442 S3: the snapshot verdict resolves identity via the
    // alias record, so it agrees with the panel instead of missing
    // internal-id and alias-login keys. The data leg below (the
    // client) is untouched here; S2 (#2441) owns the client.
    const identity = await etradeIdentityFromLogin(deps.env, userLogin);
    const valid = await getValidTokens(deps.env, userLogin, requestedEnv as any, identity);
    if (!valid) return null;
    const client = new ETradeRestClient(deps.env, userLogin, requestedEnv as any);
    const accounts = await client.fetchAccounts();
    const key = accounts?.[0]?.accountKey || accounts?.[0]?.accountId;
    if (!key) return null;
    return await client.fetchBalance(key);
  } catch (err) {
    structuredLog.warn("autopilot.balance_snapshot_unavailable", {
      message: "[OrchestratorAgent] Autopilot: balance snapshot unavailable:",
      error: err instanceof Error ? err.message : String(err),
      ...(binding
        ? {
            broker: binding.broker,
            accountType: binding.accountType,
            accountId: binding.accountId ? maskAccountId(binding.accountId) : null,
          }
        : {}),
    });
    return null;
  }
}

/**
 * Net open exposure for a symbol from the executed trade ledger. A canonical
 * live-book feed is a follow-up; until then this is the book view available
 * server-side, and a null result makes the envelope fail closed.
 *
 * Async since #7221: the ledger reads the D1 home through the
 * trades port (agent code resolves the composition root
 * directly — createTradePorts — the DO isolate may not have
 * run the server.ts registration), scoped by the caller's own
 * identity set (sessionScopeWhere: the session key and the
 * login). No port → null, exactly as a missing trades handle
 * returned null before.
 */
export async function openNotionalForSymbol(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  symbol: string,
  sessionId: string,
  userLogin: string,
): Promise<number | null> {
  void execution;
  void universal;
  try {
    const trades = await createTradePorts(deps.env);
    if (!trades) return null;
    const target = symbol.toUpperCase();
    const rows = await trades.findMany({
      where: sessionScopeWhere(sessionId, userLogin, {
        symbol: target,
        status: "executed",
      }),
    });
    let net = 0;
    for (const t of rows) {
      const qty = Number(t.quantity) || 0;
      const price = Number(t.price) || 0;
      net += String(t.action || "").toUpperCase().startsWith("SELL") ? -qty * price : qty * price;
    }
    return Math.max(0, net);
  } catch {
    return null;
  }
}

/**
 * Evaluates the envelope, signs the verdict server-side, and records it.
 * Used by the preview gate, the execute gate, and the dry-run endpoint.
 */
export async function evaluateAndRecordAutopilotVerdict(
  // #6983: the composed pair leads every handler signature (see ports).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: AutopilotDeps,
  autopilotStateKey: string,
  params: {
  userLogin: string;
  requestedEnv: unknown;
  sessionId: string;
  intent: OrderIntent;
  draftId?: string | null;
  dryRun?: boolean;
  /** Issue #5100 (F3 of #5094): the validated binding resolution,
   *  recorded on the verdict. (The resolved context, not just the
   *  tuple — the verdict also carries the binding scope + source.) */
  binding?: ExecutionAccountContext;
},
): Promise<{ verdict: PolicyVerdict; attestation: PolicyVerdictAttestation }> {
  void execution;
  void universal;
  const state = await getAutopilotState(execution, universal, deps, autopilotStateKey, );
  const balance = await fetchBrokerBalanceSnapshot(execution, universal, deps, params.userLogin, params.requestedEnv, params.binding);
  const accountState: AutopilotAccountState = buildAccountStateFromBalance(balance, {
    ordersToday: state.ordersToday,
    peakEquity: state.peakEquity,
    asOf: new Date().toISOString(),
  });
  // Overlay the per-symbol exposure a balance payload cannot express.
  accountState.positionNotionalForSymbol = await openNotionalForSymbol(execution, universal, deps, params.intent.symbol, params.sessionId, params.userLogin);

  const verdict = evaluatePolicy({
    intent: params.intent,
    limits: state.limits,
    flags: { running: state.running, killSwitch: state.killSwitch, killSwitchReason: state.killSwitchReason },
    state: accountState,
    dryRun: params.dryRun,
  });

  const attestation = await attestVerdict(verdict, {
    signingKey: sessionSecretFromEnv(deps.env),
    authorizerDid: state.running ? AGENT_DIDS.ORCHESTRATOR : "did:user:pending-human-authorization",
  });

  // Track peak equity so drawdown can be computed on later evaluations.
  if (accountState.equity !== null && (state.peakEquity === null || accountState.equity > state.peakEquity)) {
    await writeAutopilotState(execution, universal, deps, autopilotStateKey, { peakEquity: accountState.equity });
  }

  try {
    await ports(execution, universal, deps).verdicts.insertVerdict({
      id: verdict.verdictId,
      sessionId: params.sessionId,
      symbol: verdict.intents.symbol,
      action: verdict.intents.action,
      quantity: verdict.intents.quantity,
      notional: verdict.intents.notional,
      mode: verdict.mode,
      dryRun: verdict.dryRun,
      passed: verdict.passed,
      executionAllowed: verdict.executionAllowed,
      requiresApproval: verdict.requiresApproval,
      bindingRule: verdict.bindingRule,
      detail: verdict.detail,
      limitsJson: JSON.stringify(verdict.limits),
      projectionsJson: JSON.stringify(verdict.projections),
      findingsJson: JSON.stringify(verdict.findings),
      signature: attestation.signature,
      signingKeyId: attestation.keyId,
      proposerDid: attestation.proposerDid,
      authorizerDid: attestation.authorizerDid,
      createdAt: verdict.evaluatedAt,
      // Issue #5100 (F3 of #5094): the validated binding resolution,
      // recorded on the verdict so the record proves which account the
      // evaluation ran against. Absent when the caller evaluated
      // without a resolution (legacy callers).
      ...(params.binding
        ? {
            broker: params.binding.broker,
            accountType: params.binding.accountType,
            accountId: params.binding.accountId ?? null,
            bindingScope: params.binding.scope,
            bindingSource: params.binding.source,
          }
        : {}),
    });
  } catch (err) {
    structuredLog.warn("autopilot.persist_verdict_failed", {
      message: "[OrchestratorAgent] Autopilot: failed to persist verdict:",
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Ledger event the control center already knows how to render.
  deps.audit("autopilot.policy_verdict", "trading", {
    verdictId: verdict.verdictId,
    draftId: params.draftId ?? null,
    symbol: verdict.intents.symbol,
    summary: `${verdict.intents.action} ${verdict.intents.quantity} ${verdict.intents.symbol}${
      verdict.dryRun ? " (dry run)" : ""
    }`,
    policyCheckRule: describeVerdict(verdict),
    policyCheckPassed: verdict.passed,
    status: !verdict.passed || !verdict.executionAllowed
      ? "blocked"
      : verdict.requiresApproval
      ? "routed_to_approval"
      : "verified",
    bindingRule: verdict.bindingRule,
    dryRun: Boolean(verdict.dryRun),
    mode: verdict.mode,
    proposerDid: attestation.proposerDid,
    authorizerDid: attestation.authorizerDid,
    proofSignature: attestation.signature,
    projections: verdict.projections,
  });

  return { verdict, attestation };
}
