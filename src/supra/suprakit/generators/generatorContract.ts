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
import type { CapabilityDefinition } from "../definition/capabilityDefinition";
import type { GenerationOptions, OperationDefinition } from "./operationContractGenerator";

/**
 * Review-owner definition shape (#9007), injected through the
 * context. The registry data stays in SupraOps
 * (generation/reviewOwners.ts, solution section 16.3); the
 * contract type is kit-owned so generators never import a
 * capability home.
 */
export interface ReviewOwnerEntry {
  /** Review domain, e.g. "security". Unique across the registry. */
  readonly domain: string;
  /** Owning executive lane, e.g. "CISO-bhdm". */
  readonly lane: string;
  /** Registered GitHub handle without "@", or null if unregistered. */
  readonly account: string | null;
  /** True when the account is shared by more than one lane. */
  readonly sharedAccount: boolean;
  /** Capability slugs; paths are generated from these. */
  readonly capabilities: readonly string[];
  /** Extra owned path patterns outside capability homes. */
  readonly extraPaths: readonly string[];
  /** Must-have manual-approval surface; empty = automatic proof. */
  readonly sensitivePaths: readonly string[];
}

/** Duty-roster definition shape (#9080), injected with review owners. */
export interface DutyRoster {
  readonly anchorDate: string;
  readonly sequence: readonly string[];
}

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
  /** Capability definitions (#9170), injected for catalogue projection. */
  capabilityDefinitions?: readonly CapabilityDefinition[];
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
