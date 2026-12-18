/**
 * Issue #3888 — the trading-limits read and change surface.
 *
 * `GET  /api/broker/limits?symbol=AAPL` — effective values + provenance
 * `POST /api/broker/limits { key, value, symbol? }` — change one value
 *
 * The route is deliberately thin: resolution, validation and the change
 * record live in `src/trading/limits.ts`, which every engine and the
 * `trading_limits` tool also read. A change is audited here, because
 * "who raised maxNotionalPerTicker from $2,000 to $5,000, and when" is
 * the caller's context — the module only knows before/after.
 */

import type { Env } from "../../../types";
import {
  TRADING_LIMIT_KEYS,
  applyTradingLimitChangeAsync,
  resolveTradingLimitsAsync,
} from "../../../trading";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

export interface BrokerLimitRouteDeps {
  env: Partial<Env>;
  readSettingRaw(key: string): string | null | Promise<string | null>;
  writeSetting?(key: string, value: string): void | Promise<void>;
  audit?(type: string, agent: string, payload: Record<string, unknown>): void;
}

export async function handleBrokerLimitRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: BrokerLimitRouteDeps,
  request: Request,
  url: URL,
  path: string,
): Promise<Response | null> {
  void execution;
  void universal;
  if (!path.endsWith("/broker/limits")) return null;

  if (request.method === "GET") {
    const symbol = url.searchParams.get("symbol");
    const snapshot = await resolveTradingLimitsAsync({
      symbol,
      env: deps.env,
      readSetting: (key) => deps.readSettingRaw(key),
    });
    return Response.json({ brokerLimits: snapshot });
  }

  if (request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await applyTradingLimitChangeAsync({
      key: body.key,
      value: body.value,
      symbol: body.symbol === undefined || body.symbol === null ? null : String(body.symbol),
      readSetting: (key) => deps.readSettingRaw(key),
      writeSetting: deps.writeSetting ? (key, value) => deps.writeSetting!(key, value) : undefined,
    });

    if (!result.ok) {
      return Response.json(
        { code: result.code, message: result.message, accepted: TRADING_LIMIT_KEYS },
        { status: result.code === "limit_write_unavailable" ? 503 : 400 },
      );
    }

    deps.audit?.("trading.limit_changed", "trading", {
      key: result.change.key,
      symbol: result.change.symbol,
      before: result.change.before,
      after: result.change.after,
      settingKey: result.change.settingKey,
      changedAt: result.change.changedAt,
      changedBy: request.headers.get("x-user-login") ?? null,
    });

    const snapshot = await resolveTradingLimitsAsync({
      symbol: result.change.symbol,
      env: deps.env,
      readSetting: (key) => deps.readSettingRaw(key),
    });
    return Response.json({ change: result.change, brokerLimits: snapshot });
  }

  return Response.json({ error: "Method not allowed", allow: ["GET", "POST"] }, { status: 405 });
}
