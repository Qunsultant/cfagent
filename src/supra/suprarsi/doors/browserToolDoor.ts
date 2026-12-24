/**
 * SupraRSI Browser tool door family — moved from
 * src/agents/orchestrator/meshDoors.ts Batch C (#2351) into its
 * SupraRSI home (#8388; RSIHub/CAIO-owned, CBO extraction
 * coordinated). Mars ruling 2026-12-23: agent tools belong to
 * SupraRSI, all eight Agentic-Tools; Browser snap/capture/scrape
 * are SupraRSI doors. Slack dispatch is SupraPub, approval
 * ticket SupraExe. Fixed instance "browser" (A2A parity). No
 * webhookUrl, no humanApproved flag. Identity first, fail
 * closed; results verbatim, placeholder labels included.
 */
import type {
  Env,
  BrowserAgentSnapResult,
  BrowserInspectResult,
} from "../../../types";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import { supraRsiBrowserEnv } from "../adapters/browserEnvAdapter";
import {
  buildTransactionSnap,
  type TransactionSnapDoorInput,
} from "../../suprapub/doors/snapDoor";

export type { TransactionSnapDoorInput };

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

export interface BrowserAgentDoorStub {
  sendTransactionSnapToSlack(
    tx: ReturnType<typeof buildTransactionSnap>,
    options: { channel?: string; caption?: string },
  ): Promise<BrowserAgentSnapResult>;
  capturePageSnapshot(
    url: string,
    options: { caption?: string; channel?: string },
  ): Promise<BrowserAgentSnapResult>;
  scrapeTables(url: string): Promise<BrowserInspectResult>;
}

export function getBrowserAgentDoor(env: Env): BrowserAgentDoorStub {
  return resolveStub<BrowserAgentDoorStub>(
    supraRsiBrowserEnv.browserAgent(env),
    "browser",
    "BrowserAgent door",
  );
}

export async function sendTransactionSnapViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { transaction: TransactionSnapDoorInput; channel?: string; caption?: string },
): Promise<BrowserAgentSnapResult> {
  requireActingLogin(actingLogin);
  const door = getBrowserAgentDoor(env);
  const options: { channel?: string; caption?: string } = {};
  if (input.channel !== undefined) options.channel = input.channel;
  if (input.caption !== undefined) options.caption = input.caption;
  return door.sendTransactionSnapToSlack(buildTransactionSnap(input.transaction), options);
}

export async function capturePageSnapshotViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  input: { url: string; caption?: string; channel?: string },
): Promise<BrowserAgentSnapResult> {
  requireActingLogin(actingLogin);
  const door = getBrowserAgentDoor(env);
  const options: { caption?: string; channel?: string } = {};
  if (input.caption !== undefined) options.caption = input.caption;
  if (input.channel !== undefined) options.channel = input.channel;
  return door.capturePageSnapshot(input.url, options);
}

export async function scrapePageTablesViaDoor(
  env: Env,
  actingLogin: string | undefined | null,
  url: string,
): Promise<BrowserInspectResult> {
  requireActingLogin(actingLogin);
  const door = getBrowserAgentDoor(env);
  return door.scrapeTables(url);
}
