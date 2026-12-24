/**
 * SupraExe env adapter — the one place SupraExe binding reads
 * resolve (destructured, per the SupraSec env adapter precedent).
 */
import type { SupraExeEnvPort } from "../ports/envPort";

export const supraexeEnv: SupraExeEnvPort = {
  tradingAgent: ({ TRADING_AGENT }) => TRADING_AGENT,
  tradeWorkflow: ({ TRADE_WORKFLOW }) => TRADE_WORKFLOW,
  slackAgent: ({ SLACK_AGENT }) => SLACK_AGENT,
};
