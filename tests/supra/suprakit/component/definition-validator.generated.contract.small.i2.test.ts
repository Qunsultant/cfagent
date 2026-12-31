// @vitest-environment node
/**
 * Generation: generated from the SupraKit diagnostic + aspect
 * catalogue (issue #9162, standard sections 2.6/2.7/2.8):
 * planted-invalid cases are derived per required aspect and per
 * diagnostic family, plus fast-check property mutations of the
 * Stock Screener v2 reference definition. Hand-written cases cover
 * only invariants generation cannot derive (schema drift pin,
 * operation-reference drift against the live defineOperation doors,
 * census counts). Retired equivalent manual test named in the PR
 * Generation line, titles preserved below.
 */
import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  CAPABILITY_SECTION_KEYS,
  REQUIRED_CLASSIFICATION_ASPECTS,
  capabilityDefinitionJsonSchema,
  classificationCensus,
  defineCapability,
  validateCapabilityDefinition,
  type CapabilityDefinition,
  type ValidatorVocabulary,
} from "../../../../src/supra/suprakit/index";
import { STOCK_SCREENER_DEFINITION } from "../../../../src/supra/suprares/core/stockScreenerDefinition";
import { SCREENER_DOOR_DEFINITIONS } from "../../../../src/supra/suprares/core/screenerOperations";
import { FEED_JOB_DEFAULTS, resolveFeedJobConfig } from "@supra/tap";

const config = JSON.parse(
  readFileSync(new URL("../../../../config/definition-validator.json", import.meta.url), "utf8"),
) as { suprakit: ValidatorVocabulary };
const vocab = config.suprakit;

const clone = (): Record<string, any> =>
  JSON.parse(JSON.stringify(STOCK_SCREENER_DEFINITION)) as Record<string, any>;
const codes = (def: unknown, options?: Parameters<typeof validateCapabilityDefinition>[2]) =>
  validateCapabilityDefinition(def, vocab, options).map((d) => d.code);

describe("SupraKit definition validator (#9162)", () => {
  it("Stock Screener v2 reference definition validates fail-closed clean", () => {
    expect(validateCapabilityDefinition(STOCK_SCREENER_DEFINITION, vocab)).toEqual([]);
    expect(Object.isFrozen(STOCK_SCREENER_DEFINITION)).toBe(true);
  });

  it("defineCapability is a thin inference builder returning the frozen plain object", () => {
    const def = defineCapability(clone() as CapabilityDefinition);
    expect(def.identity.slug).toBe(STOCK_SCREENER_DEFINITION.identity.slug);
    expect(Object.isFrozen(def)).toBe(true);
    expect(Object.isFrozen(def.ownership)).toBe(true);
  });

  // Generated planted-invalid: every section removed in turn must
  // fail with the section code (silence never means not applicable).
  for (const section of CAPABILITY_SECTION_KEYS) {
    it(`planted-invalid: missing section ${section} is rejected`, () => {
      const def = clone();
      delete def[section];
      expect(codes(def)).toContain("CAP_SECTION_MISSING");
    });
  }

  // Generated planted-invalid: every required classification aspect
  // removed in turn must fail CLASS_UNCLASSIFIED (section 2.8.6).
  for (const aspect of REQUIRED_CLASSIFICATION_ASPECTS) {
    it(`planted-invalid: unclassified aspect ${aspect.aspectId} is rejected`, () => {
      const def = clone();
      def.classification = def.classification.filter(
        (entry: any) => entry.aspectId !== aspect.aspectId,
      );
      expect(codes(def)).toContain("CLASS_UNCLASSIFIED");
    });
  }

  it("planted-invalid: ownership silence and none-without-reason are rejected", () => {
    const missing = clone();
    delete missing.ownership.product;
    expect(codes(missing)).toContain("OWN_FIELD_MISSING");
    const noneNoReason = clone();
    noneNoReason.ownership.feature = { none: true, reason: " " };
    expect(codes(noneNoReason)).toContain("OWN_NONE_NO_REASON");
    const unknownLane = clone();
    unknownLane.ownership.capability.ownerLane = "XXX-unknown";
    expect(codes(unknownLane)).toContain("OWN_LANE_UNKNOWN");
    const badDomain = clone();
    badDomain.ownership.reviewDomain = "no-such-domain";
    expect(codes(badDomain)).toContain("OWN_REVIEW_DOMAIN_UNRESOLVED");
  });

  it("planted-invalid: classification class rules carry CLASS_* codes", () => {
    const noGenerator = clone();
    const generated = noGenerator.classification.find(
      (entry: any) => entry.classification === "generated",
    );
    delete generated.generatorId;
    expect(codes(noGenerator)).toContain("CLASS_GENERATED_NO_GENERATOR");

    const driftUnproven = clone();
    const claimed = driftUnproven.classification.find(
      (entry: any) => entry.classification === "generated",
    );
    claimed.proofStatus = "proven";
    delete claimed.driftProof;
    expect(codes(driftUnproven)).toContain("CLASS_GENERATED_DRIFT_UNPROVEN");

    const manualNoRationale = clone();
    const manual = manualNoRationale.classification.find(
      (entry: any) => entry.classification === "manual-custom",
    );
    manual.rationale = "";
    expect(codes(manualNoRationale)).toContain("CLASS_MANUAL_NO_RATIONALE");

    const manualNoHome = clone();
    const manual2 = manualNoHome.classification.find(
      (entry: any) => entry.classification === "manual-custom",
    );
    delete manual2.manualHome;
    expect(codes(manualNoHome)).toContain("CLASS_MANUAL_NO_OWNER_HOME");

    const hybridNoSeam = clone();
    const hybrid = hybridNoSeam.classification.find(
      (entry: any) => entry.classification === "hybrid",
    );
    delete hybrid.enhancementSeam;
    expect(codes(hybridNoSeam)).toContain("CLASS_HYBRID_NO_SEAM");
  });

  it("planted-invalid: hybrid seam widening, manual edits, downgrade and stale census", () => {
    const widening = clone();
    const hybrid = widening.classification.find((entry: any) => entry.classification === "hybrid");
    hybrid.enhancementSeam.widens = ["permission"];
    expect(codes(widening)).toContain("CLASS_HYBRID_WIDENS_DEFINITION");

    const edits = clone();
    expect(
      codes(edits, { generatedOutputEdits: ["api.surfaces"] }),
    ).toContain("CLASS_HYBRID_MANUAL_EDITS_GENERATED");

    const downgraded = clone();
    const target = downgraded.classification.find(
      (entry: any) => entry.classification === "generated",
    );
    const previous = clone();
    target.classification = "manual-custom";
    target.manualHome = "src/supra/suprares/core";
    target.manualOwnerLane = "CIO-prot";
    target.migrationTarget = "terminal: planted downgrade";
    expect(codes(downgraded, { previous })).toContain("CLASS_DOWNGRADE_UNAPPROVED");

    const stale = clone();
    expect(codes(stale, { censusRollup: { generated: 999 } })).toContain("CLASS_CENSUS_STALE");
  });

  it("planted-invalid: operation references fail closed on identity/permission/service/schema", () => {
    const badId = clone();
    badId.operations[0].operationId = "api_wrong_name";
    expect(codes(badId)).toContain("OP_ID_NONCANONICAL");
    const noPermission = clone();
    delete noPermission.operations[0].permission;
    expect(codes(noPermission)).toContain("OP_PERMISSION_MISSING");
    const unnamedService = clone();
    unnamedService.operations[0].service = { name: "" };
    expect(codes(unnamedService)).toContain("OP_SERVICE_UNNAMED");
    const unnamedSchema = clone();
    unnamedSchema.operations[0].schema = { input: {} };
    expect(codes(unnamedSchema)).toContain("OP_SCHEMA_UNNAMED");
    const duplicate = clone();
    duplicate.operations.push({ ...duplicate.operations[0] });
    expect(codes(duplicate)).toContain("OP_DUPLICATE");
  });

  it("property: removing any classification entry always fails validation", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: REQUIRED_CLASSIFICATION_ASPECTS.length - 1 }),
        (index) => {
          const def = clone();
          def.classification.splice(index, 1);
          return codes(def).length > 0;
        },
      ),
      { numRuns: 40 },
    );
  });

  it("property: unknown owner lanes always fail validation", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 24 }), (lane) => {
        fc.pre(!vocab.lanes.includes(lane));
        const def = clone();
        def.ownership.generationOwnerLane = lane;
        return codes(def).includes("OWN_LANE_UNKNOWN");
      }),
      { numRuns: 40 },
    );
  });

  it("canonical JSON Schema file matches the Zod-generated schema (drift pin)", () => {
    const committed = JSON.parse(
      readFileSync(
        new URL(
          "../../../../src/supra/suprakit/definition/capability-definition.schema.generated.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    expect(committed).toEqual(capabilityDefinitionJsonSchema());
  });

  it("operation references match the live defineOperation doors field-for-field (drift pin)", () => {
    const refs = STOCK_SCREENER_DEFINITION.operations as readonly any[];
    expect(refs.map((op) => op.operationId)).toEqual(
      SCREENER_DOOR_DEFINITIONS.map((door) => door.operationId),
    );
    for (const [index, door] of SCREENER_DOOR_DEFINITIONS.entries()) {
      const ref = refs[index];
      expect(ref.method).toBe(door.method);
      expect(ref.path).toBe(door.path);
      expect(ref.service.name).toBe(door.service.name);
      expect(ref.permission.scope).toBe(
        "scope" in door.permission ? door.permission.scope : undefined,
      );
      expect(ref.permission.persona).toBe(door.permission.persona);
      expect(ref.execution).toBe(door.execution);
      expect(ref.audit.event).toBe(door.audit.event);
    }
  });

  it("classification census is generated from entries, residue named not claimed", () => {
    const census = classificationCensus(STOCK_SCREENER_DEFINITION);
    expect(census.unclassified).toBe(0);
    expect(census.generated + census.manualCustom + census.hybrid + census.none).toBe(
      REQUIRED_CLASSIFICATION_ASPECTS.length,
    );
    // Generator extraction has not landed: proven-generated is the
    // only generated coverage and it must not inflate residue.
    expect(census.provenGenerated).toBeLessThanOrEqual(census.generated);
    expect(census.residue).toBeGreaterThan(0);
  });
});

// Retired equivalent manual test tests/stored_definitions_mandatory_7654.test.ts
// ported verbatim (titles preserved, issue #9162); archived deprecated copy
// at archive/tests/stored_definitions_mandatory_7654.test.deprecated.ts.
describe("#7654 stored definitions mandatory", () => {
  it("file default is stored definitions ON", () => {
    expect(FEED_JOB_DEFAULTS.useStoredDefinitions).toBe(true);
  });
  it("env OFF cannot re-enable file-only definitions", () => {
    const config = resolveFeedJobConfig(
      { FEED_JOB_USE_STORED_DEFINITIONS: "false" },
      [],
    );
    expect(config.useStoredDefinitions).toBe(true);
  });
});
