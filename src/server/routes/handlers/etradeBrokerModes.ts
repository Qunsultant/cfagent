/**
 * #1726 (parent #1717, slice (f)): the REST mode-branch bodies for
 * the E*TRADE pairs. The dispatcher in etradeBroker.ts owns every
 * route condition and every ETradeService construction (the #995
 * ledger); this sibling module owns only the branch bodies, which
 * take their constructed dependencies as parameters and construct
 * no ETradeService themselves.
 *
 * - etradeModeFromSection: the #6983 section resolver for the six
 *   E*TRADE switches (scan/quote/preview/positions/status/discovery).
 *   Lives here, not in etradeBroker.ts, because that file sits at the
 *   #359 50 KB target under its #2373 52 KB call-site allowance.
 * - etradePositionsMcpEnvelope: the MCP reshaped positions envelope
 *   (E05 mcp branch).
 * - etradeQuoteMcp: the MCP quote semantics on the REST route (E02
 *   mcp branch: symbol required, no env override, quote_fetched
 *   audit). The caller validates the symbol first.
 * - etradePreviewLocal: the MCP local equity-only draft on the REST
 *   route (E03 local branch). The caller rejects option legs first.
 */

import {
  ETRADE_DISCOVERY_MODE_SWITCH,
  ETRADE_POSITIONS_MODE_SWITCH,
  ETRADE_PREVIEW_MODE_SWITCH,
  ETRADE_QUOTE_MODE_SWITCH,
  ETRADE_SCAN_MODE_SWITCH,
  ETRADE_STATUS_MODE_SWITCH,
  etradeConfigErrorEvent,
  resolveEtradeDiscoveryMode,
  resolveEtradePositionsMode,
  resolveEtradePreviewMode,
  resolveEtradeQuoteMode,
  resolveEtradeScanMode,
  resolveEtradeStatusMode,
  type EtradeDiscoveryMode,
  type EtradePositionsMode,
  type EtradePreviewMode,
  type EtradeQuoteMode,
  type EtradeScanMode,
  type EtradeStatusMode,
} from "../../../config/etradeModes";
import type { UniversalEnvContext } from "../../../config/environment";
import { levelsFromOutcome } from "../../../config/modeSwitch";
import { universalModesOf } from "../../../config/universalModes";
import { TradingPlatformRegistry, fetchQuoteLiveStrict } from "../../../trading";
import { resolveEnvironmentConfig } from "../../../config/environment";
import type { ETradeService } from "../../../services/etrade";
import type { EtradeBrokerRouteDeps } from "./etradeBroker";

export async function etradePositionsMcpEnvelope(etrade: ETradeService, sessionId?: string): Promise<Record<string, unknown>> {
  const { account, positions } = await etrade.fetchPortfolioRemote(undefined, undefined, sessionId);
  const accounts = await etrade.fetchAccountsRemote();
  return {
    account,
    accounts,
    positions,
    totalPortfolioValue: account.totalAccountValue,
    totalCash: account.cashAvailableForInvestment,
    positionsCount: positions.length,
    asOf: new Date().toISOString(),
  };
}

export async function etradeQuoteMcp(args: {
  ctx: EtradeBrokerRouteDeps;
  userLogin: string;
  symbol: string;
}): Promise<unknown> {
  const { ctx, userLogin, symbol } = args;
  const platform = TradingPlatformRegistry.getPlatform("etrade", ctx.env, (ctx.getOrm?.() as any), userLogin, undefined);
  const quote = await fetchQuoteLiveStrict(platform, symbol, {
    isLive: resolveEnvironmentConfig(ctx.env, undefined).isLive,
  });
  ctx.audit("etrade.quote_fetched", "trading", {
    symbol: (quote as any).symbol,
    lastPrice: (quote as any).lastPrice,
    changePercent: (quote as any).changePercent,
  });
  return quote;
}

export async function etradePreviewLocal(args: {
  etrade: ETradeService;
  symbol: string;
  orderAction: "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
  quantity: number;
  orderType: string;
  limitPrice: number | undefined;
  stopPrice: number | undefined;
  sessionId: string;
}): Promise<unknown> {
  const { etrade, symbol, orderAction, quantity, orderType, limitPrice, stopPrice, sessionId } = args;
  return etrade.previewOrder({
    symbol,
    action: orderAction,
    orderAction,
    quantity,
    orderType: orderType as "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT",
    limitPrice,
    stopPrice,
    sessionId,
  });
}

/**
 * #6983: resolves one E*TRADE switch for a route from the composed
 * section (run body `mode` / `?mode=` over the section's session/user/
 * env/file levels) with the route's legacy. An invalid winning value
 * fails closed to the legacy and is audited as etrade.config_error
 * (agent "trading") with the same payload the RestSwitch host wrapper
 * audited. A caller with no composed universal (the Worker API, a
 * test) falls back to an env-only resolution with identical answers.
 */
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "scan",
  run: unknown,
  legacy: EtradeScanMode,
): EtradeScanMode;
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "quote",
  run: unknown,
  legacy: EtradeQuoteMode,
): EtradeQuoteMode;
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "preview",
  run: unknown,
  legacy: EtradePreviewMode,
): EtradePreviewMode;
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "positions",
  run: unknown,
  legacy: EtradePositionsMode,
): EtradePositionsMode;
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "status",
  run: unknown,
  legacy: EtradeStatusMode,
): EtradeStatusMode;
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "discovery",
  run: unknown,
  legacy: EtradeDiscoveryMode,
): EtradeDiscoveryMode;
export function etradeModeFromSection(
  universal: UniversalEnvContext | undefined,
  deps: EtradeBrokerRouteDeps,
  key: "scan" | "quote" | "preview" | "positions" | "status" | "discovery",
  run: unknown,
  legacy: string,
): string {
  const section = universalModesOf(
    universal,
    deps.env as unknown as Record<string, unknown> | undefined,
  ).etrade;
  const auditInvalid = (
    resolved: { mode: string; invalid: boolean; raw?: string; source: string },
    envVar: string,
  ): void => {
    if (resolved.invalid) {
      deps.audit(etradeConfigErrorEvent(), "trading", {
        switch: envVar,
        raw: resolved.raw,
        level: resolved.source,
        failedClosedTo: resolved.mode,
      });
    }
  };
  switch (key) {
    case "scan": {
      const resolved = resolveEtradeScanMode(
        levelsFromOutcome(section.scan, run),
        legacy as EtradeScanMode,
      );
      auditInvalid(resolved, ETRADE_SCAN_MODE_SWITCH);
      return resolved.mode;
    }
    case "quote": {
      const resolved = resolveEtradeQuoteMode(
        levelsFromOutcome(section.quote, run),
        legacy as EtradeQuoteMode,
      );
      auditInvalid(resolved, ETRADE_QUOTE_MODE_SWITCH);
      return resolved.mode;
    }
    case "preview": {
      const resolved = resolveEtradePreviewMode(
        levelsFromOutcome(section.preview, run),
        legacy as EtradePreviewMode,
      );
      auditInvalid(resolved, ETRADE_PREVIEW_MODE_SWITCH);
      return resolved.mode;
    }
    case "positions": {
      const resolved = resolveEtradePositionsMode(
        levelsFromOutcome(section.positions, run),
        legacy as EtradePositionsMode,
      );
      auditInvalid(resolved, ETRADE_POSITIONS_MODE_SWITCH);
      return resolved.mode;
    }
    case "status": {
      const resolved = resolveEtradeStatusMode(
        levelsFromOutcome(section.status, run),
        legacy as EtradeStatusMode,
      );
      auditInvalid(resolved, ETRADE_STATUS_MODE_SWITCH);
      return resolved.mode;
    }
    case "discovery": {
      const resolved = resolveEtradeDiscoveryMode(
        levelsFromOutcome(section.discovery, run),
        legacy as EtradeDiscoveryMode,
      );
      auditInvalid(resolved, ETRADE_DISCOVERY_MODE_SWITCH);
      return resolved.mode;
    }
  }
}
