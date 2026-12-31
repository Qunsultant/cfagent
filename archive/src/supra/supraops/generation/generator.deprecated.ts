/**
 * superseded-by: src/supra/suprakit/generators/generator.ts
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/generator.ts.
 */
/**
 * Issue #8612 — the one Generator contract of the CDO-designed
 * generation pipeline (#8163, CTO-mbshr single owner #8116).
 * Every generation module (catalogue/census/barrels #8116,
 * operation-contract tests #8612, future modules) implements
 * this contract, registers in the one GeneratorRegistry, and
 * is run by the one GenerationRunner: `gen:all` regenerates,
 * `gen:check` is the CI drift gate. No lane builds its own
 * runner or generator; enhance the registered module in place.
 */
import {
  GenerationError,
  generateOperationContractCases,
  generatedOperationInvariants,
  generatePermissionCases,
  missingSecurityMetadata,
} from "./operationContractGenerator";
import { componentContractGenerator } from "./componentContractGenerator";
import { codeownersGenerator } from "./codeownersGenerator";
import type { GeneratedArtifact, GenerationContext, Generator } from "./generatorContract";

export type { GeneratedArtifact, GenerationContext, Generator } from "./generatorContract";

/** The one registry of generators. Duplicate ids fail closed. */
export class GeneratorRegistry {
  readonly #generators = new Map<string, Generator>();

  register(generator: Generator): this {
    if (this.#generators.has(generator.id)) {
      throw new GenerationError(
        `generator ${generator.id}: duplicate registration — one implementation, enhance it in place`,
      );
    }
    this.#generators.set(generator.id, generator);
    return this;
  }

  list(): Generator[] {
    return [...this.#generators.values()];
  }
}

/**
 * The one runner. `runAll` regenerates every artifact;
 * `check` is the drift gate — any divergence between the
 * generated content and what is on disk fails, naming the
 * artifact. Hand-edited generated files are drift by
 * definition (SupraIVV deterministic hand-edit drift).
 */
export class GenerationRunner {
  constructor(private readonly registry: GeneratorRegistry) {}

  runAll(context: GenerationContext): GeneratedArtifact[] {
    return this.registry.list().flatMap((generator) => generator.generate(context));
  }

  check(context: GenerationContext, onDisk: ReadonlyMap<string, string>): string[] {
    const drift: string[] = [];
    for (const artifact of this.runAll(context)) {
      const existing = onDisk.get(artifact.path);
      if (existing === undefined) {
        drift.push(`${artifact.path}: generated artifact missing — run gen:all`);
      } else if (existing !== artifact.content) {
        drift.push(
          `${artifact.path}: drift from definition — regenerate with gen:all, never hand-edit`,
        );
      }
    }
    return drift;
  }
}

/**
 * The operation-contract test generator (#8612): emits the
 * generated cases/invariants artifact for a definition
 * registry. The consuming suite executes the same generation
 * in-process (seeded, deterministic) and asserts REST/MCP
 * parity, permission refusals, and the coded error envelope
 * against the live gateway; this artifact is the drift-pinned
 * record of what the definition generates today.
 */
export const operationContractGenerator: Generator = {
  id: "operation-contract-tests",
  generate(context) {
    const cases = generateOperationContractCases(context.definitions, context.options);
    const record = {
      generator: "operation-contract-tests",
      seed: context.options.seed,
      cases,
      permissionCases: generatePermissionCases(context.definitions),
      invariantViolations: generatedOperationInvariants(context.definitions),
      missingSecurityMetadata: missingSecurityMetadata(context.definitions),
    };
    return [
      {
        path: "src/generated/operation-contract-cases.generated.json",
        content: `${JSON.stringify(record, null, 2)}\n`,
      },
    ];
  },
};

/** Registry with every generation module registered exactly once. */
export function defaultGeneratorRegistry(): GeneratorRegistry {
  return new GeneratorRegistry()
    .register(operationContractGenerator)
    .register(componentContractGenerator)
    .register(codeownersGenerator);
}
