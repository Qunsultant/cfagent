/**
 * SupraExe env port — doors depend on this port only; direct
 * binding reads live in adapters/envAdapter.ts, the registered
 * port/adapter home the AOP gate (policy_gate.py (m4), #2363)
 * allows. Mirrors the SupraSec env port precedent.
 */
import type { Env } from "../../../types";

export interface SupraExeEnvPort {
  /** TRADING_AGENT: per-user TradingAgent DO namespace binding. */
  tradingAgent(env: Env): Env["TRADING_AGENT"];
  /** TRADE_WORKFLOW: trade-approval workflow binding. */
  tradeWorkflow(env: Env): Env["TRADE_WORKFLOW"];
  /** SLACK_AGENT: SlackAgent DO namespace (approval ticket door, #8388). */
  slackAgent(env: Env): Env["SLACK_AGENT"];
}
