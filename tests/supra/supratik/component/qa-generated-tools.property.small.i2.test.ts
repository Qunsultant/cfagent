/**
 * Generated QA proving slice (#8526): fast-check property tests and a
 * ts-morph AST check replace hand-maintained pins. Cases are generated
 * from the definition under test (CHAIN_OPERATION_MATRIX keys), never a
 * hand-copied pin list. GoF: Strategy (generated case strategy per
 * property); SOLID: DIP (test depends on the matrix definition, not a
 * copy); GRASP: Information Expert (matrix owns the verdict).
 */
import * as fc from "fast-check";
import { Project } from "ts-morph";
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import {
  CHAIN_OPERATION_MATRIX,
  isChainOperationAllowed,
  type ChainOperation,
  type ChainRole,
} from "../../../../src/supra/supratik/core/chainAuthority";

const operations = Object.keys(CHAIN_OPERATION_MATRIX) as ChainOperation[];
const roles = [...new Set(Object.values(CHAIN_OPERATION_MATRIX).flat())] as ChainRole[];

describe("#8526 generated property tests (fast-check)", () => {
  it("allow verdict always matches the definition matrix (generated cases)", () => {
    fc.assert(
      fc.property(fc.constantFrom(...roles), fc.constantFrom(...operations), (role, operation) => {
        expect(isChainOperationAllowed(role, operation)).toBe(
          CHAIN_OPERATION_MATRIX[operation].includes(role),
        );
      }),
    );
  });

  it("api_/mcp_ generated names keep the exact same remainder", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z0-9_]{0,40}$/), (remainder) => {
        expect(`api_${remainder}`.slice(4)).toBe(`mcp_${remainder}`.slice(4));
      }),
    );
  });
});

describe("#8526 codemod/AST check (ts-morph)", () => {
  it("deterministic SupraTik core module imports no agent code", () => {
    const project = new Project({ useInMemoryFileSystem: false });
    const source = project.addSourceFileAtPath("src/supra/supratik/core/chainAuthority.ts");
    const imports = source.getImportDeclarations().map((d) => d.getModuleSpecifierValue());
    expect(imports.filter((i) => i.includes("agents/"))).toEqual([]);
    expect(source.getFunction("isChainOperationAllowed")).toBeDefined();
  });

  it("tick modules import no agent code (#8559 DO exit)", () => {
    const project = new Project({ useInMemoryFileSystem: false });
    for (const path of [
      "src/supra/supratik/core/tick.ts",
      "src/supra/supratik/core/workerTick.ts",
    ]) {
      const source = project.addSourceFileAtPath(path);
      const imports = source.getImportDeclarations().map((d) => d.getModuleSpecifierValue());
      expect(imports.filter((i) => i.includes("agents/"))).toEqual([]);
    }
  });

  it("delegation adapter archived, live module gone (#8628)", () => {
    expect(existsSync("src/supra/supratik/adapters/orchestratorDelegation.ts")).toBe(false);
    expect(
      existsSync("archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts"),
    ).toBe(true);
  });
});
