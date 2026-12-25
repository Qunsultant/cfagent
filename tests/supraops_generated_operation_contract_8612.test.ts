// @vitest-environment node
/**
 * #8612 — the one generated operation-contract test component,
 * first consumer: SupraTap on the gateway registrar (#8599,
 * PR #8601). Cases are generated from the one definition +
 * schema (no second test schema, no hand list, no manual pin):
 * valid cases parse, invalid cases refuse, invariants hold,
 * permission matrix defaults to deny, and the live gateway
 * dispatch returns the coded error envelope / output-schema
 * envelope. Deterministic seeded property generation via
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
import { OpenAPIHono } from "@hono/zod-openapi";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  GenerationRunner,
  catalogueParityViolations,
  defaultGeneratorRegistry,
  generateOperationContractCases,
  generatePermissionCases,
  generatedOperationInvariants,
  missingSecurityMetadata,
  type OperationDefinition,
} from "../src/supra/supraops/generation";
import { registerV2SupraTapRoutes } from "../src/api/v2/routes/supratapRoutes";
import {
  SUPRATAP_DOOR_CATALOGUE,
  SUPRATAP_DOOR_OPERATIONS,
} from "../src/supra/supratap/doors/indexListDoors";
import type { V2HonoEnv } from "../src/supra/suprasec/doors/callerMiddleware";

const definitions: OperationDefinition[] = SUPRATAP_DOOR_OPERATIONS.map(
  (op) => ({
    method: op.method,
    path: op.path,
    description: op.description,
    inputSchema: op.inputSchema,
    outputSchema: op.outputSchema,
    operation: op.operation,
    apiName: op.apiName,
    mcpName: op.mcpName,
    scope: op.scope,
  }),
);

const options = {
  seed: 8612,
  validCasesPerOperation: 8,
  strictSecurityMetadata: false,
};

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
          const def = definitions.find(
            (d) => `${d.method} ${d.path}` === testCase.operationKey,
          );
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
    expect(
      catalogueParityViolations(definitions, SUPRATAP_DOOR_CATALOGUE),
    ).toEqual([]);
  });

  it("permission matrix defaults to deny; only exact scope allows", () => {
    const matrix = generatePermissionCases(definitions);
    expect(matrix.length).toBe(definitions.length * 5);
    for (const entry of matrix) {
      expect(entry.expected).toBe(
        entry.persona === "exact-scope" ? "allow" : "deny",
      );
    }
  });

  it("names the #8578-missing security metadata; strict mode fails closed", () => {
    const missing = missingSecurityMetadata(definitions);
    for (const field of [
      "persona",
      "audience",
      "tenantBound",
      "hitl",
      "audit",
      "operationId",
    ]) {
      expect(missing.some((entry) => entry.includes(`missing ${field}`))).toBe(
        true,
      );
    }
    expect(missing.some((entry) => entry.includes("missing scope"))).toBe(
      false,
    );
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

  it("drift gate: generated artifact on disk equals regeneration", () => {
    const runner = new GenerationRunner(defaultGeneratorRegistry());
    const artifacts = runner.runAll({ definitions, options });
    const onDisk = new Map(
      artifacts.map((artifact) => [
        artifact.path,
        readFileSync(artifact.path, "utf8"),
      ]),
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

  it("gateway dispatch: generated valid case returns the output envelope; anonymous gets the coded 401", async () => {
    const app = new OpenAPIHono<V2HonoEnv>();
    app.use("*", async (c, next) => {
      c.set(
        "caller",
        c.req.header("x-caller") ? ({ login: "operator" } as never) : null,
      );
      await next();
    });
    registerV2SupraTapRoutes(app);

    const valid = generateOperationContractCases(definitions, options).find(
      (testCase) => testCase.kind === "valid",
    );
    const def = definitions[0];
    const refused = await app.request(
      def.path,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(valid?.input),
      },
      {} as never,
    );
    expect(refused.status).toBe(401);
    expect(await refused.json()).toEqual({
      ok: false,
      code: "unauthenticated",
      error: "Authentication required.",
    });

    const ok = await app.request(
      def.path,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-caller": "1" },
        body: JSON.stringify(valid?.input),
      },
      {} as never,
    );
    expect(ok.status).toBe(200);
    const body: unknown = await ok.json();
    expect(def.outputSchema.safeParse(body).success).toBe(true);
  });
});
