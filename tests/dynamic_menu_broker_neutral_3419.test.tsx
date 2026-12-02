/**
 * Issue #3419 (epic #3416) â€” Dynamic broker menu enhancement and single active mode.
 *
 * What these tests defend:
 *   1. Only one mode per broker is active at a time (TEST vs PROD).
 *      For Alpaca: "ðŸ§ª Paper" vs "ðŸ”´ Live", labelled "Alpaca Â· Paper" / "Alpaca Â· Live".
 *      For E*TRADE: "ðŸ§ª Sandbox" vs "ðŸ”´ Live", labelled "E*TRADE Â· Sandbox" / "E*TRADE Â· Live".
 *   2. The dynamic menu buttons adapt to the selected broker without leaking
 *      E*TRADE OAuth wording or fake E*TRADE test account numbers onto Alpaca.
 *   3. Alpaca connection status reflects API key configuration, not E*TRADE OAuth state.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import ReactDOMServer from "react-dom/server";
import { SettingsMenu } from "../src/client/BrokerDynamicMenu";
import { ToastProvider } from "../src/client/components/ui";
import { setTenantProvidersStateForTest, resetTenantProvidersStateForTest } from "../src/client/tenantProviders";
import { setBrokerEnvironmentForTest } from "../src/client/brokerEnvironment";

/** Issue #5879: the environment is set on the module value, not passed
 * as a prop â€” the menu reads the one persisted selection. */
function renderMenu(env: "paper" | "live" = "paper", props: Partial<React.ComponentProps<typeof SettingsMenu>> = {}): string {
  setBrokerEnvironmentForTest(env);
  return ReactDOMServer.renderToString(
    React.createElement(
      ToastProvider,
      null,
      React.createElement(SettingsMenu, {
        userLogin: "test_user",
        userName: "Test User",
        initialOpen: true,
        ...props,
      }),
    ),
  );
}

function textOf(html: string): string {
  return html.split("<!-- -->").join("");
}

afterEach(() => {
  resetTenantProvidersStateForTest();
  setBrokerEnvironmentForTest("paper");
  vi.unstubAllGlobals();
});

describe("Sub-Issue 3 (#3419): Single Active Mode & Dynamic Broker Menu", () => {
  describe("Single active mode per broker", () => {
    it("renders Paper and Live for Alpaca, with only one active mode at a time (#3719 single toggle)", () => {
      setTenantProvidersStateForTest({ brokerId: "alpaca" });

      // TEST mode (Paper)
      const testHtml = renderMenu("paper");
      const testText = textOf(testHtml);
      expect(testText).toContain("ðŸ§ª Paper");
      expect(testText).not.toContain("ðŸ”´ Live");
      expect(testText).not.toContain("ðŸ§ª Sandbox");
      // Paper button has active class in TEST mode
      expect(testHtml).toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ§ª\s*Paper/);
      expect(testHtml).not.toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ”´\s*Live/);

      // PROD mode (Live)
      const prodHtml = renderMenu("live");
      const prodText = textOf(prodHtml);
      expect(prodText).not.toContain("ðŸ§ª Paper");
      expect(prodText).toContain("ðŸ”´ Live");
      // Live button has active class in PROD mode
      expect(prodHtml).toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ”´\s*Live/);
      expect(prodHtml).not.toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ§ª\s*Paper/);
    });

    it("renders Sandbox and Live for E*TRADE, with only one active mode at a time (#3719 single toggle)", () => {
      setTenantProvidersStateForTest({ brokerId: "etrade" });

      // TEST mode (Sandbox)
      const testHtml = renderMenu("paper");
      const testText = textOf(testHtml);
      expect(testText).toContain("ðŸ§ª Sandbox");
      expect(testText).not.toContain("ðŸ”´ Live");
      expect(testHtml).toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ§ª\s*Sandbox/);
      expect(testHtml).not.toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ”´\s*Live/);

      // PROD mode (Live)
      const prodHtml = renderMenu("live");
      const prodText = textOf(prodHtml);
      expect(prodText).not.toContain("ðŸ§ª Sandbox");
      expect(prodText).toContain("ðŸ”´ Live");
      expect(prodHtml).toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ”´\s*Live/);
      expect(prodHtml).not.toMatch(/btn-env-mini\s+active[^>]*>[^<]*ðŸ§ª\s*Sandbox/);
    });
  });

  describe("Broker dynamic adaptation and E*TRADE isolation", () => {
    it("adapts dynamic menu headers and badges to Alpaca", () => {
      setTenantProvidersStateForTest({ brokerId: "alpaca" });
      const html = renderMenu("paper");
      const text = textOf(html);

      expect(text).toContain("Alpaca Brokerage API");
      expect(text).toContain("Alpaca selected");
      expect(text).not.toContain("OAuth Session Active");
      expect(text).not.toContain("Connect E*TRADE");
      expect(text).not.toContain("E*TRADE Brokerage API");
    });

    it("does not fabricate an E*TRADE test account number on Alpaca", () => {
      setTenantProvidersStateForTest({ brokerId: "alpaca" });
      const html = renderMenu("paper", { account: null });
      const text = textOf(html);

      expect(text).not.toContain("â€¢â€¢â€¢â€¢4748");
    });

    it("presents E*TRADE controls when E*TRADE is the selected broker", () => {
      setTenantProvidersStateForTest({ brokerId: "etrade" });
      const html = renderMenu("paper");
      const text = textOf(html);

      expect(text).toContain("E*TRADE Brokerage API");
      expect(text).toContain("E*TRADE selected");
    });

    it("names the active broker and environment in the trigger tooltip", () => {
      // Alpaca Paper
      setTenantProvidersStateForTest({ brokerId: "alpaca" });
      const alpacaPaperHtml = renderMenu("paper", { initialOpen: false });
      expect(alpacaPaperHtml).toContain("Settings (Alpaca Â· Paper)");

      // Alpaca Live
      const alpacaLiveHtml = renderMenu("live", { initialOpen: false });
      expect(alpacaLiveHtml).toContain("Settings (Alpaca Â· Live)");

      // E*TRADE Sandbox
      setTenantProvidersStateForTest({ brokerId: "etrade" });
      const etradeSandboxHtml = renderMenu("paper", { initialOpen: false });
      expect(etradeSandboxHtml).toContain("Settings (E*TRADE Â· Sandbox)");

      // E*TRADE Live
      const etradeLiveHtml = renderMenu("live", { initialOpen: false });
      expect(etradeLiveHtml).toContain("Settings (E*TRADE Â· Live)");
    });
  });
});
