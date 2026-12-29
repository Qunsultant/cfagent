/**
 * SupraRSI Browser tool door family — moved from
 * src/supra/supraflo/core/pipelineGatewayOperations.ts Batch C (#2351) into its
 * SupraRSI home (#8388; RSIHub/CAIO-owned, CBO extraction
 * coordinated). Mars ruling 2026-12-23: agent tools belong to
 * SupraRSI, all eight Agentic-Tools; Browser snap/capture/scrape
 * are SupraRSI doors. Slack dispatch is SupraPub, approval
 * ticket SupraExe. Worker executor (#8143) behind an Adapter
 * seam (GoF Adapter; DIP: door depends on the stub interface,
 * not the executor). No
 * webhookUrl, no humanApproved flag. Identity first, fail
 * closed; results verbatim, placeholder labels included.
 */
import type {
  Env,
  BrowserAgentSnapResult,
  BrowserInspectResult,
} from "../../../types";
import { requireActingLogin } from "@supra/via/door-identity";
import {
  buildTransactionSnap,
  type TransactionSnapDoorInput,
} from "../../suprapub/doors/snapDoor";

export type { TransactionSnapDoorInput };

export interface BrowserAgentGatewayStub {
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

export function getBrowserAgentDoor(env: Env): BrowserAgentGatewayStub {
  // #8143: Worker executor — BrowserAgent DO retired, no binding.
  // Lazy import avoids the pipeline-catalogue import cycle.
  const load = async () =>
    (await import("../../../agents/browserA2aDispatch")).createBrowserWorkerExecutor(env);
  return {
    sendTransactionSnapToSlack: async (tx, options) => (await load()).sendTransactionSnapToSlack(tx, options),
    capturePageSnapshot: async (url, options) => (await load()).capturePageSnapshot(url, options),
    scrapeTables: async (url) => (await load()).scrapeTables(url),
  };
}

export async function sendTransactionSnapViaGateway(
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

export async function capturePageSnapshotViaGateway(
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

export async function scrapePageTablesViaGateway(
  env: Env,
  actingLogin: string | undefined | null,
  url: string,
): Promise<BrowserInspectResult> {
  requireActingLogin(actingLogin);
  const door = getBrowserAgentDoor(env);
  return door.scrapeTables(url);
}
