/**
 * Job definition spec contract types (leaf): the declarative
 * stage/parameter/spec shapes a job definition is authored in.
 * The spec definitions (jobDefinitionSpecs) owns the spec data and
 * validation; type consumers read the shapes here without
 * importing the catalogue graph.
 */
import type { JobExecutionMode } from "../core/jobExecutionMode";
import type { Axis } from "./vocabulary";

export interface JobStageSpec {
  /** The stage kind the engine knows (feed, enrich, analyze, store, serve, deliver, …). */
  kind: string;
  /** The registered step that executes it. */
  step: string;
  /**
   * Issue #6072 — the steps that execute this stage, in order. When
   * present the builder runs them all on the stage's node (the
   * goalScreen analyze stage's composition); absent, the stage runs
   * its single `step` (every other stage). `step` stays as the legacy
   * single step, so old stored definitions still read.
   */
  steps?: string[];
  /** Stage parameters, merged over the run's parameters. */
  params?: Record<string, unknown>;
  /**
   * Issue #4466 — this stage's declared parameters, surfaced by the UX so a
   * caller can set them per stage. `params` above are the spec's own values;
   * these describe what a caller may override.
   */
  parameters?: JobDefinitionParameter[];
  /**
   * Issue #4466 — per-stage execution-mode override. The engine already
   * merges it over the job's resolved mode (`JobNodeConfig.executionMode` +
   * `effectiveMode`), so this is a surface, not a new capability.
   */
  executionMode?: Partial<JobExecutionMode>;
  /**
   * Issue #4479 — this stage's own cadence. The engine already walks nodes
   * in `registerSchedules` and arms `node.schedule`, so a stage cadence is a
   * surface over an existing capability (one task id per stage:
   * `pipeline:<jobId>:<nodePath>`).
   */
  schedule?: { enabled: boolean; cron?: string; interval?: string };
  /** Nested sub-stages, when the stage composes others. */
  children?: JobStageSpec[];
}

/** Setting reference for declarative parameter defaults (resolved at bind time). */
export interface JobParameterSettingRef {
  setting: string;
}

/** One parameter the UX flow must collect before scheduling a definition. */
export interface JobDefinitionParameter {
  name: string;
  label: string;
  /**
   * `multi-select` and `list` are arrays of strings (#5493): a multi-select
   * is declared over a vocabulary axis (each value resolves through it), a
   * list carries free strings (e.g. shard keys).
   */
  type: "select" | "multi-select" | "text" | "list" | "number" | "boolean";
  required?: boolean;
  description?: string;
  /**
   * Issue #5493 — the vocabulary axis the value names. Resolved through
   * `src/config/vocabulary.ts` at bind time: an alias binds to its canonical
   * id, an unknown value refuses by name, and a conflated value refuses with
   * the pointer to the axis it belongs to. One list, one reader — a
   * parameter never carries its own copy of an axis's values.
   */
  axis?: Axis;
  /** Filled by the API for select parameters whose options come from a registry. */
  options?: string[];
  /** Named enum source in `ENUM_SOURCES` (validated at load time). */
  enumSource?: string;
  /** Literal default or `{ setting: key }` reference resolved at bind time. */
  default?: unknown;
  /** Named derivation in `PARAM_DERIVATIONS` (validated at load time). */
  derivation?: string;
  /**
   * Issue #6682 — a `list` parameter carrying explicit ticker symbols:
   * bound through the one symbols normalizer (uppercase/trim/dedupe,
   * feedJobs `normalizeSymbolsInput`); a list that normalizes to empty
   * refuses by name rather than silently running symbol-less.
   */
  normalizeSymbols?: boolean;
  /** Issue #5493 — inclusive bounds of a number parameter, declared by the spec. */
  minimum?: number;
  maximum?: number;
  /**
   * Issue #5493 — this number parameter may not sit below the named
   * parameter's bound value (`maxDte` never below `minDte`). Enforced only
   * when both are bound; nothing is invented for an absent one.
   */
  atLeast?: string;
  /**
   * Issue #5493 — each value must serve the capability the named parameter
   * names (a provider set against its dataset). Checked at bind time against
   * the adapters' declared capabilities; a provider the declaration
   * projection does not know is left to the run-time registry (#5494).
   */
  capabilityFrom?: string;
}

/** A whole job definition, externalized and versioned. */
export interface JobDefinitionSpec {
  /** Addressable id (the spec's identity, not the per-run job id). */
  id: string;
  /**
   * Issue #4774 — the chain's short id (user ruling, comment 6912854849,
   * 2026-11-16): the alias a run of this spec is named, traced, and
   * surfaced under. The stable `id` is unchanged.
   */
  shortId?: string;
  name: string;
  /** Bumped whenever the spec changes; the engine versions the resolved definition too. */
  version: number;
  /**
   * Issue #5493 — the axes this definition declares (its default subset),
   * resolved through the one vocabulary (#5515) on every read. An axis the
   * vocabulary does not have refuses by name, and so does a value that is
   * unknown or conflated — with the vocabulary's own code.
   */
  axes?: Partial<Record<Axis, string>>;
  /** Stages in execution order (linear; a stage may carry children). */
  stages: JobStageSpec[];
  /** The family's default execution mode; a run may override axis by axis. */
  executionMode?: Partial<JobExecutionMode>;
  /**
   * The run parameters the flow must collect. A declared parameter is the
   * only thing a caller may supply; an undeclared one refuses (no silent
   * ignore), and a required one with no value refuses by name.
   */
  parameters?: JobDefinitionParameter[];
  /** Schedule defaults a UX flow may offer (never enabled implicitly). */
  schedule?: { enabled: boolean; cron?: string; intervalSeconds?: number };
  description?: string;
}

/** The built-in catalogue, by id. */
