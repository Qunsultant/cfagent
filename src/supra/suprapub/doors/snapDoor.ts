/**
 * SupraPub snap door family — moved from
 * src/agents/orchestrator/meshDoors.ts Batch C (#2351) into its
 * SupraPub home (#8388, Orchestrator extraction; TekHub-owned,
 * CBO extraction coordinated). Transaction snap, page capture,
 * and Slack dispatch are delivery/publishing: SupraPub owns
 * them. The approval ticket moved to SupraExe (execution HITL);
 * table scrape is held in meshDoors (named remainder, not
 * delivery). Addressing: fixed instances "browser" / "slack"
 * (A2A parity, stateless/env-driven classes). No caller-supplied
 * webhookUrl and no caller-supplied humanApproved flag — see
 * core/snapDoorSchemas.ts. Identity first, fail closed; agent
 * results propagate verbatim, not-delivered included.
 */
import type {
  Env,
  TransactionSnapData,
  BrowserAgentSnapResult,
} from "../../../types";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { supraPubSnapEnv } from "../adapters/snapEnvAdapter";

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

export interface BrowserSnapDoorStub {
  sendTransactionSnapToSlack(
    tx: TransactionSnapData,
    options: { channel?: string; caption?: string },
  ): Promise<BrowserAgentSnapResult>;
  capturePageSnapshot(
    url: string,
    options: { caption?: string; channel?: string },
  ): Promise<BrowserAgentSnapResult>;
}

export interface SlackSnapDoorStub {
  dispatchTransactionSnap(
    tx: TransactionSnapData,
    options: { channel?: string; caption?: string },
  ): Promise<BrowserAgentSnapResult>;
}

export function getBrowserSnapDoor(env: Env): BrowserSnapDoorStub {
  return resolveStub<BrowserSnapDoorStub>(
    supraPubSnapEnv.browserAgent(env),
    "browser",
    "BrowserAgent door",
  );
}

export function getSlackSnapDoor(env: Env): SlackSnapDoorStub {
  return resolveStub<SlackSnapDoorStub>(
    supraPubSnapEnv.slackAgent(env),
    "slack",
    "SlackAgent door",
  );
}

/**
 * The door-local transaction shape: the TransactionSnapData
 * fields a chat caller may supply. No humanApproved — approval
 * state is never caller-asserted (#8388). The door builds the
 * TransactionSnapData field-by-field, so nothing else a caller
 * attaches (an identity field, a delivery URL, an approval
 * flag) can travel into the agent call.
 */
export interface TransactionSnapDoorInput {
  transactionId: string;
  symbol: string;
  action: string;
  quantity: number;
  status: string;
  price?: number;
  orderType?: string;
  totalValue?: number;
  environment?: string;
  accountKey?: string;
  commission?: number;
  timestamp?: string;
  notes?: string;
  legs?: Array<{
    action: string;
    symbol: string;
    strike?: number;
    expiry?: string;
    type?: string;
  }>;
}

function buildTransactionSnap(input: TransactionSnapDoorInput): TransactionSnapData {
  const tx: TransactionSnapData = {
    transactionId: input.transactionId,
    symbol: input.symbol,
    action: input.action,
    quantity: input.quantity,
    status: input.status,
  };
  if (input.price !== undefined) tx.price = input.price;
  if (input.orderType !== undefined) tx.orderType = input.orderType;
  if (input.totalValue !== undefined) tx.totalValue = input.totalValue;
  if (input.environment !== undefined) tx.environment = input.environment;
  if (input.accountKey !== undefined) tx.accountKey = input.accountKey;
  if (input.commission !== undefined) tx.commission = input.commission;
  if (input.timestamp !== undefined) tx.timestamp = input.timestamp;
  if (input.notes !== undefined) tx.notes = input.notes;
  if (input.legs !== undefined) tx.legs = input.legs;
  return tx;
}

/**
 * Generate a transaction snap receipt and deliver it to the
 * configured Slack destination through BrowserAgent. The
 * agent's result propagates verbatim: a not-delivered outcome
 * (success: false with its reason) is the honest result, never
 * converted into a success shape.
 */
export async function sendTransactionSnapViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { transaction: TransactionSnapDoorInput; channel?: string; caption?: string },
): Promise<BrowserAgentSnapResult> {
  requireActingLogin(actingLogin);
  const door = getBrowserSnapDoor(env);
  const options: { channel?: string; caption?: string } = {};
  if (input.channel !== undefined) options.channel = input.channel;
  if (input.caption !== undefined) options.caption = input.caption;
  return door.sendTransactionSnapToSlack(buildTransactionSnap(input.transaction), options);
}

/**
 * Capture a rendered page snapshot through BrowserAgent and
 * deliver it to the configured Slack destination. Same
 * verbatim-result discipline as the transaction snap.
 */
export async function capturePageSnapshotViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { url: string; caption?: string; channel?: string },
): Promise<BrowserAgentSnapResult> {
  requireActingLogin(actingLogin);
  const door = getBrowserSnapDoor(env);
  const options: { caption?: string; channel?: string } = {};
  if (input.caption !== undefined) options.caption = input.caption;
  if (input.channel !== undefined) options.channel = input.channel;
  return door.capturePageSnapshot(input.url, options);
}

/**
 * Dispatch a transaction snap to the configured Slack
 * destination through SlackAgent (which coordinates BrowserAgent
 * for the receipt image; its delivery target likewise falls back
 * to env configuration inside the class). The agent's result
 * propagates verbatim.
 */
export async function dispatchTransactionSnapViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { transaction: TransactionSnapDoorInput; channel?: string; caption?: string },
): Promise<BrowserAgentSnapResult> {
  requireActingLogin(actingLogin);
  const door = getSlackSnapDoor(env);
  const options: { channel?: string; caption?: string } = {};
  if (input.channel !== undefined) options.channel = input.channel;
  if (input.caption !== undefined) options.caption = input.caption;
  return door.dispatchTransactionSnap(buildTransactionSnap(input.transaction), options);
}
