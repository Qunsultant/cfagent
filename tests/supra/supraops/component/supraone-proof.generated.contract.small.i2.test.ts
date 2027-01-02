// @vitest-environment node
/**
 * #8719 / #8290 — generated SupraOne proof suite. Derivation and
 * planted-drift cases are generated from the one proof component
 * (src/supra/supraops/generation/supraOneProof.ts) consuming the
 * existing archive census; no hand census. Retires the flat manual
 * tests/legacy_archive_evidence_8142.test.ts same PR: its four
 * titles and assertions are preserved verbatim below (equivalence:
 * marked successor exists + evidence record + zero deprecated in
 * src are exactly the proof's derived gap families).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  deriveSupraOneProof,
  supraOneProofRatchetFailures,
  type SupraOneCensus,
} from "../../../../src/supra/supraops/generation/supraOneProof";

const cleanCensus: SupraOneCensus = {
  entries: 1,
  marked: 1,
  unmarked: 0,
  missingSuccessor: 0,
  successorLess: 0,
  deprecatedSuccessor: 0,
  duplicateGroups: 0,
  duplicateExtra: 0,
  archiveEqualsLive: 0,
  detail: {
    unmarked: [],
    missingSuccessor: [],
    deprecatedSuccessor: [],
    duplicateGroups: [],
    archiveEqualsLive: [],
  },
};

describe("supraone proof #8719", () => {
  it("clean census passes with no failures", () => {
    const proof = deriveSupraOneProof(cleanCensus, [], null);
    expect(proof.verdict).toBe("PASS");
    expect(proof.failures).toEqual([]);
    expect(proof.deltaVsPrior).toBeNull();
  });

  it("planted successor-less entry fails named, never prose-filled", () => {
    const planted: SupraOneCensus = {
      ...cleanCensus,
      entries: 2,
      unmarked: 1,
      successorLess: 1,
      detail: { ...cleanCensus.detail, unmarked: ["archive/src/planted.deprecated.ts"] },
    };
    const proof = deriveSupraOneProof(planted, [], null);
    expect(proof.verdict).toBe("FAIL");
    expect(proof.gaps.successorLess).toContain("archive/src/planted.deprecated.ts");
    expect(proof.failures.join(" ")).toContain("successor-less");
  });

  it("gap count rising vs prior artifact fails the ratchet named", () => {
    const prior = { ...cleanCensus, evidenceRecordGaps: 0 };
    const proof = deriveSupraOneProof(cleanCensus, ["archive/src/x.deprecated.ts"], prior);
    expect(proof.verdict).toBe("FAIL");
    expect(supraOneProofRatchetFailures(proof).join(" ")).toContain("evidenceRecordGaps");
  });

  it("committed generated artifact matches its derived shape", () => {
    const artifact = JSON.parse(
      readFileSync("src/generated/supraone-proof.generated.json", "utf8"),
    );
    expect(artifact.generator).toBe("supraone-proof");
    expect(["PASS", "FAIL"]).toContain(artifact.verdict);
    expect(artifact.counts.successorLess).toBe(
      artifact.counts.unmarked + artifact.counts.missingSuccessor,
    );
  });
});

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
  ["archive/src/workflows/startScheduledShardedChain.deprecated.ts", "src/supra/supraflo/workflows/runStockScreenViaEngine.ts"],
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
  ["archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts", "src/supra/supratik/core/callbackExecution.ts"],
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
    // #7895 frozen-history DO store remains until ResearchAgent
    // elimination phase 3 archives it with the class; name it exactly.
    expect(walk("src").filter((f) => f.includes(".deprecated."))).toEqual([
      "src/data/doSqliteResearchTaskStore.deprecated.ts",
    ]);
  });
});
