/** @vitest-environment jsdom */
/**
 * Issue #7838 composition pin: generated sections are the rendered
 * EquityHub surface, not exported-but-unrendered. ScreenerResultsView
 * (rendered by EquityHub's Stocks tab and the manual result) renders
 * the generated opportunities + all-symbols table sections; legacy
 * panels remain only where classified custom (MorningDigest digest,
 * export toolbar, KPI/header) per EQUITY_SCREENER_SECTIONS.
 */
import { afterEach, describe, expect, it } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import { ScreenerResultsView, type ScreenerResultData } from "@supra/exp";
import { EQUITY_SCREENER_SECTIONS, SupraExpThemeProvider } from "@supra/exp";

const row = {
  symbol: "NVDA",
  companyName: "NVIDIA Corporation",
  lastPrice: 129,
  changePercent: 1,
  momentumScore: 80,
  rsi14: 55,
  source: "test",
  indicators: { screenScore: 90, dayAction: "up" },
  factorGrades: { value: "A", momentum: "A", quantRating: "Buy" },
  technicals: { gapPercent: 0.5, macdHistogram: 0.1, atr14: 2 },
};
const result = {
  success: true,
  trigger: "scheduled",
  timestamp: "2026-12-18T12:00:00.000Z",
  totalScanned: 1,
  matchedCount: 1,
  opportunities: [row],
  allStocks: [row],
} as unknown as ScreenerResultData;

let root: Root | null = null;
let container: HTMLDivElement | null = null;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe("EquityHub generated surface (#7838)", () => {
  it("renders generated opportunities + all-symbols sections", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <SupraExpThemeProvider>
          <ScreenerResultsView result={result} />
        </SupraExpThemeProvider>,
      );
    });
    const generated = container.querySelectorAll('[data-section-kind="generated"]');
    const ids = Array.from(generated).map((el) => el.getAttribute("data-section-id"));
    expect(ids).toContain("equityhub.opportunities-table");
    expect(ids).toContain("equityhub.all-symbols-table");
    expect(container.textContent).toContain("NVDA");
    // Composition record: both rendered ids are classified generated,
    // custom sections are digest/KPI-class only.
    for (const id of ids) {
      expect(EQUITY_SCREENER_SECTIONS.find((s) => s.id === id)?.kind).toBe("generated");
    }
    const custom = EQUITY_SCREENER_SECTIONS.filter((s) => s.kind === "custom").map((s) => s.id);
    expect(custom).toEqual(["equityhub.kpi-cards", "equityhub.run-digest"]);
  });

  it("EquityHub renders the surface carrying generated sections", () => {
    const hub = readFileSync(join(__dirname, "../src/client/EquityHub.tsx"), "utf8");
    expect(hub).toContain("<ScreenerResultsView");
    const view = readFileSync(
      join(
        __dirname,
        "../src/supra/supraexp/hubs/equityhub/run-report/custom/ScreenerResultsView.tsx",
      ),
      "utf8",
    );
    expect(view).toContain("GeneratedTableSection");
    expect(view).not.toContain("<Table");
  });
});
