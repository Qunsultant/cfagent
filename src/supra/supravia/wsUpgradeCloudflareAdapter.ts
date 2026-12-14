/**
 * SupraVia WebSocket upgrade — Cloudflare adapter (#5828).
 *
 * Adapter-isolated: this is the ONLY module naming
 * @hono/cloudflare-workers. Capability code consumes
 * WsUpgradePort (wsUpgradePort.ts); the Node/Docker adapter
 * implements the same port via @hono/node-server, so the
 * platform deploys on another cloud unchanged.
 */
import { upgradeWebSocket } from "@hono/cloudflare-workers";
import {
  upgradeResponseFor,
  type WsUpgradePort,
} from "./wsUpgradePort";

/** Hono middleware factory from @hono/cloudflare-workers, re-exported
 *  through the adapter so door code never imports the package. */
export const cloudflareUpgradeWebSocket = upgradeWebSocket;

export function createCloudflareWsUpgradePort(): WsUpgradePort {
  return {
    acceptPair() {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
      server.accept();
      return { client, server };
    },
    upgradeResponse: upgradeResponseFor,
  };
}
