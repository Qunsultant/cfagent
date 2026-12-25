/** #8127 (6b of #7466, Thin Orchestrator) — moved verbatim from the Orchestrator folder (meshOptionsStageControlDoor) into the SupraRes doors home; execution, auth (requireActingLogin), HITL and audit unchanged, deps stay injected. Server-only door: direct import precedent screenerDoors, not barrel-exported (client-bundle boundary). */
/**
 * Issue #4066 — the Options Copilot per-stage control door.
 *
 * The mesh door for `options_copilot_stage_control`: given (runId,
 * stageId, operation) it drives ONE stage of one options run through
 * the engine's control plane (src/supra/supraflo/core/optionsStageControl.ts)
 * from the copilot turn. Issue #4272 (#3552 S2): the same door drives
 * ONE stage of one strategy run — the strategy vocabulary is the same
 * 8 stages by design, and the control plane resolves the strategy job
 * (strategy-screen:<runId>) for a strategy run — so a strategy run
 * supports the same per-stage operations as an options run, with the
 * same gates. The run must have a durable engine record in D1 (the
 * same AGENT_DB binding the workflow host uses); runs on other
 * hosts and in-memory
 * paid-screen runs, refuse by name (`job_not_found`), never by
 * pretending they ran here.
 *
 * Errors: door-level refusals throw MeshDoorError (identity_required,
 * door_unavailable, bad input). Control-plane refusals propagate as
 * OptionsStageControlError — the control plane's own coded errors
 * (stage_vocabulary_unknown, stage_request_missing,
 * stage_port_unavailable, stage_not_runnable, ...) — returned as
 * errors, never as success (the #3533 chain-door precedent). Every
 * refusal names the run, the stage, and the reason.
 */

import type { Env } from "../../../types";
import type { DatabaseORM } from "../../../orm";
import { ETradeService } from "../../../services/etrade";
import type { NasdaqUniverseRouteBundleInput } from "../../../trading";
import {
  controlOptionsStage,
  type OptionsStageControlInput,
  type OptionsStageControlOperation,
  type OptionsStageControlResult,
} from "../../supraflo/core/optionsStageControl";
import type { OptionsEngineStores } from "../../../workflows/optionsScreenEngine";
import { optionsWorkflowRunDepsFromEnv } from "../../supraflo/adapters/optionsWorkflowHost";
import { resolveChainSourceForRequest } from "../../../workflows/brokerChainSourceResidency";
import { MeshDoorError, requireActingLogin } from "@supra/via/door-identity";
import type { McpToolContext } from "../../../patterns/interfaces";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

export type OptionsStageControlDoorOperation = OptionsStageControlOperation;

export interface OptionsStageControlDoorDeps {
  env: Env;
  /**
   * The D1 residency engine stores bundle (#4859) — built from
   * the AGENT_DB binding by the MCP context builder. When bound, the door
   * drives workflow-residency runs (goal-shape first) through the
   * same record the workflow instance drives.
   */
  d1Stores?: OptionsEngineStores;
  /**
   * The host DO's storage — the same handle the original leg's stage
   * artifacts persist under. The control reads it as a stage store
   * (the NLQ execution's pipelineStorage cast idiom); the E*TRADE
   * client reads it as the universe seam's storage.
   */
  storage?: NasdaqUniverseRouteBundleInput["storage"];
  orm?: DatabaseORM;
  createEtradeService?: (login: string) => ETradeService;
  audit?: (
    type: string,
    agent: string,
    payload: Record<string, unknown>,
  ) => void;
  /** Seam: the control function (tests fake it; production uses controlOptionsStage). */
  controlStage?: (
    input: OptionsStageControlInput,
  ) => Promise<OptionsStageControlResult>;
}

export interface OptionsStageControlDoorInput {
  runId: string;
  stage: string;
  operation: OptionsStageControlDoorOperation;
}

export type OptionsStageControlDoorResult = OptionsStageControlResult;

const CONTROL_OPERATIONS: readonly OptionsStageControlDoorOperation[] = [
  "run",
  "rerun",
  "stop",
  "resume",
  "cancel",
];

function defaultCreateEtradeService(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: OptionsStageControlDoorDeps,
): (actingLogin: string) => ETradeService {
  void execution;
  void universal;
  return (actingLogin: string) =>
    new ETradeService(deps.orm, deps.env, actingLogin, undefined, deps.storage);
}

/**
 * Drive one stage of one options or strategy run from the copilot turn.
 * The acting login rides the turn, never the arguments.
 */
export async function controlOptionsStageViaDoor(
  // #6983: the composed pair leads every handler signature (see defaultCreateEtradeService).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: OptionsStageControlDoorDeps,
  actingLogin: string | undefined | null,
  input: OptionsStageControlDoorInput,
): Promise<OptionsStageControlDoorResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);
  const runId = typeof input.runId === "string" ? input.runId.trim() : "";
  if (!runId) {
    throw new MeshDoorError(
      "door_unavailable",
      "options_copilot_stage_control requires a runId — the options or strategy run to control; no run was named.",
    );
  }
  const stage = typeof input.stage === "string" ? input.stage.trim() : "";
  if (!stage) {
    throw new MeshDoorError(
      "door_unavailable",
      `options run ${runId}: options_copilot_stage_control requires a stage — one of the 8 addressable options/strategy stages; no stage was named.`,
    );
  }
  if (
    !(CONTROL_OPERATIONS as readonly string[]).includes(input.operation)
  ) {
    throw new MeshDoorError(
      "door_unavailable",
      `options run ${runId}: unknown stage operation ${JSON.stringify(input.operation)} — the operations are ${CONTROL_OPERATIONS.join(", ")}.`,
    );
  }
  if (!deps.d1Stores && !deps.env?.AGENT_DB) {
    throw new MeshDoorError(
      "door_unavailable",
      `options run ${runId}: the stage-control door requires the AGENT_DB D1 binding, so no persistent engine record can be addressed.`,
    );
  }
  const needsExecution =
    input.operation === "run" ||
    input.operation === "rerun" ||
    input.operation === "resume";
  const control = deps.controlStage ?? controlOptionsStage;
  const result = await control({
    ...(deps.d1Stores ? { d1Stores: deps.d1Stores } : {}),
    env: deps.env,
    runId,
    stage,
    operation: input.operation,
    userLogin: login,
    // The chain source is only needed when a stage executes; a
    // stop/cancel never fetches, so no client is built for them.
    // The factory (#4859) resolves a broker-carrying run's source
    // from its descriptor; a run with no descriptor never consults
    // it, and the turn's client stands as today.
    ...(needsExecution
      ? {
          etradeClient: (deps.createEtradeService ??
            defaultCreateEtradeService(execution, universal, deps))(login).client,
          chainSourceFor: (
            userLogin: string | undefined,
            request: unknown,
            controlRunId: string,
          ) =>
            resolveChainSourceForRequest(deps.env, {
              userLogin,
              request,
              runId: controlRunId,
            }),
        }
      : {}),
  });
  deps.audit?.("options_copilot.stage_control_via_door", "orchestrator", {
    runId,
    stage,
    operation: input.operation,
    state: result.state,
    requestShape: result.requestShape,
  });
  return result;
}

/** Build the door context from an MCP tool context (the stock-door shape). */
export function meshOptionsStageControlDoorContextFromMcp(
  context: McpToolContext,
): OptionsStageControlDoorDeps {
  // The turn's env carries the same AGENT_DB binding the workflow
  // residency reads, so the door builds its stores from D1.
  const rawEnv = context.env as unknown as { AGENT_DB?: unknown } | undefined;
  const d1Stores = rawEnv?.AGENT_DB
    ? optionsWorkflowRunDepsFromEnv(context.env)
    : undefined;
  if (!d1Stores) {
    throw new MeshDoorError(
      "door_unavailable",
      "Options stage-control door requires the AGENT_DB D1 binding.",
    );
  }
  return {
    env: context.env,
    ...(d1Stores ? { d1Stores } : {}),
    storage: context.storage,
    orm: context.orm,
    audit: (type, agent, payload) => {
      try {
        context.audit(type, agent, payload);
      } catch {}
    },
  };
}
