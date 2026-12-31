/**
 * superseded-by: src/supra/suprakit/generators/generatorContract.ts
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/generatorContract.ts.
 */
/**
 * Issue #8612 / #9007 — the one Generator contract types of the
 * generation pipeline (#8163, CTO-mbshr single owner #8116).
 *
 * Leaf module by design: concrete generators implement `Generator`
 * and the registry/runner in `generator.ts` compose them, so the
 * contract types live here, importing no concrete generator —
 * otherwise every generator <-> registry pair is an import cycle
 * (architecture gate `no-circular`). Definitions are injected
 * through `GenerationContext`; no capability logic lives here.
 */
import type { DutyRoster, ReviewOwnerEntry } from "./reviewOwners";
import type { GenerationOptions, OperationDefinition } from "./operationContractGenerator";

export type { DutyRoster, ReviewOwnerEntry };

export type ComponentContractStep =
  | { kind: "fetchReturns"; value: "empty" | "fixture" | "revokedFixture" | "grants" }
  | { kind: "fetchRejects"; message: string }
  | { kind: "mintReturnsSecret" }
  | { kind: "rotateReturnsSecret" }
  | { kind: "render" }
  | { kind: "setInput"; id: string; value: string }
  | { kind: "click"; label: string }
  | { kind: "expectText"; text: string }
  | { kind: "expectNoSelector"; selector: string }
  | { kind: "expectButtonsExclude"; labels: readonly string[] }
  | {
      kind: "expectCall";
      operation: string;
      args?: readonly unknown[];
      objectContaining?: Readonly<Record<string, unknown>>;
    }
  | { kind: "expectNoCall"; operation: string };

export interface ComponentContractDefinition {
  readonly id: string;
  readonly harness: "service-tokens" | "role-grants";
  readonly artifactPath: string;
  readonly describeTitle: string;
  readonly component: { readonly name: string; readonly importFrom: string };
  readonly operations: readonly {
    readonly key: string;
    readonly method: string;
    readonly path?: string;
    readonly pathSuffix?: string;
  }[];
  readonly fixture: unknown;
  readonly secrets: Readonly<Record<string, string>>;
  readonly scenarios: readonly {
    readonly title: string;
    readonly steps: readonly ComponentContractStep[];
  }[];
}

export interface GeneratedArtifact {
  /** Repository-relative path of the generated file. */
  path: string;
  /** Exact generated content; never hand-edited. */
  content: string;
}

export interface GenerationContext {
  definitions: readonly OperationDefinition[];
  /** Component-contract definitions (#9007), injected by consumers. */
  componentContracts?: readonly ComponentContractDefinition[];
  /** Review-owner registry definition (#9007), injected by consumers. */
  reviewOwners?: readonly ReviewOwnerEntry[];
  /** Duty-roster definition (#9080), injected with reviewOwners. */
  dutyRoster?: DutyRoster;
  /** Manual-approval gate switch; default OFF (owner 2026-12-29). */
  manualApprovalEnabled?: boolean;
  options: GenerationOptions;
}

/** One generation module. Deterministic: same context, same artifacts. */
export interface Generator {
  readonly id: string;
  generate(context: GenerationContext): GeneratedArtifact[];
}
