/**
 * Issue #4896 — the panel comparison leg's dispatch, split from
 * comparisonHostDispatch so the host gate/dispatch module stays
 * free of the comparison core and engine graphs: the host when
 * the gate resolves to it, else the route's sync dispatch
 * verbatim (the engine dispatch when the host's SQL handle is
 * available, the direct core call otherwise — the #4069
 * accepted-absent discipline). The route keeps its local fetch
 * on every path: the response envelope needs the snapshot's
 * fields, and the no-candidates check stays pre-dispatch.
 */
import type { TradingMode } from "../config/modeSwitch";
import type { Env } from "../types";
import { mintComparisonRunId } from "./comparisonRunId";
import {
  resolveComparisonHostDispatch,
  runComparisonViaHost,
  type ComparisonHostSeams,
} from "./comparisonHostDispatch";
import {
  runProductionComparison,
  type ProductionComparisonDeps,
  type ProductionComparisonResult,
} from "./comparisonRunner";
import {
  optionsEngineStoresFromEnv,
  runComparisonViaEngine,
} from "../supra/supraflo/workflows/optionsScreenEngine";
import type { RiskProfile, StrategyRequest, StrategyScreenFilter } from "../trading";

/**
 * Issue #4896 — the panel comparison leg's dispatch: the host
 * when the gate resolves to it, else the route's sync dispatch
 * verbatim. The host envelope carries the banded request — the
 * request the route fetched through — so the resolving step's
 * snapshot fetch matches the route's local fetch exactly (the
 * band is a fetch-only directive; the core never reads it). The
 * sync envelope carries coreArgs.request, the unbanded request
 * the route parsed, exactly as the route built it before the
 * cutover. The route keeps its local fetch on every path: the
 * response envelope needs the snapshot's fields, and the
 * no-candidates check stays pre-dispatch.
 */
export async function runPanelComparison(args: {
  env: Env;
  requestedEnv: TradingMode | undefined;
  userLogin: string;
  brokerId: string;
  request: StrategyRequest;
  riskProfile: RiskProfile;
  strategyFilter?: StrategyScreenFilter;
  coreArgs: ProductionComparisonDeps;
  hostSeams?: ComparisonHostSeams;
}): Promise<ProductionComparisonResult> {
  const { decision, broker } = resolveComparisonHostDispatch(
    args.env,
    args.brokerId,
    args.requestedEnv,
    args.userLogin,
  );
  if (decision.route === "host" && broker) {
    return runComparisonViaHost({
      env: args.env,
      request: args.request,
      riskProfile: args.riskProfile,
      ...(args.strategyFilter !== undefined ? { strategyFilter: args.strategyFilter } : {}),
      runId: mintComparisonRunId(),
      userLogin: args.userLogin,
      broker,
      ...(args.hostSeams ? { seams: args.hostSeams } : {}),
    });
  }
  // The sync branches below are the panel route's dispatch
  // verbatim, moved here so the route stays under its size
  // ratchet (#359): the engine dispatch when the host's SQL
  // handle is available, the direct core call otherwise (the
  // #4069 accepted-absent discipline).
  if ((args.env as { AGENT_DB?: unknown }).AGENT_DB) {
    const runId = mintComparisonRunId();
    return runComparisonViaEngine(
      {
        runId,
        request: {
          assetClass: "options",
          runIdentity: { runId },
          trigger: "manual",
          classInput: {
            comparisonRequest: {
              request: args.coreArgs.request,
              riskProfile: args.riskProfile,
              strategyFilter: args.strategyFilter,
            },
          },
        },
        engineStores: optionsEngineStoresFromEnv(args.env),
      },
      () => runProductionComparison({ ...args.coreArgs, runId }),
    );
  }
  return runProductionComparison(args.coreArgs);
}
