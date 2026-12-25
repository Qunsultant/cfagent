/**
 * #8645 — the one operation-contract generation context.
 *
 * The generated operation-contract suite (#8612) and the
 * `gen:all`/`gen:check` generator script
 * (scripts/generate-operation-contract-tests.mjs) consume exactly
 * this mapping + options, derived from the one SupraTap door
 * definition — never a second hand mapping in the script or the
 * test. First consumer stays SupraTap (#8599); further families
 * register here as their definitions land (#8578 fields partial,
 * strict mode fails closed in the generator).
 */
import { SUPRATAP_DOOR_OPERATIONS } from "../../supratap/doors/indexListDoors";
import { GenerationRunner, defaultGeneratorRegistry, type GeneratedArtifact } from "./generator";
import type { GenerationOptions, OperationDefinition } from "./operationContractGenerator";

export const OPERATION_CONTRACT_DEFINITIONS: OperationDefinition[] = SUPRATAP_DOOR_OPERATIONS.map(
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

export const OPERATION_CONTRACT_OPTIONS: GenerationOptions = {
  seed: 8612,
  validCasesPerOperation: 8,
  strictSecurityMetadata: false,
};

/** Every artifact the registered generators emit for this context. */
export function operationContractArtifacts(): GeneratedArtifact[] {
  return new GenerationRunner(defaultGeneratorRegistry()).runAll({
    definitions: OPERATION_CONTRACT_DEFINITIONS,
    options: OPERATION_CONTRACT_OPTIONS,
  });
}
