import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(__dirname, "..");

describe("Issue #1793 — Screener Presets Layout and Report Persistence", () => {
  it("the store stage generates the full document set via the one generation module before the canonical store (#5828)", () => {
    // #5828: persistRun is deleted with the ScreenerAgent DO; the
    // store stage is the live home. Issue #2911 (G4) intent is
    // unchanged — the full set through the one generation module,
    // before the canonical store — with no DO LATEST/HISTORY cache
    // writes (canonical D1 is the read surface; latest-pointer
    // keys live on the doors).
    expect(existsSync(path.join(repoRoot, "src/agents/screener-agent.ts"))).toBe(false);
    const src = readFileSync(path.join(repoRoot, "src/services/screenerStageServices.ts"), "utf-8");
    const start = src.indexOf("async screenStoreStage(");
    expect(start).toBeGreaterThan(-1);
    const storeStage = src.slice(start);

    const moduleIndex = storeStage.indexOf("await generateStockReportArtifacts({");
    const formatsIndex = storeStage.indexOf('formats: ["pdf", "xlsx", "csv"]');
    const storeIndex = storeStage.indexOf("await input.storeReport(payload, state.userLogin)");

    expect(moduleIndex).toBeGreaterThan(-1);
    expect(formatsIndex).toBeGreaterThan(moduleIndex);
    expect(storeIndex).toBeGreaterThan(formatsIndex);
    expect(storeStage).not.toContain("this.ctx.storage.put(LATEST_KEY");
    expect(storeStage).not.toContain("HISTORY_KEY");

    const doors = readFileSync(
      path.join(repoRoot, "src/supra/suprares/doors/screenerDoors.ts"),
      "utf-8",
    );
    // #8007: the latest-key literals live in the core artifact plan;
    // the doors consume them by name.
    expect(doors).toContain("SCREENER_LATEST_KEYS.screenerPdf");
    const artifactPlan = readFileSync(
      path.join(repoRoot, "src/supra/suprares/core/screenerArtifactPlan.ts"),
      "utf-8",
    );
    expect(artifactPlan).toContain('screenerPdf: "screener:latest.pdf"');
  });

  it("EquityHub wraps preset manager and criteria panel in full-width responsive deck (#2896)", () => {
    const src = readFileSync(path.join(repoRoot, "src/client/EquityHub.tsx"), "utf-8");
    // The bespoke `screener-criteria-presets-deck` div is a responsive
    // Grid after the #3051 primitives migration (autofit-lg is
    // minmax(360px, 1fr), the old deck's grid); the preset manager and
    // criteria panel still sit inside one deck, preset first.
    const presetIndex = src.indexOf("<ScreenerPresetManager");
    expect(presetIndex).toBeGreaterThan(-1);
    const deckIndex = src.lastIndexOf('<Grid autoFit minColumnWidth="lg" gap="2">', presetIndex);
    expect(deckIndex).toBeGreaterThan(-1);
    expect(deckIndex).toBeLessThan(presetIndex);
    const criteriaIndex = src.indexOf("<StockCriteriaPanel", presetIndex);
    expect(criteriaIndex).toBeGreaterThan(presetIndex);
    const deckClose = src.indexOf("</Grid>", criteriaIndex);
    expect(deckClose).toBeGreaterThan(criteriaIndex);
  });

  it("RawContractsScreener wraps preset manager and options criteria panel in full-width deck", () => {
    const src = readFileSync(
      path.join(repoRoot, "src/client/options/RawContractsScreener.tsx"),
      "utf-8",
    );
    // Same responsive-Grid deck as EquityHub after #3051 (a bare <div>
    // here would stack the panels; the deck keeps them side-by-side).
    const presetIndex = src.indexOf("<ScreenerPresetManager");
    expect(presetIndex).toBeGreaterThan(-1);
    const deckIndex = src.lastIndexOf('<Grid autoFit minColumnWidth="lg" gap="2">', presetIndex);
    expect(deckIndex).toBeGreaterThan(-1);
    expect(deckIndex).toBeLessThan(presetIndex);
    const criteriaIndex = src.indexOf("<OptionsCriteriaPanel", presetIndex);
    expect(criteriaIndex).toBeGreaterThan(presetIndex);
    const deckClose = src.indexOf("</Grid>", criteriaIndex);
    expect(deckClose).toBeGreaterThan(criteriaIndex);
  });

  it("EquityHub manualResult retains full report and quote trace metadata (#2896)", () => {
    const src = readFileSync(path.join(repoRoot, "src/client/EquityHub.tsx"), "utf-8");
    expect(src).toContain("pdfStatus: (data as any).pdfStatus");
    expect(src).toContain("pdfError: (data as any).pdfError");
    expect(src).toContain("xlsxKey: (data as any).xlsxKey");
    expect(src).toContain("xlsxUrl: (data as any).xlsxUrl");
    expect(src).toContain("quoteTrace: (data as any).quoteTrace");
    expect(src).toContain("void loadAuto()");
  });

  it("ScreenerPresetManager renders modern preset list and inline save bar", () => {
    const src = readFileSync(path.join(repoRoot, "src/client/ScreenerPresetManager.tsx"), "utf-8");
    // The bespoke `preset-list-container` / `preset-list-item` /
    // `preset-save-bar` classes are gone after the #3051 primitives
    // migration: the list is a Stack of per-preset Cards, the save bar
    // a Flex with the name input and Save preset button.
    const listIndex = src.indexOf('<Stack gap="2">');
    expect(listIndex).toBeGreaterThan(-1);
    expect(src.indexOf("visible.map((preset) => (", listIndex)).toBeGreaterThan(listIndex);
    expect(src.indexOf('<Card key={preset.id} padding="sm">', listIndex)).toBeGreaterThan(
      listIndex,
    );
    const saveIndex = src.indexOf('<Flex gap="2" align="end" wrap>', listIndex);
    expect(saveIndex).toBeGreaterThan(listIndex);
    expect(src.indexOf('id="preset-manager-name"', saveIndex)).toBeGreaterThan(saveIndex);
    expect(src.indexOf("Save preset", saveIndex)).toBeGreaterThan(saveIndex);
  });

  it("StockCriteriaPanel applies active styling and primary variant to enabled criteria", () => {
    // #8015: rows generate in the one ScreenerCriteriaPanel (SupraRes home).
    const src = readFileSync(
      path.join(repoRoot, "src/supra/suprares/components/ScreenerCriteriaPanel.tsx"),
      "utf-8",
    );
    // The bespoke `stock-criteria-row … is-enabled` class is gone after
    // the #3051 primitives migration; rows are Flex rows whose toggle
    // Button carries the enabled treatment — primary variant and
    // aria-pressed — so enabled criteria still read as active.
    expect(src).toContain('<Flex gap="2" align="center" key={field.key}>');
    expect(src).toContain('variant={state.enabled ? "primary" : "secondary"}');
    expect(src).toContain("aria-pressed={state.enabled}");
  });

  it("ScreenerResultsView surfaces RegeneratePdfButton and off-market hours notice", () => {
    const src = readFileSync(
      path.join(
        repoRoot,
        "src/supra/supraexp/hubs/equityhub/run-report/custom/ScreenerResultsView.tsx",
      ),
      "utf-8",
    );
    expect(src).toContain("<RegeneratePdfButton");
    expect(src).toContain("Off-market hours (live feed closed)");
  });
});
