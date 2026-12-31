/**
 * superseded-by: src/agents/browserA2aDispatch.ts (createBrowserWorkerExecutor / handleBrowserA2A / handleBrowserHttpRequest) over BrowserService + webFetch/webSearch
 *
 * DEPRECATED — DO class retired under #8143 (2026-12-23, #CAIO-quns).
 * Successor consumed in the Worker; zero stub callers (A2A
 * workerHandler surfaces, mesh gateway, HTTP intercepts, MCP/search
 * routes all cut over in the same PR). Wrangler binding removed;
 * migration v21 deleted_classes. Rollback: revert the PR (binding +
 * class restored; v21 deletion is not reversible on a deployed
 * namespace — stored DO data, expected empty/stateless for these
 * classes, does not return).
 * Frozen archive copy — never imported, never built.
 *
 * @deprecated Superseded by the Worker successor named above.
 */
/**
 * Cloudflare Browser Agent
 *
 * Implements an independent Cloudflare Agent based on:
 * https://developers.cloudflare.com/agents/examples/browser-agent/
 *
 * Primary Capabilities:
 * - Dedicated transaction snapshot generation and delivery to Slack via Webhooks.
 * - Capturing high-resolution visual receipts for stock & options executions.
 * - Autonomous headless browsing, charting, and DOM scraping via env.BROWSER.
 * - Standalone Agent lifecycle with Durable Object state and W3C DID attestation.
 */

import { PortThink } from "../actors/thinkAdapter";
import {
  dispatchBrowserA2A,
  browserA2AOutcome,
  BrowserA2ACapabilityDisabledError,
  type BrowserA2AOutcome,
  type BrowserWebToolFailure,
} from "./browserA2aDispatch";
import {
  fetchWebPage,
  WebFetchError,
  type WebFetchResult,
} from "../services/webFetch";
import {
  executeWebSearch,
  WebSearchError,
  type WebSearchEnv,
  type WebSearchOutcome,
} from "../services/webSearch";
import type {
  Env,
  TransactionSnapData,
  BrowserAgentSnapResult,
  BrowserInspectOptions,
  BrowserInspectResult,
} from "../types";
import { AGENT_DIDS } from "./did";
import { BrowserService } from "../services/browserAgent";

/**
 * Issue #1959 — BrowserAgent behind PortThink (think-fleet slice #1959).
 *
 * Chat-surface mapping (verified from this file, its callers, and its
 * tests — see the PR body for the full enumeration): this class defines
 * NO chat behavior at all. It overrides no onChatMessage, getModel,
 * getTools, getSystemPrompt, onChatResponse, or onChatError; it never
 * reads messages/session state; and no caller, route, or client opens a
 * WebSocket chat to it — its only in-process constructor is SlackAgent
 * (agent-side); the trading-integrations route calls BrowserService
 * directly since #6935 slice 3, and the chat gateway + A2A reach it via
 * stub / bound methods — callers use only the domain methods below
 * (plus the HTTP onRequest, which is an Agent-surface override, not an
 * AIChatAgent one, and is kept verbatim). Its port hooks are therefore
 * deliberately unset:
 * PortThink handles an unset portHooks (beforeTurn returns undefined,
 * onChatResponse is a no-op, onChatError returns the error), and
 * Think's native WS chat is the replacement surface for any future
 * chat use. Note the honest boundary: direct chat was never functional
 * under AIChatAgent either (its base onChatMessage throws unless
 * overridden, and this class never overrode it), and Think's chat
 * likewise stays unconfigured here (no getModel/tools/system prompt)
 * — giving it a model now would be new behavior, not preservation,
 * and belongs to a future turn slice, not this migration.
 *
 * Issue #3934: this class hosts no chat turn, so the port's turn
 * hook never fires for it — the web_fetch / web_search
 * capabilities are composed on its execution surface instead
 * (PortThink.getExecutionTools, the same builder and the same
 * capability gate as the turn path). The surface is inherited
 * deliberately: BrowserAgent ships no AI SDK tools of its own, so
 * overriding it would only restate the base.
 *
 * Issue #3969 (Route A): the composed surface alone realized
 * nothing for this class — no production caller composes a
 * toolset for a headless agent. The capabilities are therefore
 * ALSO served where this class is actually invoked: its A2A
 * operations (browser.web_fetch / browser.web_search in
 * ./browserA2aDispatch), through the fetchWeb / searchWeb
 * methods below — the same services and the same capability
 * gate as the turn path, refusing by name when the capability
 * is withdrawn by configuration.
 */
export class BrowserAgent extends PortThink {
  private browserService?: BrowserService;

  private getService(): BrowserService {
    if (!this.browserService) {
      this.browserService = new BrowserService(this.env);
    }
    return this.browserService;
  }

  /**
   * Generates a high-fidelity visual receipt of a transaction and sends it to Slack via Webhook
   */
  async sendTransactionSnapToSlack(
    tx: TransactionSnapData,
    options: {
      webhookUrl?: string;
      channel?: string;
      caption?: string;
    } = {}
  ): Promise<BrowserAgentSnapResult> {
    return this.getService().sendTransactionSnapToSlack(tx, options);
  }

  /**
   * Captures a rendered webpage and sends snap to Slack via Webhook
   */
  async capturePageSnapshot(
    url: string,
    options: {
      webhookUrl?: string;
      caption?: string;
      channel?: string;
    } = {}
  ): Promise<BrowserAgentSnapResult> {
    const service = this.getService();
    const result = await service.captureAndSendToSlack(url, options);
    return {
      success: result.success,
      url,
      error: result.error,
      timestamp: result.timestamp,
    };
  }

  /**
   * Scrapes structured DOM tables from rendered target
   */
  async scrapeTables(url: string): Promise<BrowserInspectResult> {
    const service = this.getService();
    return service.inspectPage({ url });
  }

  /**
   * Issue #3969: the web_fetch capability on this class's A2A
   * operations surface. Delegates to the ONE web fetch service
   * (src/services/webFetch.ts) — the same service the turn path's
   * web_fetch tool calls. The capability gate is consulted first:
   * a capability withdrawn by configuration refuses by name
   * before any fetch. Service failures return the port tool
   * gateway's failure shape (named code + message), never fabricated
   * content.
   */
  async fetchWeb(url: string): Promise<WebFetchResult | BrowserWebToolFailure> {
    if (!this.isPortCapabilityEnabled("webFetch")) {
      throw new BrowserA2ACapabilityDisabledError(
        `Operation "browser.web_fetch" refused: capability "webFetch" is disabled by configuration for BrowserAgent (AGENT_CAPABILITIES_DISABLED).`,
      );
    }
    try {
      return await fetchWebPage(url);
    } catch (err) {
      if (err instanceof WebFetchError) {
        return { ok: false, error: err.code, message: err.message, status: err.status ?? null };
      }
      throw err;
    }
  }

  /**
   * Issue #3969: the web_search capability on this class's A2A
   * operations surface. Delegates to the ONE web search service
   * (src/services/webSearch.ts — the provider chain, free/keyless
   * first) with this instance's env, exactly as the turn path's
   * web_search tool does. Gate and failure shape as fetchWeb.
   */
  async searchWeb(
    query: string,
    count?: number,
  ): Promise<WebSearchOutcome | BrowserWebToolFailure> {
    if (!this.isPortCapabilityEnabled("webSearch")) {
      throw new BrowserA2ACapabilityDisabledError(
        `Operation "browser.web_search" refused: capability "webSearch" is disabled by configuration for BrowserAgent (AGENT_CAPABILITIES_DISABLED).`,
      );
    }
    try {
      return await executeWebSearch(this.env as unknown as WebSearchEnv, query, count);
    } catch (err) {
      if (err instanceof WebSearchError) {
        return { ok: false, error: err.code, message: err.message, provider: err.provider ?? "" };
      }
      throw err;
    }
  }

  /**
   * Issue #2223 (final slice): A2A gateway, cfpay signature — the edge
   * dispatcher (src/a2a) resolves the "browser" name to this class
   * (the class is stateless, so the bare name is the instance) and
   * calls this with the parsed body + origin (a Request cannot
   * cross the DO RPC boundary). Thin delegation to the dispatch
   * module (./browserA2aDispatch), which mirrors onRequest's three
   * routes onto the same methods, serves the web operations
   * (#3969) through fetchWeb / searchWeb, and never forwards a
   * caller-supplied webhookUrl — delivery targets come from env
   * configuration only. The deliberately unset portHooks do not
   * block this gateway: it calls the real methods directly, never a
   * turn. Returns the collected { text, data } outcome.
   */
  async handleA2A(body: unknown, origin: string): Promise<BrowserA2AOutcome> {
    void origin; // reserved for per-origin policy (cfpay parity); unused in v1
    const data = await dispatchBrowserA2A(this.env, body, {
      executor: {
        sendTransactionSnapToSlack: (tx, options) => this.sendTransactionSnapToSlack(tx, options),
        capturePageSnapshot: (url, options) => this.capturePageSnapshot(url, options),
        scrapeTables: (url) => this.scrapeTables(url),
        fetchWeb: (url) => this.fetchWeb(url),
        searchWeb: (query, count) => this.searchWeb(query, count),
      },
    });
    return browserA2AOutcome(data);
  }

  /**
   * Handles incoming HTTP requests dispatched to the Browser Agent
   */
  async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, x-user-id",
        },
      });
    }

    // Health check
    if (path.endsWith("/health") || path === "/") {
      return Response.json({
        agent: "BrowserAgent",
        status: "active",
        did: AGENT_DIDS.BROWSER || "did:agent:openaimp:browser",
        capabilities: ["transaction_snap", "page_snapshot", "dom_scraping"],
        timestamp: new Date().toISOString(),
      });
    }

    // POST /snap/transaction or /transaction-snap: Send transaction snap to Slack
    if ((path.endsWith("/snap/transaction") || path.endsWith("/transaction-snap")) && request.method === "POST") {
      try {
        const body = (await request.json().catch(() => ({}))) as any;
        const tx: TransactionSnapData = body.transaction || body;
        if (!tx || !tx.symbol) {
          return Response.json({ error: "Transaction data with symbol is required." }, { status: 400 });
        }
        const result = await this.sendTransactionSnapToSlack(tx, {
          webhookUrl: body.webhookUrl,
          channel: body.channel,
          caption: body.caption,
        });
        return Response.json(result);
      } catch (err: any) {
        return Response.json({ success: false, error: err.message }, { status: 500 });
      }
    }

    // POST /snap/page or /snapshot: Capture page and send to Slack
    if ((path.endsWith("/snap/page") || path.endsWith("/snapshot")) && request.method === "POST") {
      try {
        const body = (await request.json().catch(() => ({}))) as any;
        const targetUrl = body.url;
        if (!targetUrl) {
          return Response.json({ error: "Target URL is required." }, { status: 400 });
        }
        const result = await this.capturePageSnapshot(targetUrl, {
          webhookUrl: body.webhookUrl,
          caption: body.caption,
          channel: body.channel,
        });
        return Response.json(result);
      } catch (err: any) {
        return Response.json({ success: false, error: err.message }, { status: 500 });
      }
    }

    // POST /scrape: Extract DOM tables
    if (path.endsWith("/scrape") && request.method === "POST") {
      try {
        const body = (await request.json().catch(() => ({}))) as any;
        const targetUrl = body.url;
        if (!targetUrl) {
          return Response.json({ error: "Target URL is required." }, { status: 400 });
        }
        const result = await this.scrapeTables(targetUrl);
        return Response.json(result);
      } catch (err: any) {
        return Response.json({ success: false, error: err.message }, { status: 500 });
      }
    }

    return Response.json({ error: `Not Found: ${path}` }, { status: 404 });
  }

  /**
   * Generates a base64 encoded SVG visual card receipt for a transaction
   */
  generateTransactionReceiptSvgBase64(tx: TransactionSnapData): string {
    return this.getService().generateTransactionReceiptSvgBase64(tx);
  }
}
