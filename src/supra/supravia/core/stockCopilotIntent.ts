/** Stock Copilot chat-intent detection (options intent excluded). */

export const STOCK_COPILOT_INTENT_RE =
  /\b(draft a limit (?:buy|sell)|limit (?:buy|sell) order|market (?:buy|sell) order|preview (?:buy|sell)|buy \d+\s+[a-z]{1,5}\b|sell \d+\s+[a-z]{1,5}\b|buy [a-z]{1,5} at (?:market|limit)|sell [a-z]{1,5} at (?:market|limit)|take-profit.*stop-loss|bracket exits?|alp_ord_|approve (?:[a-z]+\s+)?trade draft|stock copilot|enable autopilot|disable autopilot|autopilot status|autopilot limits|kill[- ]switch)\b/i;

export const OPTIONS_INTENT_EXCLUSION_RE =
  /\b(options?|calls?|puts?|iron condor|straddle|strangle|credit spread|debit spread|dte|greeks)\b/i;

export function isStockCopilotIntent(text: string): boolean {
  if (!text || OPTIONS_INTENT_EXCLUSION_RE.test(text)) return false;
  return STOCK_COPILOT_INTENT_RE.test(text);
}
