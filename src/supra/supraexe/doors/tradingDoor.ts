/**
 * Trading door family — moved verbatim from
 * src/agents/orchestrator/meshDoors.ts (Orchestrator extraction,
 * General copilot trading family) into its SupraExe home
 * (OpsHub/COO-owned; CBO extraction coordinated). Proposals +
 * reads + approval door over the acting user's own TradingAgent
 * instance; synchronous settle stays off the door, reached only
 * by the workflow settle step. Identity first, fail closed.
 */
import type { Env, ETradeOrderDraft } from "../../../types";
import { tradingAgentName } from "../../../agents/trading-agent";
import { getUserDid } from "../../../agents/did";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { supraexeEnv } from "../adapters/envAdapter";

function resolveStub<T>(
  namespace: DurableObjectNamespace | undefined,
  instanceName: string,
  door: string,
): T {
  if (!namespace) {
    throw new MeshDoorError(
      "door_unavailable",
      `${door} is unavailable: its Durable Object binding is not configured in this deployment.`,
    );
  }
  return namespace.get(namespace.idFromName(instanceName)) as unknown as T;
}

// TradingAgent door (#2349) — proposals + reads, per-user instance.
// The approval door is NOT part of this stub (see the header): the
// stub types only the proposal-side executeService and the typed
// read surface, so no door operation can reach trade execution.
// ---------------------------------------------------------------------------

/** The door-local shape of a TradingServiceCall: the fields the
 *  door supplies. The agent fills ORM/storage from its own
 *  instance handles (the executeService contract). */
export interface TradingServiceDoorCall {
  serviceId: string;
  input?: Record<string, unknown>;
  /** The acting identity, threaded at the call level — the agent
   *  executes under it. Never read from the service input. */
  userLogin: string;
}

/** The approval door's start result (TradingAgent.startTradeApproval). */
export interface TradeApprovalStartDoorResult {
  workflowId: string;
  orderId: string;
  status: "awaiting_approval";
}

/** The approval door's decision result (TradingAgent.decideTradeApproval). */
export interface TradeApprovalDecisionDoorResult {
  workflowId: string;
  delivered: true;
}

export interface TradingAgentDoorStub {
  executeService(call: TradingServiceDoorCall): Promise<unknown>;
  getAccounts(provider?: string): Promise<unknown>;
  getPositions(accountKey?: string, provider?: string): Promise<unknown>;
  getQuote(symbol: string, provider?: string): Promise<unknown>;
  /** #2375 (batch D): the approval door's workflow operations —
   *  start a TradingTradeWorkflow run for a previewed order, and
   *  deliver a decision to it. The synchronous settle
   *  (executeApprovedOrder) is deliberately NOT typed here: it is
   *  reached only by the workflow's own settle step. */
  startTradeApproval(input: {
    orderId: string;
    provider?: string;
    userLogin: string;
    /** Issue #2730: the door call's W3C traceparent (server-side carrier only), carried into the run's params. */
    traceparent?: string;
  }): Promise<TradeApprovalStartDoorResult>;
  decideTradeApproval(input: {
    workflowId: string;
    authorizerDid: string;
    decision: "approved" | "rejected";
    reason?: string;
  }): Promise<TradeApprovalDecisionDoorResult>;
}

export function getTradingAgentDoor(env: Env, actingLogin: string): TradingAgentDoorStub {
  return resolveStub<TradingAgentDoorStub>(
    supraexeEnv.tradingAgent(env),
    tradingAgentName(actingLogin, getServiceUserLogin(env)),
    "TradingAgent door",
  );
}

export type TradeAction = "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
export type TradeOrderType = "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";

export interface StockTradeProposalInput {
  symbol: string;
  action: TradeAction;
  quantity: number;
  orderType?: TradeOrderType;
  limitPrice?: number;
  stopPrice?: number;
  provider?: string;
}

export interface OptionsTradeLegInput {
  underlyingSymbol: string;
  securityType: "OPTN";
  side: "BUY" | "SELL";
  quantity: number;
  optionType?: "CALL" | "PUT";
  strike?: number;
  expirationDate?: string;
}

export interface OptionsTradeProposalInput extends StockTradeProposalInput {
  optionLegs: OptionsTradeLegInput[];
  strategyNetDebit?: number;
}

/**
 * The trade services' result envelope: a broker preview held as a
 * pending-approval proposal. `status` is the service's own value
 * ("pending_approval" for both trade services); the door returns
 * the envelope verbatim — it never converts a preview into
 * anything resembling an execution result.
 */
export interface TradeProposalDoorResult {
  status: string;
  proposal: ETradeOrderDraft;
  note?: string;
}

/**
 * Create a stock trade proposal through TradingAgent's
 * stock_trading service. Preview only: the service validates the
 * intent against the provider and returns the pending-approval
 * proposal; no order is placed (placement lives behind the
 * agent's approval door, which this door does not expose). The
 * acting identity is threaded as the call's userLogin; the
 * service input is built field-by-field and carries no identity
 * field of its own, so a caller can never smuggle a different
 * identity through the arguments. TradingServiceError tokens from
 * the agent propagate unchanged.
 */
export async function proposeStockTradeViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: StockTradeProposalInput,
): Promise<TradeProposalDoorResult> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  const serviceInput: Record<string, unknown> = {
    symbol: input.symbol,
    action: input.action,
    quantity: input.quantity,
  };
  if (input.orderType !== undefined) serviceInput.orderType = input.orderType;
  if (input.limitPrice !== undefined) serviceInput.limitPrice = input.limitPrice;
  if (input.stopPrice !== undefined) serviceInput.stopPrice = input.stopPrice;
  if (input.provider !== undefined) serviceInput.provider = input.provider;
  const result = await door.executeService({
    serviceId: "stock_trading",
    input: serviceInput,
    userLogin: login,
  });
  return result as TradeProposalDoorResult;
}

/**
 * Create an options trade proposal through TradingAgent's
 * options_trading service (single-leg or multi-leg via
 * optionLegs). Same discipline as the stock door: preview only,
 * call-level identity, field-by-field input.
 */
export async function proposeOptionsTradeViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: OptionsTradeProposalInput,
): Promise<TradeProposalDoorResult> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  const serviceInput: Record<string, unknown> = {
    symbol: input.symbol,
    action: input.action,
    quantity: input.quantity,
    optionLegs: input.optionLegs,
  };
  if (input.orderType !== undefined) serviceInput.orderType = input.orderType;
  if (input.limitPrice !== undefined) serviceInput.limitPrice = input.limitPrice;
  if (input.stopPrice !== undefined) serviceInput.stopPrice = input.stopPrice;
  if (input.strategyNetDebit !== undefined) serviceInput.strategyNetDebit = input.strategyNetDebit;
  if (input.provider !== undefined) serviceInput.provider = input.provider;
  const result = await door.executeService({
    serviceId: "options_trading",
    input: serviceInput,
    userLogin: login,
  });
  return result as TradeProposalDoorResult;
}

/** The acting user's broker accounts, read through their own
 *  TradingAgent instance (the platform resolves for the instance's
 *  user). The agent's result propagates verbatim. */
export async function getTradingAccountsViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  provider?: string,
): Promise<unknown> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  return door.getAccounts(provider);
}

/** The acting user's broker positions (optionally for one
 *  account), read through their own TradingAgent instance. */
export async function getTradingPositionsViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { accountKey?: string; provider?: string },
): Promise<unknown> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  return door.getPositions(input.accountKey, input.provider);
}

/** A quote for one symbol, read through the acting user's own
 *  TradingAgent instance. */
export async function getTradingQuoteViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { symbol: string; provider?: string },
): Promise<unknown> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  return door.getQuote(input.symbol, input.provider);
}

// ---------------------------------------------------------------------------
// TradingAgent approval door (#2375, batch D — S9/G4). A proposal
// created through the batch-B door is submitted to the agent's
// approval door, which starts the durable TradingTradeWorkflow run;
// the human's decision is delivered back through the same door; the
// run's status reads from the workflow binding's own surface.
// ---------------------------------------------------------------------------

/**
 * Submit an existing proposal (an orderId from propose_stock_trade /
 * propose_options_trade) to TradingAgent's approval door: the agent
 * starts a TradingTradeWorkflow run that waits for the decision
 * (up to the workflow's 24h timeout) and settles through the
 * agent's own draft store on an approved decision. The acting
 * identity is threaded as the run's userLogin — the run's owner is
 * the acting user, never the service identity. Places nothing:
 * starting the run only opens the approval wait.
 */
export async function startTradeApprovalViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { orderId: string; provider?: string },
  traceparent?: string,
): Promise<TradeApprovalStartDoorResult> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  return door.startTradeApproval({
    orderId: input.orderId,
    ...(input.provider !== undefined ? { provider: input.provider } : {}),
    userLogin: login,
    // Issue #2730: the turn's traceparent rides into the run's
    // params under the S5 carrier discipline — resolved by the
    // door command from its server-side resolver, never a tool
    // argument. Absent → the run's steps record no hops.
    ...(traceparent ? { traceparent } : {}),
  });
}

/**
 * Deliver the human's decision to a running trade approval
 * workflow through TradingAgent's approval door. The authorizer DID
 * is derived here from the acting login (getUserDid — the same
 * derivation the platform stamps on the draft at preview); it is
 * never accepted from the caller, so a decision can only ever be
 * attributed to the signed-in user delivering it. An approved
 * decision makes the workflow settle the draft exactly once; a
 * rejected decision settles it as rejected and places nothing.
 */
export async function decideTradeApprovalViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { workflowId: string; decision: "approved" | "rejected"; reason?: string },
): Promise<TradeApprovalDecisionDoorResult> {
  const login = requireActingLogin(actingLogin);
  const door = getTradingAgentDoor(env, login);
  return door.decideTradeApproval({
    workflowId: input.workflowId,
    authorizerDid: getUserDid(login),
    decision: input.decision,
    ...(input.reason !== undefined ? { reason: input.reason } : {}),
  });
}

/** The status read for one trade approval run: the workflow
 *  binding's own instance status, shaped without inventing a
 *  vocabulary — `status` is the binding's value verbatim, `output`
 *  carries the run's outcome once complete, `error` its message
 *  once errored. */
export interface TradeApprovalStatusDoorResult {
  workflowId: string;
  status: string;
  output?: unknown;
  error?: string;
}

/**
 * Read one trade approval run's status from the TRADE_WORKFLOW
 * binding. Trading writes no D1 projection (survey §3.1), so the
 * workflow's own status IS the status surface — no second tracker.
 * Identity gates first, as at every door; a missing binding is an
 * honest door_unavailable.
 */
export async function getTradeApprovalStatusViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { workflowId: string },
): Promise<TradeApprovalStatusDoorResult> {
  requireActingLogin(actingLogin);
  const binding = supraexeEnv.tradeWorkflow(env) as unknown as
    | {
        get(id: string): {
          status(): Promise<{
            status: string;
            output?: unknown;
            error?: { name?: string; message?: string } | string;
          }>;
        };
      }
    | undefined;
  if (!binding) {
    throw new MeshDoorError(
      "door_unavailable",
      "Trade approval status is unavailable: the TRADE_WORKFLOW binding is not configured on this deployment.",
    );
  }
  const s = await binding.get(input.workflowId).status();
  return {
    workflowId: input.workflowId,
    status: s.status,
    ...(s.output !== undefined ? { output: s.output } : {}),
    ...(s.error !== undefined && s.error !== null
      ? {
          error:
            typeof s.error === "string"
              ? s.error
              : (s.error.message ?? s.error.name ?? "workflow error"),
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
