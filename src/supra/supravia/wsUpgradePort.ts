/**
 * SupraVia WebSocket upgrade port (#5828).
 *
 * Cloud portability: capability code depends on this port only.
 * The Cloudflare adapter (wsUpgradeCloudflareAdapter.ts) is the one
 * place @hono/cloudflare-workers / WebSocketPair is named; a Node
 * adapter (@hono/node-server) implements the same port for
 * Docker/other-cloud deployment. Never import the adapter from
 * capability code — composition roots inject it.
 */
export interface WsUpgradePort {
  /** Create a connected client/server socket pair, server accepted. */
  acceptPair(): { client: WebSocket; server: WebSocket };
  /** 101 upgrade response carrying the client socket. */
  upgradeResponse(client: WebSocket): Response;
}

export function upgradeResponseFor(client: WebSocket): Response {
  return new Response(null, {
    status: 101,
    webSocket: client,
  } as ResponseInit);
}
