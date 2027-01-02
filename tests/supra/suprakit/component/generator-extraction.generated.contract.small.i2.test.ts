// @vitest-environment node
/**
 * Generation: generated from the SupraKit generator registry and
 * the Stock Screener v2 capability definition (issue #9170,
 * solution section 16.12 step 3): registry census cases are
 * derived from defaultGeneratorRegistry, planted-drift cases from
 * GenerationRunner.check over the catalogue projection, and
 * fail-closed cases by mutating the reference definition.
 * Hand-written cases cover only invariants generation cannot
 * derive (equivalence of moved generators is proven by gen:check
 * in CI over the existing generated outputs).
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { describe, expect, it } from "vitest";
import {
  GenerationRunner,
  capabilityCatalogueGenerator,
  defaultGeneratorRegistry,
  generateOperationContractCases,
  projectCapabilityCatalogue,
} from "../../../../src/supra/suprakit/generators/index";
import { STOCK_SCREENER_DEFINITION } from "../../../../src/supra/suprares/core/stockScreenerDefinition";

const options = { seed: 9170, validCasesPerOperation: 0, strictSecurityMetadata: false };
const context = {
  definitions: [],
  capabilityDefinitions: [STOCK_SCREENER_DEFINITION],
  options,
};

describe("SupraKit generator extraction (#9170)", () => {
  it("registry carries the moved generators plus the catalogue projection, exactly once", () => {
    const ids = defaultGeneratorRegistry()
      .list()
      .map((generator) => generator.id);
    expect(ids).toEqual([
      "operation-contract-tests",
      "component-contract-tests",
      "codeowners",
      "capability-catalogue",
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("Screener catalogue projection derives from the defineCapability definition", () => {
    const artifact = projectCapabilityCatalogue([STOCK_SCREENER_DEFINITION]);
    expect(artifact.path).toBe("src/generated/capability-catalogue.generated.json");
    const record = JSON.parse(artifact.content) as {
      generator: string;
      entries: Array<Record<string, any>>;
    };
    expect(record.generator).toBe("capability-catalogue");
    expect(record.entries).toHaveLength(1);
    const entry = record.entries[0];
    expect(entry.slug).toBe(STOCK_SCREENER_DEFINITION.identity.slug);
    expect(entry.capability).toBe(STOCK_SCREENER_DEFINITION.identity.capability);
    expect(entry.operations).toHaveLength(STOCK_SCREENER_DEFINITION.operations.length);
    for (const [index, operation] of STOCK_SCREENER_DEFINITION.operations.entries()) {
      expect(entry.operations[index].operationId).toBe(operation.operationId);
      expect(entry.operations[index].mcpName).toBe(operation.operationId.replace(/^api_/, "mcp_"));
      expect(entry.operations[index].permissionScope).toBe(operation.permission.scope);
    }
    // Deterministic: same definition, byte-identical artifact.
    expect(projectCapabilityCatalogue([STOCK_SCREENER_DEFINITION]).content).toBe(artifact.content);
  });

  it("generated catalogue on disk matches the projection (drift gate)", () => {
    const artifact = projectCapabilityCatalogue([STOCK_SCREENER_DEFINITION]);
    const onDisk = readFileSync(new URL(`../../../../${artifact.path}`, import.meta.url), "utf8");
    expect(onDisk).toBe(artifact.content);
  });

  it("planted drift fails the runner check naming the artifact", () => {
    const runner = new GenerationRunner(defaultGeneratorRegistry());
    const artifacts = runner.runAll(context);
    const catalogue = artifacts.find(
      (artifact) => artifact.path === "src/generated/capability-catalogue.generated.json",
    );
    expect(catalogue).toBeDefined();
    const clean = new Map(artifacts.map((artifact) => [artifact.path, artifact.content]));
    expect(runner.check(context, clean)).toEqual([]);
    const planted = new Map(clean);
    planted.set(catalogue!.path, `${catalogue!.content} `);
    const drift = runner.check(context, planted);
    expect(drift).toHaveLength(1);
    expect(drift[0]).toContain("capability-catalogue.generated.json: drift");
    const missing = new Map(clean);
    missing.delete(catalogue!.path);
    expect(runner.check(context, missing)[0]).toContain("missing");
  });

  it("catalogue generator emits nothing when no definition is injected", () => {
    expect(capabilityCatalogueGenerator.generate({ definitions: [], options })).toEqual([]);
  });

  // Generated fail-closed mutations of the reference definition:
  // missing identity, operations or permission denies projection.
  for (const [name, mutate] of [
    ["identity slug", (def: any) => (def.identity.slug = "")],
    ["operations", (def: any) => (def.operations = [])],
    ["operation permission", (def: any) => delete def.operations[0].permission],
    ["operation identity", (def: any) => (def.operations[0].operationId = "hand_named")],
  ] as const) {
    it(`fail-closed: missing/invalid ${name} refuses projection`, () => {
      const def = JSON.parse(JSON.stringify(STOCK_SCREENER_DEFINITION));
      mutate(def);
      expect(() => projectCapabilityCatalogue([def])).toThrow(/capability-catalogue/);
    });
  }

  it("Screener catalogue aspect is proven, other generated residue stays residue", () => {
    const byAspect = new Map(
      STOCK_SCREENER_DEFINITION.classification.map((entry) => [entry.aspectId, entry]),
    );
    const catalogue = byAspect.get("governance.catalogue-codeowners-census");
    expect(catalogue?.proofStatus).toBe("proven");
    expect(catalogue?.generatorId).toBe("capability-catalogue");
    expect(catalogue?.driftProof).toContain("gen:check");
    const residue = STOCK_SCREENER_DEFINITION.classification.filter(
      (entry) => entry.proofStatus === "residue",
    );
    expect(residue.length).toBeGreaterThan(0);
    expect(residue.every((entry) => entry.aspectId !== catalogue?.aspectId)).toBe(true);
  });

  it("preserved-contract generator is wired in gen lines and artifacts exist (#9096)", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    for (const line of ["gen", "gen:all", "gen:check"]) {
      expect(pkg.scripts[line]).toContain(
        "src/supra/suprakit/generators/generate-preserved-contract-tests.mjs",
      );
    }
    const cfg = JSON.parse(readFileSync("config/preserved-contract-tests.json", "utf8"));
    expect(cfg.artifacts.length).toBeGreaterThan(0);
    for (const artifact of cfg.artifacts) {
      expect(readFileSync(artifact.path, "utf8")).toContain(
        "generate-preserved-contract-tests.mjs",
      );
    }
  });
});

describe("generated valid cases respect exclusive numeric bounds", () => {
  it("zod positive() fields never generate zero", () => {
    const inputSchema = z
      .object({
        shardSize: z.number().int().positive(),
        freshnessBudgetMs: z.number().int().positive(),
        ratio: z.number().positive().max(1),
      })
      .strict();
    const definitions = [
      {
        method: "post",
        path: "/api/v2/probe/positive",
        inputSchema,
        outputSchema: z.object({ ok: z.boolean() }),
        scope: "write",
      },
    ] as never;
    for (let seed = 0; seed < 50; seed++) {
      const cases = generateOperationContractCases(definitions, {
        seed,
        validCasesPerOperation: 3,
        strictSecurityMetadata: false,
      });
      for (const testCase of cases.filter((c) => c.kind === "valid")) {
        expect(inputSchema.safeParse(testCase.input).success).toBe(true);
      }
    }
  });
});
