/**
 * SupraPub dispatch door — moved from
 * src/agents/orchestrator/meshDoors.ts Batch C (#2351) into its
 * SupraPub home (#8388, Orchestrator extraction; TekHub-owned,
 * CBO extraction coordinated). Mars correction 2026-12-23:
 * snap/capture are BrowserAgent tools, NOT SupraPub — they stay
 * Browser agent tools in meshDoors with scrape. Only Slack
 * dispatch is delivery/publishing: SupraPub owns it alone. The
 * approval ticket moved to SupraExe (execution HITL).
 * Addressing: fixed instance "slack" (A2A parity). No
 * caller-supplied webhookUrl and no caller-supplied
 * humanApproved flag — see core/snapDoorSchemas.ts. Identity
 * first, fail closed; results propagate verbatim.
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

export interface SlackSnapDoorStub {
  dispatchTransactionSnap(
    tx: TransactionSnapData,
    options: { channel?: string; caption?: string },
  ): Promise<BrowserAgentSnapResult>;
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

export function buildTransactionSnap(input: TransactionSnapDoorInput): TransactionSnapData {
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
