/**
 * Portfolio-book fetch for the screener gather leg (extracted from
 * screener-agent.ts; issue #6933 — platform code must not value-import
 * the agent class module for a pure helper, so the helper lives here).
 *
 * The function is pure at the seam: it takes the provider + the broker
 * service and always answers with a snapshot, so the caller never has
 * to catch.
 */
import type { ETradeService } from "./etrade";
import type { PortfolioContextSnapshot } from "./portfolioContextRanking";
import type { StockScreenProvider } from "../trading/screenerPipeline";

/**
 * Issue #5874 ([One engine] #4437 slice 3c) — the gather leg's
 * portfolio fetch: the ONE live broker leg for the portfolio
 * modifier, fetched in the gather stage so the analyze stage
 * reads the book off the hand-off instead of the broker
 * (option (i); option (ii), a live fetch inside analyze, was
 * rejected — analyze's input model is persisted/hand-off data).
 * Best-effort, exactly like the gather stage's persisted reads:
 * no broker in scope ⇒ the `no-broker` snapshot (Yahoo runs never
 * touch the broker); a failed fetch ⇒ `positions-unavailable`.
 * The caller never has to catch — the snapshot always answers.
 */
export async function loadPortfolioBook(
  provider: StockScreenProvider,
  broker: ETradeService | null,
): Promise<PortfolioContextSnapshot> {
  if (provider !== "etrade" || !broker) {
    return { ok: false, reason: "no-broker" };
  }
  try {
    const { account, positions } = await broker.fetchPortfolioRemote(
      undefined,
      true,
    );
    return {
      ok: true,
      accountId: account.accountId,
      positions: positions.map((p) => ({
        symbol: p.symbol,
        marketValue: p.marketValue,
      })),
    };
  } catch {
    return { ok: false, reason: "positions-unavailable" };
  }
}
