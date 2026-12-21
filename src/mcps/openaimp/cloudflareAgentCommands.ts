/**
 * MCP Tool Commands for Cloudflare Agents Advanced Capabilities
 *
 * Implements:
 * - browser_inspect_page & browser_screenshot (Browser Agent)
 * - dispatch_trading_webhook (Trading Webhooks)
 * - run_sandbox_command & run_quant_backtest (Sandbox Container)
 * - think_trade_validation (Think Harness)
 * - ai_search_* moved to SupraKno home (#7793, mcp_kno_*)
 * - execute_durable_twap (Durable Fibers — TWAP preview planning; places no orders)
 */

import type { IMcpToolCommand, McpToolContext } from "../../patterns/interfaces";
import { z } from "zod";
import {
  ETRADE_PREVIEW_MODE_SWITCH,
  etradeConfigErrorEvent,
  levelsForEtradeSwitch,
  resolveEtradePreviewMode,
} from "../../config/etradeModes";
import { BrowserService } from "../../services/browserAgent";
import { ETradeWebhookService } from "@supra/pub";
import { SandboxService } from "../../services/sandboxAgent";
import type {
  SandboxExecutionRequest,
  SandboxExecutionResult,
} from "../../types";
import { ETradeThinkHarness } from "../../services/thinkHarness";
import { ETradeDurableFiberService } from "../../services/durableFibers";
import { ETradeService } from "../../services/etrade";

/**
 * 1. Browser Inspect Page Command
 */
export class BrowserInspectCommand implements IMcpToolCommand<{ url: string; selector?: string }> {
  readonly name = "browser_inspect_page";
  readonly description = "Inspect rendered web page or financial portal using Cloudflare Browser Agent";
  readonly zodSchema = z.object({
    url: z.string().describe("URL to inspect"),
    selector: z.string().optional().describe("Optional CSS selector to target"),
  });

  async execute(input: { url: string; selector?: string }, context: McpToolContext) {
    const browser = new BrowserService(context.env);
    const result = await browser.inspectPage({ url: input.url, selector: input.selector });
    context.audit("browser.inspect", "browser", { url: input.url, success: result.success });
    return result;
  }
}

/**
 * 2. Browser Screenshot Command
 */
export class BrowserScreenshotCommand implements IMcpToolCommand<{ url: string }> {
  readonly name = "browser_screenshot";
  readonly description = "Capture screenshot of financial charts or brokerage confirmations using Cloudflare Browser Agent. The result's screenshotKind field states the truth: \"capture\" means a real browser capture; \"placeholder\" means Browser Rendering was unavailable and the image is a labelled placeholder illustration with no page content — never present a placeholder as a screenshot of the page.";
  readonly zodSchema = z.object({ url: z.string() .describe("URL of the page/chart to screenshot")});

  async execute(input: { url: string }, context: McpToolContext) {
    const browser = new BrowserService(context.env);
    const result = await browser.captureScreenshot(input.url);
    context.audit("browser.screenshot", "browser", { url: input.url, success: result.success, screenshotKind: result.screenshotKind });
    return result;
  }
}

/**
 * 3. Dispatch Trading Webhook Command
 */
export class DispatchTradingWebhookCommand implements IMcpToolCommand<{
  eventType: string;
  data: Record<string, any>;
  targetUrl?: string;
}> {
  readonly name = "dispatch_trading_webhook";
  readonly description = "Dispatch HMAC-SHA256 signed trading webhook event to subscriber URL. Requires OUTBOUND_WEBHOOK_SECRET to be configured on the server: without a signing secret the webhook is NOT sent and the result is success:false — outbound webhooks are never signed with a default or fallback secret.";
  readonly zodSchema = z.object({
    eventType: z.string().describe("Event name e.g. order.executed or alert.triggered"),
    data: z.record(z.string(), z.unknown()).describe("Payload data dictionary"),
    targetUrl: z.string().optional().describe("Optional target webhook URL"),
  });

  async execute(input: { eventType: string; data: Record<string, any>; targetUrl?: string }, context: McpToolContext) {
    const webhookService = new ETradeWebhookService(context.orm, context.env, context.sessionId);
    const result = await webhookService.dispatchOutboundWebhook(input.eventType, input.data, input.targetUrl);
    context.audit("webhook.dispatch", "webhook", { eventType: input.eventType, success: result.success });
    return result;
  }
}

/**
 * 4. Sandbox Run Command (issue #2732 — the #2253 follow-up,
 * tracker #2708 item A4)
 *
 * The chat/MCP door onto SandboxAgent (#2253): until this slice,
 * this command constructed SandboxService directly, bypassing
 * the fleet class every other door (A2A, HTTP onRequest) already
 * reaches the capability through — the census recorded SandboxAgent
 * as not-exposed on the chat-turn and mcp doors for exactly that
 * reason. The command now resolves the agent through the
 * SANDBOX_AGENT Durable Object binding on the fixed service
 * instance below and calls its runCommand door (the deterministic
 * RPC door — command execution is exact work, not a judgment turn),
 * following the ai-search agent-search seam (#2250, now mcp_kno_ai_search_agent_search). The
 * instance is a SERVICE instance: the agent is stateless
 * sandboxing, the same instance the A2A door addresses (its
 * resolution carries no instance override, so its URL name is the
 * instance name). The caller's login is never the instance name:
 * this door consumes no identity on any surface (input parity with
 * the A2A dispatch and the onRequest /run handler: exactly
 * { command, timeoutMs }).
 *
 * The agent delegates to the ONE sandbox service, constructed with
 * no container backend, so the result today is the service's honest
 * not-executed shape (#121) — served via the class, unchanged. The
 * owner step that lifts the degradation is the containers
 * configuration for the class (tracker #2708 item D7), which now
 * lifts every door at once.
 *
 * The binding is declared in wrangler.jsonc and on the Env type
 * (optional, src/types.ts). Its absence answers honestly in the
 * same result shape — executed:false with a reason naming the
 * unconfigured binding — the tool never throws for configuration
 * and never fabricates output.
 */
export class SandboxRunCommand implements IMcpToolCommand<{ command: string; timeoutMs?: number }> {
  readonly name = "run_sandbox_command";
  readonly description = "Run a shell command in a Cloudflare Linux container sandbox via SandboxService. The command executes ONLY when a container backend is bound; when none is bound, calls return executed:false with exitCode:null and an error stating the command was NOT run. Execution is never emulated and output is never fabricated — do not present a result with executed:false as command output.";
  readonly zodSchema = z.object({
    command: z.string().describe("Shell command to execute"),
    timeoutMs: z.number().optional().describe("Timeout in milliseconds (default: 30000)"),
  });

  async execute(input: { command: string; timeoutMs?: number }, context: McpToolContext) {
    const sandbox = new SandboxService(undefined, context.env);
    const result = await sandbox.runCommand({ command: input.command, timeoutMs: input.timeoutMs });
    context.audit("sandbox.execute", "sandbox", { command: input.command, executed: result.executed, exitCode: result.exitCode });
    return result;
  }
}

/**
 * 5. Quant Backtest Command
 */
export class QuantBacktestCommand implements IMcpToolCommand<{
  symbol: string;
  strategy?: "sma_crossover" | "rsi_reversal" | "mean_reversion" | "breakout";
  startBars?: number;
}> {
  readonly name = "run_quant_backtest";
  readonly description = "Demonstrate a quantitative strategy calculation (Sharpe, Drawdown, Win Rate) over a SYNTHETIC generated price series — this is NOT a backtest over historical market data and says nothing about the real security. Metrics are genuinely and deterministically computed from the generated series (result carries dataSource:\"synthetic\"); a metric that cannot be computed from the run is returned as null, never estimated or randomised.";
  readonly zodSchema = z.object({
    symbol: z.string().describe("Ticker symbol label for the synthetic series e.g. NVDA (selects the series' starting price only \u2014 no market data is fetched)"),
    strategy: z.enum(["sma_crossover", "rsi_reversal", "mean_reversion", "breakout"]).optional(),
    startBars: z.number().optional().describe("Number of synthetic bars to generate (default: 100)"),
  });

  async execute(input: { symbol: string; strategy?: any; startBars?: number }, context: McpToolContext) {
    const sandbox = new SandboxService(undefined, context.env);
    const result = await sandbox.runQuantBacktest({
      symbol: input.symbol,
      strategy: input.strategy || "sma_crossover",
      startBars: input.startBars || 100,
    });
    context.audit("quant.backtest", "sandbox", { symbol: input.symbol, dataSource: result.dataSource, sharpe: result.sharpeRatio });
    return result;
  }
}

/**
 * 6. Think Trade Validation Command
 */
export class ThinkTradeValidationCommand implements IMcpToolCommand<{
  symbol: string;
  action: "BUY" | "SELL";
  quantity: number;
  orderType?: "MARKET" | "LIMIT" | "STOP";
  price?: number;
  accountBalanceUSD?: number;
}> {
  readonly name = "think_trade_validation";
  readonly description = "Run Cloudflare Think extended reasoning harness on proposed trade across 5 risk & regulatory phases";
  readonly zodSchema = z.object({
    symbol: z.string().describe("Stock ticker e.g. NVDA"),
    action: z.enum(["BUY", "SELL"]),
    quantity: z.number().describe("Number of shares"),
    orderType: z.enum(["MARKET", "LIMIT", "STOP"]).optional(),
    price: z.number().optional().describe("Optional limit price"),
    accountBalanceUSD: z.number().optional().describe("Optional caller-supplied account balance in USD (same input the REST route accepts; otherwise the harness resolves live broker state or fails closed INPUTS_UNAVAILABLE)"),
  });

  async execute(input: { symbol: string; action: "BUY" | "SELL"; quantity: number; orderType?: any; price?: number; accountBalanceUSD?: number }, context: McpToolContext) {
    const thinkHarness = new ETradeThinkHarness(context.orm, context.env);
    const result = await thinkHarness.evaluateTradeWithThinking({
      symbol: input.symbol,
      action: input.action,
      quantity: input.quantity,
      orderType: input.orderType || "MARKET",
      price: input.price,
      accountBalanceUSD: input.accountBalanceUSD,
      userLogin: context.sessionId,
    });
    context.audit("think.evaluated", "think", {
      symbol: input.symbol,
      approved: result.approved,
      recommendation: result.recommendation,
    });
    return result;
  }
}

/**
 * 8. Durable TWAP Order Preview Command
 *
 * Issue #135: this command previously counted each slice's broker order
 * PREVIEW as a fill and audited the plan as an execution. A preview places
 * no order and fills nothing. The command is now an honest TWAP previewer:
 * it returns per-slice preview drafts labelled as previews, and real
 * execution must go through the human-in-the-loop order flow
 * (etrade_preview_order → etrade_execute_order with an explicit human
 * decision) — an MCP tool cannot approve its own orders.
 */
export class DurableTWAPOrderCommand implements IMcpToolCommand<{
  symbol: string;
  action: "BUY" | "SELL";
  totalQuantity: number;
  slices: number;
  intervalSeconds?: number;
  mode?: string;
  runId?: string;
}> {
  readonly name = "execute_durable_twap";
  readonly description = "Preview a durable TWAP order PLAN: splits the order into slices and runs each slice through the broker order preview with Cloudflare durable checkpointing. This tool does NOT place orders and nothing fills — it returns preview drafts only (status: \"previewed\", executed: false). Real execution requires the human-in-the-loop order flow: etrade_preview_order followed by etrade_execute_order with an explicit human decision. Preview engine: #1734 adopts #1726 ETRADE_PREVIEW_MODE (local | broker) — mode input, session/user carrier, env, then local (legacy); broker previews slices through previewOrderRemote. Preview-only in BOTH modes. Durable resume (#2763): pass the same optional runId on a re-invocation to resume an interrupted run from its last checkpoint — checkpointed slices are not re-previewed and the result reports resumed/resumedFromStep; a corrupt or plan-mismatched checkpoint fails loud instead of silently restarting the plan.";
  readonly zodSchema = z.object({
    symbol: z.string().describe("Stock ticker e.g. NVDA"),
    action: z.enum(["BUY", "SELL"]),
    totalQuantity: z.number().describe("Total shares in the TWAP plan (previewed slice by slice; nothing is executed)"),
    slices: z.number().describe("Number of preview slices"),
    intervalSeconds: z.number().optional().describe("Interval in seconds between slice previews"),
    mode: z.string().optional().describe("#1726 run-level ETRADE_PREVIEW_MODE override (local | broker); unset = local legacy"),
    runId: z.string().optional().describe("Optional durable run identity (#2763): re-invoke with the same runId to resume an interrupted TWAP preview run from its last checkpoint instead of re-previewing completed slices. Omit for a one-off run."),
  });

  async execute(input: { symbol: string; action: "BUY" | "SELL"; totalQuantity: number; slices: number; intervalSeconds?: number; mode?: string; runId?: string }, context: McpToolContext) {
    // #1734 (slice (n)): TWAP previously hardcoded the LOCAL draft,
    // bypassing #1726's preview pair — the appendix (n) requirement
    // that a TWAP slice adopt the E03/E04 gate posture, not inherit
    // the local draft's. The switch is CONSUMED from #1726 (not
    // re-declared): run > session > user > global env > local.
    // Invalid fails closed to local + etrade.config_error audit.
    // Preview-only in both modes; the E04 execute gate is never
    // switched and real execution still needs the HITL flow.
    const resolved = resolveEtradePreviewMode(
      levelsForEtradeSwitch(
        context.scopedEtradeModes,
        "preview",
        input.mode,
        (context.env as any)?.[ETRADE_PREVIEW_MODE_SWITCH]
      ),
      "local"
    );
    if (resolved.invalid) {
      context.audit(etradeConfigErrorEvent(), "trading", {
        switch: ETRADE_PREVIEW_MODE_SWITCH,
        raw: resolved.raw,
        level: resolved.source,
        failedClosedTo: resolved.mode,
      });
    }
    const previewMode = resolved.mode;
    const fiberService = new ETradeDurableFiberService(context.orm, context.env, context.sessionId);
    const tradingService = new ETradeService(context.orm, context.env, context.sessionId);

    const plan = await fiberService.previewDurableTWAP(
      {
        symbol: input.symbol,
        action: input.action,
        totalQuantity: input.totalQuantity,
        slices: input.slices,
        intervalSeconds: input.intervalSeconds || 1,
      },
      async (_sliceNum, sliceQty) => {
        if (previewMode === "broker") {
          return tradingService.previewOrderRemote({
            symbol: input.symbol,
            action: input.action,
            quantity: sliceQty,
            orderType: "MARKET",
            sessionId: context.sessionId,
          });
        }
        return await tradingService.previewOrder({
          symbol: input.symbol,
          action: input.action,
          quantity: sliceQty,
          orderType: "MARKET",
          sessionId: context.sessionId,
        });
      },
      { runId: input.runId }
    );

    context.audit("twap.previewed", "trading", {
      symbol: input.symbol,
      action: input.action,
      slicesPreviewed: plan.slicesPreviewed,
      totalPreviewed: plan.totalPreviewed,
      executed: false,
      previewMode,
      resumed: plan.resumed,
      resumedFromStep: plan.resumedFromStep,
      ...(input.runId ? { runId: input.runId } : {}),
    });

    return {
      status: "previewed",
      executed: false,
      previewMode,
      planCompleted: plan.completed,
      note: "TWAP preview plan only — every slice was run through the broker order PREVIEW. No orders were placed and no shares were filled. To execute for real, each slice must go through the human-in-the-loop order flow (etrade_preview_order → etrade_execute_order with an explicit human decision).",
      symbol: input.symbol,
      action: input.action,
      totalPreviewed: plan.totalPreviewed,
      slicesPreviewed: plan.slicesPreviewed,
      previews: plan.previews.map((entry) => ({
        slice: entry.slice,
        quantity: entry.quantity,
        orderId: entry.preview?.orderId,
        status: entry.preview?.status ?? "previewed",
        estimatedPrice: entry.preview?.estimatedPrice,
        estimatedTotal: entry.preview?.estimatedTotal,
        pricingQuoteStatus: entry.preview?.pricingQuoteStatus,
      })),
      fiberId: plan.fiberId,
      resumed: plan.resumed,
      resumedFromStep: plan.resumedFromStep,
    };
  }
}

