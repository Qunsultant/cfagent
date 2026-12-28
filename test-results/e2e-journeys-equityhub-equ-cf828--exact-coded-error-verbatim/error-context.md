# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e/journeys/equityhub.spec.ts >> equityhub journey (#8800) >> Run Yahoo-only scanned>0 or exact coded error verbatim
- Location: e2e/journeys/equityhub.spec.ts:51:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: /run/i }).first()
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('button', { name: /run/i }).first() with timeout 5000ms
  - waiting for getByRole('button', { name: /run/i }).first()

```

```yaml
- region "Announcement":
  - text: Algo 2.0 Engine Multi-broker autonomous execution & deterministic risk gates are now live.
  - link "Get early access →":
    - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
- banner:
  - link "SupraHub PRO":
    - /url: /
    - img
    - text: SupraHub PRO
  - navigation "Primary navigation":
    - list:
      - listitem:
        - link "Autopilot":
          - /url: "#autopilot"
      - listitem:
        - link "Risk Gates":
          - /url: "#risk-engine"
      - listitem:
        - link "Brokers":
          - /url: "#brokers"
      - listitem:
        - link "Architecture":
          - /url: "#architecture"
      - listitem:
        - link "Pricing":
          - /url: "#pricing"
  - button "Search strategies and documentation": Search... ⌘K
  - button "Toggle visual theme": 🌙
  - link "Sign in":
    - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
  - link "Start on paper →":
    - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
- region "Live Market Indices": S&P 500 5,864.67 +0.42% NASDAQ 100 18,518.61 +0.63% DOW JONES 42,114.40 -0.61% RUSSELL 2000 2,213.78 +0.15% CBOE VIX 18.24 -4.10% US 10Y YIELD 4.24% +0.03 NVDA — — AAPL — — MSFT — — TSLA — — BTC / USD 68,450.00 +2.15% ETH / USD 2,540.00 +1.80% SOL / USD — — S&P 500 5,864.67 +0.42% NASDAQ 100 18,518.61 +0.63% DOW JONES 42,114.40 -0.61% RUSSELL 2000 2,213.78 +0.15% CBOE VIX 18.24 -4.10% US 10Y YIELD 4.24% +0.03 NVDA — — AAPL — — MSFT — — TSLA — — BTC / USD 68,450.00 +2.15% ETH / USD 2,540.00 +1.80% SOL / USD — —
- main:
  - text: Deterministic Agentic Trading Engine • Zero Hallucination Risk Gates
  - heading "Self-Driving Alpha. Deterministic Risk Gates." [level=1]
  - paragraph: Deploy verifiable autonomous trading strategies across equities, multi-leg options, and index futures. Every trade proposal passes through strict runtime guardrails, signed by W3C Agent DIDs, and executed directly via non-custodial broker APIs.
  - link "Launch Autopilot (Paper & Live) →":
    - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
  - link "Explore Live Risk Console":
    - /url: "#autopilot"
  - text: ✓ Non-custodial API execution ✓ Pre-trade deterministic risk policy ✓ Cryptographic W3C Agent DID signatures ✓ 0% Performance fees
  - img
  - text: "cfagent://autopilot/runtime-gate • Node 01 (US-East) AUTOPILOT ARMED Portfolio NAV $142,850.00 ↑ +$24,190.20 (+20.39% YTD) Max Drawdown -2.84% Policy Threshold: 5.00% Max Sharpe Ratio (6M) 2.64 ↑ S&P 500 Benchmark: 1.12 Risk Gate Verdicts 1,428 ✓ 100% Signed • 0 Overrides"
  - heading "Strategy Equity vs S&P 500 Benchmark" [level=3]
  - paragraph: Real-time mark-to-market performance including execution slippage & commissions
  - tablist "Chart timeframe":
    - button "1D"
    - button "1W"
    - button "1M"
    - button "3M"
    - button "6M"
    - button "YTD"
  - img
  - text: Active Strategy Allocations 4 Holdings
  - table:
    - rowgroup:
      - row "Asset & Strategy Qty Notional Unrealized P&L Risk Gate":
        - columnheader "Asset & Strategy"
        - columnheader "Qty"
        - columnheader "Notional"
        - columnheader "Unrealized P&L"
        - columnheader "Risk Gate"
    - rowgroup:
      - row "SPY 580/590 Bull Put 20 $18,400 +$1,420.00 ✓ Compliant":
        - cell "SPY 580/590 Bull Put"
        - cell "20"
        - cell "$18,400"
        - cell "+$1,420.00"
        - cell "✓ Compliant"
      - row "NVDA 135/140 Bull Call 15 $21,750 +$3,840.00 ✓ Compliant":
        - cell "NVDA 135/140 Bull Call"
        - cell "15"
        - cell "$21,750"
        - cell "+$3,840.00"
        - cell "✓ Compliant"
      - row "MSFT Covered Calls 100 $42,800 +$890.00 ✓ Compliant":
        - cell "MSFT Covered Calls"
        - cell "100"
        - cell "$42,800"
        - cell "+$890.00"
        - cell "✓ Compliant"
      - row "US TREASURY 5.1% Yield Cash $59,900 +$285.40 ✓ 41.9% Reserve":
        - cell "US TREASURY 5.1% Yield"
        - cell "Cash"
        - cell "$59,900"
        - cell "+$285.40"
        - cell "✓ 41.9% Reserve"
  - text: "Live Risk Gate Decisions W3C DID Ledger PASS Max position sizing: 12.4% ≤ 15.0% policy cap did:key:z6Mku7y9...#sig-01 2 mins ago BLOCK Single order notional $32,000 exceeds $25,000 limit did:key:z6Mku7y9...#sig-02 14 mins ago PASS Delta neutrality check: Portfolio Delta -0.04 ∈ [-0.15, +0.15] did:key:z6Mku7y9...#sig-03 31 mins ago REVIEW Implied Volatility spike > 35% • Routed to human queue did:key:z6Mku7y9...#sig-04 1 hour ago"
  - heading "4" [level=4]
  - paragraph: Asset Classes
  - text: Equities, Options, Index ETFs, Futures
  - heading "63+" [level=4]
  - paragraph: Connected Brokers
  - text: E*TRADE, Schwab, IBKR, Alpaca
  - heading "0%" [level=4]
  - paragraph: Performance Fees
  - text: Keep 100% of generated alpha
  - heading "14-Day" [level=4]
  - paragraph: Paper Sandbox
  - text: Unrestricted institutional testing Direct Non-Custodial Broker & Exchange Connectivity ⚡ E*TRADE from Morgan Stanley 🏛️ Charles Schwab 🌐 Interactive Brokers (IBKR) 🦙 Alpaca Markets 📈 Tradier Brokerage 🏦 Fidelity Investments 📊 Cboe Live Options Data Enterprise Architecture
  - heading "Built for Quant Rigor. Sealed for Safety." [level=2]
  - paragraph: Eliminate LLM execution risks. Algorithmic intent is modeled in code, validated with Black-Scholes quant formulas, and gated by deterministic policy engines.
  - article:
    - text: 🧠
    - heading "Natural-Language Strategy Copilot" [level=3]
    - paragraph: Screen options chains, compare bull put spreads, and research risk profiles in plain English. Your prompt is converted into visible, deterministic mathematical parameters with zero guesswork.
  - article:
    - text: ⚡
    - heading "Fast order ticket & preview" [level=3]
    - paragraph: trading-platform order preview with human approval. Turn a recommendation into a signed order ticket in one click with policy verification sealed by an auditable cryptographic identity.
  - article:
    - text: 📊
    - heading "Options strategy screening & best-trade ranking" [level=3]
    - paragraph: Quantitative screener across multi-leg options chains and strikes. Ranks bull puts, iron condors, and covered calls by risk-adjusted alpha, probability of profit, and Greeks profile.
  - article:
    - text: ⚖️
    - heading "Quant vs LLM comparison" [level=3]
    - paragraph: Give the same market options data to an LLM and compare rankings and rationale side by side with the deterministic quant scores. The LLM can only select from strictly validated candidates.
  - article:
    - text: 📜
    - heading "Signed, audited trade drafts & ledger" [level=3]
    - paragraph: Cryptographically signed trade drafts and append-only execution ledger. Every proposal and execution action is verified against W3C Agent DIDs and recorded immutably.
  - article:
    - text: 🛡️
    - heading "Zero-Hallucination Risk Gate" [level=3]
    - paragraph: Orders cannot bypass code. Max drawdown limits, single-trade caps, portfolio delta bounds, and cash reserve thresholds are computed in an isolated runtime that blocks unauthorized orders.
  - text: Platform Comparison
  - heading "Why SupraHub Outperforms" [level=2]
  - paragraph: Compare the architecture of true deterministic trading against traditional platforms and unconstrained AI chatbots.
  - table:
    - rowgroup:
      - row "Architecture Dimension SupraHub Engine Traditional Broker Desk Generic LLM Chatbot":
        - columnheader "Architecture Dimension"
        - columnheader "SupraHub Engine"
        - columnheader "Traditional Broker Desk"
        - columnheader "Generic LLM Chatbot"
    - rowgroup:
      - row "Pre-Trade Risk Gates ✓ Strict Deterministic Runtime ✓ Manual Margin Checks ✗ Zero (Hallucination Risk)":
        - cell "Pre-Trade Risk Gates":
          - strong: Pre-Trade Risk Gates
        - cell "✓ Strict Deterministic Runtime"
        - cell "✓ Manual Margin Checks"
        - cell "✗ Zero (Hallucination Risk)"
      - row "Cryptographic Audit Proofs ✓ W3C Agent DID Signed ✗ Opaque Internal DB ✗ None":
        - cell "Cryptographic Audit Proofs":
          - strong: Cryptographic Audit Proofs
        - cell "✓ W3C Agent DID Signed"
        - cell "✗ Opaque Internal DB"
        - cell "✗ None"
      - row "Multi-Leg Options Pricing ✓ Real-time Greeks & Payoffs ✓ Basic Greeks ✗ Text approximations":
        - cell "Multi-Leg Options Pricing":
          - strong: Multi-Leg Options Pricing
        - cell "✓ Real-time Greeks & Payoffs"
        - cell "✓ Basic Greeks"
        - cell "✗ Text approximations"
      - row "Autonomous Execution ✓ Autopilot with Kill Switch ✗ Manual click only ✗ Unsafe":
        - cell "Autonomous Execution":
          - strong: Autonomous Execution
        - cell "✓ Autopilot with Kill Switch"
        - cell "✗ Manual click only"
        - cell "✗ Unsafe"
      - row "Fee Structure ✓ 0% Performance Fees High AUM or Commission Subscription only":
        - cell "Fee Structure":
          - strong: Fee Structure
        - cell "✓ 0% Performance Fees"
        - cell "High AUM or Commission"
        - cell "Subscription only"
- contentinfo:
  - heading "SupraHub" [level=4]
  - paragraph: Institutional autonomous trading infrastructure, deterministic pre-trade risk policy engines, and cryptographic audit ledgers.
  - paragraph: © 2026 SupraHub Inc. All rights reserved.
  - heading "Platform" [level=5]
  - list:
    - listitem:
      - link "Autopilot":
        - /url: "#autopilot"
    - listitem:
      - link "Risk Engine":
        - /url: "#risk-engine"
    - listitem:
      - link "Broker Connectors":
        - /url: "#brokers"
    - listitem:
      - link "Paper Sandbox":
        - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
  - heading "Quant Engine" [level=5]
  - list:
    - listitem:
      - link "Options Greeks":
        - /url: "#architecture"
    - listitem:
      - link "Black-Scholes Models":
        - /url: "#architecture"
    - listitem:
      - link "Delta Neutrality":
        - /url: "#architecture"
    - listitem:
      - link "API & MCP Endpoints":
        - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
  - heading "Security & Policy" [level=5]
  - list:
    - listitem:
      - link "W3C Agent DIDs":
        - /url: "#risk-engine"
    - listitem:
      - link "Risk Policies":
        - /url: "#risk-engine"
    - listitem:
      - link "Sign in":
        - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
  - strong: "Regulatory Disclaimers:"
  - text: SupraHub is a financial technology software provider and is not a registered broker-dealer or investment adviser. Research outputs, strategy scoring, and simulations are informational and educational, not personalized investment advice. All options trading involves significant financial risk and is not suitable for all investors. Test all automated strategies in paper trading sandboxes before routing live capital.
  - link "Launch Autopilot →":
    - /url: /login?target=%2F%3Ftab%3Dstock-screener-v2
```

# Test source

```ts
  1  | /**
  2  |  * EquityHub proof journey (#8800, SupraIVV): generated-shape journey
  3  |  * from the EquityHub definition (#8823) — role menus, Ctrl+K subtypes,
  4  |  * Run scanned>0 or exact coded error, persona denial audited.
  5  |  * Identity preserved: ?tab=equity-hub original, ?tab=stock-screener-v2
  6  |  * additive separate. Monetization: no bypass anyone — Run consumes
  7  |  * credits/subscription or surfaces the exact coded error verbatim.
  8  |  * Runs against Docker base URL (LIVE_PROOF_BASE_URL, default
  9  |  * http://localhost:8787) with a signed-in session cookie supplied by
  10 |  * the Docker leg (#8549); missing session fails closed named.
  11 |  */
  12 | import { test, expect } from "@playwright/test";
  13 | 
  14 | export const journeyMeta = {
  15 |   id: "equityhub",
  16 |   surface: "ux",
  17 |   classification: "i3",
  18 | } as const;
  19 | 
  20 | const base = process.env.LIVE_PROOF_BASE_URL ?? "http://localhost:8787";
  21 | const cookie = process.env.LIVE_PROOF_COOKIE;
  22 | 
  23 | test.describe("equityhub journey (#8800)", () => {
  24 |   test.beforeEach(async ({ context }) => {
  25 |     expect(cookie, "LIVE_PROOF_COOKIE session required — fail closed, never skip").toBeTruthy();
  26 |     const [name, ...rest] = (cookie as string).split("=");
  27 |     await context.addCookies([{ name, value: rest.join("="), url: base }]);
  28 |   });
  29 | 
  30 |   test("role menus + Ctrl+K all EquityHub subtypes reachable", async ({ page }) => {
  31 |     await page.goto(`${base}/?tab=equity-hub`);
  32 |     await expect(page.getByText(/Equity Hub|Stocks/).first()).toBeVisible();
  33 |     await page.keyboard.press("Control+k");
  34 |     const palette = page.getByRole("dialog").or(page.locator("[data-ctrlk]"));
  35 |     await expect(palette.first()).toBeVisible();
  36 |     for (const subtype of [
  37 |       "Equities",
  38 |       "Run a new screen",
  39 |       "Market Research",
  40 |       "Patterns",
  41 |       "Opportunity Hunt",
  42 |       "Presets",
  43 |     ]) {
  44 |       await page.keyboard.press("Control+k");
  45 |       await page.keyboard.type(subtype);
  46 |       await expect(page.getByText(subtype).first()).toBeVisible();
  47 |       await page.keyboard.press("Escape");
  48 |     }
  49 |   });
  50 | 
  51 |   test("Run Yahoo-only scanned>0 or exact coded error verbatim", async ({ page }) => {
  52 |     await page.goto(`${base}/?tab=stock-screener-v2`);
  53 |     const run = page.getByRole("button", { name: /run/i }).first();
> 54 |     await expect(run).toBeVisible();
     |                       ^ Error: expect(locator).toBeVisible() failed
  55 |     await run.click();
  56 |     const outcome = page.getByText(/scanned|error|credit|subscribe/i).first();
  57 |     await expect(outcome).toBeVisible({ timeout: 120_000 });
  58 |     const text = (await outcome.textContent()) ?? "";
  59 |     const scanned = Number(text.match(/([\d,]+)\s+scanned/)?.[1]?.replace(/,/g, "") ?? "0");
  60 |     const coded = /[A-Z][A-Z0-9_]{3,}/.test(text);
  61 |     expect(
  62 |       scanned > 0 || coded,
  63 |       `silent zero / generic error is failure; outcome was: ${text}`,
  64 |     ).toBe(true);
  65 |     expect(text).not.toMatch(/try again later/i);
  66 |   });
  67 | 
  68 |   test("persona denial: consumer direct platform call denied + audited", async ({ request }) => {
  69 |     const res = await request.post(`${base}/api/v2/mcp/catalog`, {
  70 |       headers: { Cookie: cookie as string },
  71 |       failOnStatusCode: false,
  72 |     });
  73 |     // Denied (401/403 coded) or allowed for admin session — never 500/generic.
  74 |     expect([200, 401, 403]).toContain(res.status());
  75 |     if (res.status() !== 200) {
  76 |       const body = await res.text();
  77 |       expect(body).toMatch(/code|error/i);
  78 |     }
  79 |   });
  80 | });
  81 | 
```