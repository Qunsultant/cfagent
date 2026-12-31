/**
 * superseded-by: src/supra/suprakit/generators/operationContractDefinitions.ts
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/operationContractDefinitions.ts.
 */
/**
 * #8645 — the one operation-contract generation context.
 *
 * The generated operation-contract suite (#8612) and the
 * `gen:all`/`gen:check` generator script
 * (scripts/generate/generate-operation-contract-tests.mjs) consume exactly
 * this mapping + options, derived from the one door definition
 * registry each consumer injects — never a second hand mapping in
 * the script or the test, and no capability import here (DIP:
 * definitions injected, architecture gate capability-barrel-only).
 * First consumer stays SupraTap (#8599); further families inject
 * their registries as definitions land (#8578 fields partial,
 * strict mode fails closed in the generator).
 */
import { GenerationRunner, defaultGeneratorRegistry } from "./generator";
import type { ComponentContractDefinition, GeneratedArtifact } from "./generatorContract";
import type { GenerationOptions, OperationDefinition } from "./operationContractGenerator";

export const OPERATION_CONTRACT_OPTIONS: GenerationOptions = {
  seed: 8612,
  validCasesPerOperation: 8,
  strictSecurityMetadata: false,
};

/** Project a door registry onto the one operation definition. */
export function operationContractDefinitions(
  operations: readonly OperationDefinition[],
): OperationDefinition[] {
  return operations.map((op) => ({
    method: op.method,
    path: op.path,
    description: op.description,
    inputSchema: op.inputSchema,
    outputSchema: op.outputSchema,
    operation: op.operation,
    apiName: op.apiName,
    mcpName: op.mcpName,
    scope: op.scope,
  }));
}

/** Every artifact the registered generators emit for a registry. */
export function operationContractArtifacts(
  operations: readonly OperationDefinition[],
  componentContracts: readonly ComponentContractDefinition[] = [],
): GeneratedArtifact[] {
  return new GenerationRunner(defaultGeneratorRegistry()).runAll({
    definitions: operationContractDefinitions(operations),
    componentContracts,
    options: OPERATION_CONTRACT_OPTIONS,
  });
}
