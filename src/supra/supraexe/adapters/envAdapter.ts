/**
 * SupraExe env adapter — the one place SupraExe binding reads
 * resolve (destructured, per the SupraSec env adapter precedent).
 */
import type { SupraExeEnvPort } from "../ports/envPort";

export const supraexeEnv: SupraExeEnvPort = {
  tradeWorkflow: ({ TRADE_WORKFLOW }) => TRADE_WORKFLOW,
};
