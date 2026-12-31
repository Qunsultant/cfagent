// @vitest-environment node
/**
 * #8612 — the one generated operation-contract test component,
 * first consumer: SupraTap on the gateway registrar (#8599,
 * PR #8601). Cases are generated from the one definition +
 * schema (no second test schema, no hand list, no manual pin):
 * valid cases parse, invalid cases refuse, invariants hold,
 * permission matrix defaults to deny,
 *
 * Deterministic seeded property generation via
 * fast-check over seeds (SupraIVV #8526 toolset).
 *
 * Partial, named: today's SupraTap definition carries method/
 * path/description/inputSchema/outputSchema/operation/apiName/
 * mcpName/scope. Persona/audience, tenant binding, HITL,
 * audit, and immutable operationId wait for the #8578
 * definition contract — missingSecurityMetadata names them,
 * and strict mode fails closed until they land.
 */
import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  GenerationRunner,
  OPERATION_CONTRACT_OPTIONS,
  operationContractDefinitions,
  catalogueParityViolations,
  defaultGeneratorRegistry,
  generateOperationContractCases,
  generatePermissionCases,
  generateComponentContract,
  generatedOperationInvariants,
  missingSecurityMetadata,
  type OperationDefinition,
} from "../../../../src/supra/suprakit/generators/index";
import {
  SUPRATAP_CATALOGUE,
  SUPRATAP_OPERATIONS,
} from "../../../../src/supra/supratap/doors/indexListDoors";
import { PANEL_CONTRACTS } from "../../../../src/supra/supraexp/hubs/exphub/security/panelContracts.contractDefinition";

// One context (#8645): the same definitions + options the
// gen:all/gen:check generator script consumes.
const definitions: OperationDefinition[] = operationContractDefinitions(SUPRATAP_OPERATIONS);
const options = OPERATION_CONTRACT_OPTIONS;

describe("generated operation-contract component (#8612)", () => {
  it("generated valid cases parse and invalid cases refuse, for every seed", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (seed) => {
        const cases = generateOperationContractCases(definitions, {
          ...options,
          seed,
        });
        expect(cases.length).toBeGreaterThan(0);
        for (const testCase of cases) {
          const def = definitions.find((d) => `${d.method} ${d.path}` === testCase.operationKey);
          const result = def?.inputSchema.safeParse(testCase.input);
          expect(result?.success).toBe(testCase.kind === "valid");
        }
      }),
      { numRuns: 25 },
    );
  });

  it("is deterministic: same seed and definition, same cases", () => {
    expect(generateOperationContractCases(definitions, options)).toEqual(
      generateOperationContractCases(definitions, options),
    );
  });

  it("definition invariants and catalogue parity hold (declared = catalogued)", () => {
    expect(generatedOperationInvariants(definitions)).toEqual([]);
    expect(catalogueParityViolations(definitions, SUPRATAP_CATALOGUE)).toEqual([]);
  });

  it("permission matrix defaults to deny; only exact scope allows", () => {
    const matrix = generatePermissionCases(definitions);
    expect(matrix.length).toBe(definitions.length * 5);
    for (const entry of matrix) {
      expect(entry.expected).toBe(entry.persona === "exact-scope" ? "allow" : "deny");
    }
  });

  it("names the #8578-missing security metadata; strict mode fails closed", () => {
    const missing = missingSecurityMetadata(definitions);
    for (const field of ["persona", "audience", "tenantBound", "hitl", "audit", "operationId"]) {
      expect(missing.some((entry) => entry.includes(`missing ${field}`))).toBe(true);
    }
    expect(missing.some((entry) => entry.includes("missing scope"))).toBe(false);
    expect(() =>
      generateOperationContractCases(definitions, {
        ...options,
        strictSecurityMetadata: true,
      }),
    ).toThrow(/fail closed — missing security metadata/);
  });

  it("a complete definition passes strict mode; HITL proposer ≠ approver", () => {
    const complete: OperationDefinition[] = [
      {
        method: "post",
        path: "/api/v2/probe/complete",
        inputSchema: z.object({ value: z.string().min(1) }).strict(),
        outputSchema: z.object({ ok: z.boolean() }),
        scope: "write",
        persona: "operator",
        audience: "api",
        tenantBound: true,
        hitl: { proposerRole: "operator", approverRole: "admin" },
        audit: true,
        operationId: "probe.complete",
      },
    ];
    expect(missingSecurityMetadata(complete)).toEqual([]);
    expect(
      generateOperationContractCases(complete, {
        ...options,
        strictSecurityMetadata: true,
      }).length,
    ).toBeGreaterThan(0);
    const selfApproved = [
      {
        ...complete[0],
        hitl: { proposerRole: "admin", approverRole: "admin" },
      },
    ];
    expect(missingSecurityMetadata(selfApproved)).toContainEqual(
      expect.stringContaining("proposer must differ"),
    );
  });

  it("component contracts generate deterministically and fail closed (#9007)", () => {
    for (const definition of PANEL_CONTRACTS) {
      const artifact = generateComponentContract(definition);
      expect(generateComponentContract(definition)).toEqual(artifact);
      expect(readFileSync(artifact.path, "utf8")).toBe(artifact.content);
      for (const scenario of definition.scenarios) {
        expect(artifact.content).toContain(scenario.title);
      }
    }
    const [first] = PANEL_CONTRACTS;
    expect(() =>
      generateComponentContract({
        ...first,
        scenarios: [first.scenarios[0], first.scenarios[0]],
      }),
    ).toThrow(/fail closed — duplicate scenario title/);
    expect(() =>
      generateComponentContract({
        ...first,
        scenarios: [{ title: "assertion-less", steps: [{ kind: "render" }] }],
      }),
    ).toThrow(/fail closed — .*no assertion step/);
    expect(() =>
      generateComponentContract({ ...first, artifactPath: "tests/flat.test.tsx" }),
    ).toThrow(/fail closed — artifactPath/);
  });

  it("drift gate: generated artifact on disk equals regeneration", () => {
    const runner = new GenerationRunner(defaultGeneratorRegistry());
    const artifacts = runner.runAll({ definitions, options });
    const onDisk = new Map(
      artifacts.map((artifact) => [artifact.path, readFileSync(artifact.path, "utf8")]),
    );
    expect(runner.check({ definitions, options }, onDisk)).toEqual([]);
    const tampered = new Map(onDisk);
    for (const [path, content] of tampered) {
      tampered.set(path, `${content} `);
    }
    expect(runner.check({ definitions, options }, tampered)).toContainEqual(
      expect.stringContaining("drift from definition"),
    );
  });
});
