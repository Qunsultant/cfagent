// @deprecated superseded-by: docs/architecture/domains/cicd/machinery-reference.md
/**
 * #8142 — legacy archive evidence: the 28 files archived in #8339
 * plus ScheduleRunLedgerPanel archived in #8371 plus the final 20
 * live-remainder files batch-cut-over in #8142 (CSS 11 #8368,
 * data/schema 8 #8369, SupraTik 1 #8370; canonical live homes carry
 * the unchanged bodies, every importer rewired) carry
 * machine-checkable superseded-by markers naming an existing
 * successor, are absent from src/, and the remaining live legacy
 * remainder is exactly 0. The retired
 * #3113 CSRF unit test is archived; its successor ingress test is
 * the live coverage.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const ARCHIVED: Array<[string, string]> = [
  ["archive/src/client/FeedsPanel.deprecated.tsx", "src/client/WorkflowJobsPanel.tsx"],
  ["archive/src/client/agentsPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/apiKeysPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/catalog/index.deprecated.ts", "src/supra/suprareg/client/index.ts"],
  ["archive/src/client/dataProvidersPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/docsAndReports.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/feedsFamily.deprecated.ts", "src/client/WorkflowJobsPanel.tsx"],
  ["archive/src/client/iaaaAdminPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/loggedInUsersPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/mcpEndpointsData.deprecated.ts", "src/client/mcpCatalog.ts"],
  ["archive/src/client/options/strategyLibrary.deprecated.ts", "src/supra/suprareg/client/strategyCatalogView.ts"],
  ["archive/src/client/roleGrantsPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/serviceTokensPanel.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/client/workflowRuns.deprecated.css", "src/client/components/ui/primitives.css"],
  ["archive/src/data/strategyProfilePorts.deprecated.ts", "src/supra/suprares/ports/strategyProfilePorts.ts"],
  ["archive/src/errors/errorAspects.deprecated.ts", "src/outcomes/outcomeAspects.ts"],
  ["archive/src/errors/errorCatalog.deprecated.json", "src/outcomes/outcomeCatalog.json"],
  ["archive/src/server/catalog.deprecated.ts", "src/supra/suprareg/index.ts"],
  ["archive/src/server/routes/handlers/catalog.deprecated.ts", "src/supra/suprareg/api/catalogRoutes.ts"],
  ["archive/src/services/researchStructureArms.deprecated.ts", "src/services/researchPipeline.ts"],
  ["archive/src/shared/optionsStrategyVocabulary.deprecated.ts", "src/supra/suprares/core/strategyVocabulary.ts"],
  ["archive/src/supra/suprares/assets/options/strategies/long_call.deprecated.json", "src/supra/suprares/assets/options/strategies/leaps_call.json"],
  ["archive/src/supra/suprares/assets/options/strategies/short_put.deprecated.json", "src/supra/suprares/assets/options/strategies/cash_secured_put.json"],
  ["archive/src/supra/suprares/migration/generator/generate-options-catalog.deprecated.ts", "src/supra/suprares/assets/options/strategies/leaps_call.json"],
  ["archive/src/supra/suprasec/core/throttle/csrf.deprecated.ts", "src/api/v2/app.ts"],
  ["archive/src/trading/options/strategies/catalog.deprecated.ts", "src/trading/options/strategies/catalogRuntime.ts"],
  ["archive/src/trading/setupCatalogOptionsFamilies.deprecated.ts", "src/supra/suprares/assets/options/strategies/call_debit_spread.json"],
  ["archive/src/workflows/startScheduledShardedChain.deprecated.ts", "src/workflows/runStockScreenViaEngine.ts"],
  ["archive/src/client/ScheduleRunLedgerPanel.deprecated.tsx", "src/client/WorkflowRunsPanel.tsx"],
  ["archive/src/client/accountPanels.deprecated.css", "src/client/accountPanels.css"],
  ["archive/src/client/agenticWalletPanel.deprecated.css", "src/client/agenticWalletPanel.css"],
  ["archive/src/client/options/optionsResearch.deprecated.css", "src/client/options/optionsResearch.css"],
  ["archive/src/client/options/strategyDiscovery.deprecated.css", "src/client/options/strategyDiscovery.css"],
  ["archive/src/client/optionsResearch.deprecated.css", "src/client/optionsResearch.css"],
  ["archive/src/client/portfolioRiskPanel.deprecated.css", "src/client/portfolioRiskPanel.css"],
  ["archive/src/client/reports.deprecated.css", "src/client/reports.css"],
  ["archive/src/client/scannerPanel.deprecated.css", "src/client/scannerPanel.css"],
  ["archive/src/client/stockCopilotPanel.deprecated.css", "src/client/stockCopilotPanel.css"],
  ["archive/src/client/styles.deprecated.css", "src/client/styles.css"],
  ["archive/src/client/workflowsHub.deprecated.css", "src/client/workflowsHub.css"],
  ["archive/src/data/migrationRunner.deprecated.ts", "src/data/migrationRunner.ts"],
  ["archive/src/data/migrations/index.deprecated.ts", "src/data/migrations/index.ts"],
  ["archive/src/data/schemaComponent/d1Catalogue.deprecated.ts", "src/data/schemaComponent/d1Catalogue.ts"],
  ["archive/src/data/schemaComponent/doCatalogue.deprecated.ts", "src/data/schemaComponent/doCatalogue.ts"],
  ["archive/src/data/schemaComponent/ormCatalogue.deprecated.ts", "src/data/schemaComponent/ormCatalogue.ts"],
  ["archive/src/data/schemaComponent/recreatePlanner.deprecated.ts", "src/data/schemaComponent/recreatePlanner.ts"],
  ["archive/src/data/schemaComponent/recreateRunner.deprecated.ts", "src/data/schemaComponent/recreateRunner.ts"],
  ["archive/src/data/schemaComponent/remainderCatalogue.deprecated.ts", "src/data/schemaComponent/remainderCatalogue.ts"],
  ["archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts", "src/supra/supratik/adapters/orchestratorDelegation.ts"],
];

describe("legacy archive evidence #8142", () => {
  it("49 archived: present in archive, absent in src, exact marker, successor exists", () => {
    expect(ARCHIVED).toHaveLength(49);
    for (const [archived, successor] of ARCHIVED) {
      expect(existsSync(archived), archived).toBe(true);
      expect(existsSync(archived.replace(/^archive\//, "")), archived).toBe(false);
      const body = readFileSync(archived, "utf8");
      expect(
        body.includes(`superseded-by: ${successor}`) ||
          body.includes(`"superseded-by": "${successor}"`),
        archived,
      ).toBe(true);
      expect(existsSync(successor), successor).toBe(true);
      expect(successor.includes(".deprecated."), successor).toBe(false);
    }
  });

  it("per-file §10 records present in census doc (49 + retired test)", () => {
    const census = readFileSync(
      "docs/plans/supraflo-migration-7948-census.md",
      "utf8",
    );
    for (const [archived] of ARCHIVED) {
      expect(census, archived).toContain(`Archival record: ${archived}`);
    }
    expect(census).toContain(
      "Archival record: archive/tests/iaaa_csrf_3113.deprecated.ts",
    );
  });

  it("retired csrf unit test archived, successor ingress test live, registry occupant gone", () => {
    expect(existsSync("tests/iaaa_csrf_3113.test.ts")).toBe(false);
    expect(existsSync("archive/tests/iaaa_csrf_3113.deprecated.ts")).toBe(true);
    expect(
      readFileSync("archive/tests/iaaa_csrf_3113.deprecated.ts", "utf8"),
    ).toContain("superseded-by: tests/csrf_hono_ingress_7387.test.ts");
    expect(existsSync("tests/csrf_hono_ingress_7387.test.ts")).toBe(true);
    expect(readFileSync("src/supra/suprasec/registry.ts", "utf8")).not.toContain(
      "csrf.deprecated.ts",
    );
  });

  it("remaining deprecated in src is exactly zero (#8142 batch)", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
      );
    expect(walk("src").filter((f) => f.includes(".deprecated.") )).toHaveLength(0);
  });
});
