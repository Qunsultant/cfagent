/**
 * Hybrid creator (issue #9162; solution sections 16.1 D2, 16.7):
 * a typed builder producing a plain declarative definition object.
 * `defineCapability` is the one authoring entry; operations,
 * surfaces, blocks and pipelines are sections inside it, never
 * separate top-level define* definitions. The builder is thin by
 * design: inference + deep freeze, no hidden defaults that widen
 * permission, classification or ownership. Fail-closed verdicts
 * belong to the validator (validator/), which CI runs on every
 * discovered definition; scaffolding templates ride the creator
 * slice after the generator extraction (named residue, plan 2.7).
 */
import {
  REQUIRED_CLASSIFICATION_ASPECTS,
  type CapabilityDefinition,
  type ClassificationEntry,
  type NoneDeclaration,
} from "../definition/capabilityDefinition";

/** Explicit none-with-reason helper (standard 2.1/2.6/2.8.1). */
export const none = (reason: string): NoneDeclaration => ({ none: true, reason });

function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/**
 * Author one capability definition. Returns the same plain object,
 * deeply frozen: consumers derive, nobody mutates. Type inference
 * keeps the author's literal shape; the contract type is the
 * compile-time gate and the validator is the CI gate.
 */
export function defineCapability<T extends CapabilityDefinition>(definition: T): Readonly<T> {
  return deepFreeze(definition);
}

export interface ClassificationDefaults {
  /** Lane accountable for manual/residue aspects. */
  readonly ownerLane: string;
  /** Capability home manual parts live in, e.g. src/supra/suprares. */
  readonly manualHome: string;
  /** Generator identity once extraction lands; residue until then. */
  readonly generatorId: string;
  readonly generatorVersion: string;
  /** Successor slice that proves generated/hybrid bases. */
  readonly residueSuccessor: string;
  /** Per-aspect overrides keyed by aspectId. */
  readonly overrides?: Readonly<Record<string, Partial<ClassificationEntry>>>;
}

/**
 * Classification entries for every required aspect (standard
 * 2.8.4 defaults), honest about proof: generated/hybrid bases are
 * `residue` until the generator extraction lands with planted-
 * drift proof, manual aspects carry rationale/owner/home and a
 * terminal-or-migration target. Authors override per aspect with
 * recorded rationale; silence is impossible because the catalogue
 * is enumerated, not remembered.
 */
export function defaultClassification(
  defaults: ClassificationDefaults,
): readonly ClassificationEntry[] {
  return REQUIRED_CLASSIFICATION_ASPECTS.map((aspect) => {
    const base: ClassificationEntry = {
      aspectId: aspect.aspectId,
      classification: aspect.defaultClassification,
      generatedPart:
        aspect.defaultClassification === "manual-custom"
          ? none("manual-custom aspect: no generated part (standard 2.8.4)")
          : aspect.generatedPart,
      manualPart:
        aspect.defaultClassification === "generated"
          ? none("generated aspect: hand-editing the output is a defect (standard 2.8.1)")
          : aspect.manualPart,
      ...(aspect.defaultClassification === "hybrid"
        ? {
            enhancementSeam: {
              name: `${aspect.aspectId}.enhancement`,
              contract:
                "Manual enhancement lives only in its declared home, merges deterministically with the generated base, and cannot widen permission/schema/audience (standard 2.8.3 rule 4).",
            },
          }
        : {}),
      ...(aspect.defaultClassification !== "manual-custom"
        ? { generatorId: defaults.generatorId, generatorVersion: defaults.generatorVersion }
        : {}),
      ...(aspect.defaultClassification !== "generated"
        ? { manualHome: defaults.manualHome, manualOwnerLane: defaults.ownerLane }
        : {}),
      rationale:
        aspect.defaultClassification === "generated"
          ? "Derivable without judgment from declared fields (standard 2.8.3 criterion 1)."
          : aspect.defaultClassification === "manual-custom"
            ? "Judgment, algorithm or experience a generator cannot derive (standard 2.8.3 criterion 2)."
            : "Derivable base plus judgment enhancement through a declared seam (standard 2.8.3 criterion 3).",
      proofStatus: aspect.defaultClassification === "manual-custom" ? "proven" : "residue",
      migrationTarget:
        aspect.defaultClassification === "manual-custom"
          ? "terminal: judgment/algorithm/experience aspect reviewed on touch (standard 2.8.7)"
          : `proven generated base via ${defaults.residueSuccessor}`,
      ...(aspect.defaultClassification !== "manual-custom"
        ? { residueOwnerLane: defaults.ownerLane, residueSuccessor: defaults.residueSuccessor }
        : {}),
    };
    const override = defaults.overrides?.[aspect.aspectId];
    return override ? { ...base, ...override, aspectId: aspect.aspectId } : base;
  });
}
