/**
 * Issue #2809 (Phase 2 Slice 1 under #2764) — one normalized
 * StockScreenRunSpec for the two REST stock-screen routes.
 *
 * Pure Fabrication / Information Expert (GRASP): this module owns
 * the single construction of a run spec from the two steps both
 * REST routes already performed separately — admitScreenModeSelection
 * (#2530) and parseStockScreenRequest (#959) — plus the delivery
 * envelope. It introduces no new schema, no new validation, and no
 * behaviour change: the schema stays single-source in
 * src/trading/screeningSchemas.ts, imported here only through the
 * sole public surface src/trading (issue #290 trading boundary),
 * and mode admission stays in screenerWorkflowRoutes.ts. Routes
 * only stop assembling the spec by hand.
 *
 * Divergence is pinned as data, not as branching code:
 *   - E*TRADE route:  source "etrade",      deliver true,  provider
 *     the tenant-resolved provider the route passes in, delivery
 *     = the parsed envelope (the sync path publishes it via
 *     publishOrBridge).
 *   - Market-data route: source "market-data", provider the
 *     tenant-resolved provider the route passes in. Issue
 *     #6761: manual sources resolve delivery defaults
 *     (envelope > settings > env > default); an unconfigured
 *     manual run records a coded deliverSkipReason instead of
 *     discarding the envelope into an unknown delivery.
 *   - Goal stock leg (issue #2882): source "goal", deliver
 *     false, provider unset, universe "ALL", asyncRequested
 *     false, delivery = {}. Goal delivery and the goal
 *     provider stay owned by goal dispatch until the
 *     migration follow-up; the broker guard is retired
 *     (#2991) — a goal spec with async requested now routes
 *     like any spec, carrying goal provenance (specTrigger)
 *     through the command. "ALL" records that goal legs are not
 *     universe-scoped (the registry provider screens its
 *     listings feed) — it is not a coverage claim, and the
 *     spec is a canonical record of the leg, not an
 *     execution reroute: goal execution stays in
 *     goalDrivenScreen + goal dispatch.
 *   - Broker route (issue #4433): source "broker", deliver
 *     false, provider the tenant-resolved broker the route
 *     stamps (the route screens the broker's own quotes, so
 *     the broker names the provider), universe the resolved
 *     universe id or "symbols" for an explicit list, delivery
 *     = {} — the route has no deliver step, exactly as the
 *     market-data divergence.
 *
 * Issue #4431 (S5/N3): the provider is never hardcoded per route
 * anymore. The routes resolve the tenant's effective data-provider
 * selection and pass it as `provider`; the builder carries it onto
 * the spec verbatim. A caller that passes none leaves the spec
 * without a provider, and the planner refuses the run
 * (FAILURE_NO_SCREENING_PROVIDER) instead of screening another
 * provider's data.
 *
 * Ordering contract (preserves both routes' behaviour exactly):
 * the E*TRADE route admits the mode BEFORE its listings switch
 * and parses only after the listings branch, so it passes its
 * already-admitted modeSelection in and this builder does not
 * re-admit (a second admit on a POST body would see the mode
 * fields already stripped and lose an ND selection). The
 * market-data route passes no modeSelection and the builder
 * admits it. `rawFilters` is mutated exactly as today by
 * admitScreenModeSelection on POST (screenMode/screenIntent
 * stripped so they never leak into the filters); `async` must
 * already have been stripped by the caller, as both routes do.
 */

import { parseStockScreenRequest } from "../trading/screeningSchemas";
import type { StockScreenProvider } from "../supra/suprareg/client/stockScreenProviders";
import { normalizeJobRunTrigger, type JobRunTrigger } from "../data/jobRunRecordPorts";
import { admitScreenModeSelection, type ScreenModeSelection } from "./screenerWorkflowRoutes";
import type { StageChainConfig, StockScreenerFilter } from "../types";
import { readPipelineSettings, resolveManualDelivery, type DeliverSkipReason } from "@supra/set";

export {
  type StockScreenDelivery,
  type StockScreenSource,
  type StockScreenTrigger,
  type StockScreenPatternRef,
  type StockScreenPresetRef,
  type StockScreenRunProvenance,
  type StockScreenRunSpec,
  withRunProvenance,
  workflowTriggerForSpec,
  specCanonicalFields,
  type BuildStockScreenRunSpecResult,
} from "./stockScreenSpecTypes";
import {
  StockScreenDelivery,
  StockScreenSource,
  StockScreenTrigger,
  StockScreenPatternRef,
  StockScreenPresetRef,
  StockScreenRunProvenance,
  StockScreenRunSpec,
  withRunProvenance,
  workflowTriggerForSpec,
  specCanonicalFields,
  BuildStockScreenRunSpecResult,
} from "./stockScreenSpecTypes";

export async function buildStockScreenRunSpec(args: {
  env: unknown;
  method: string;
  rawFilters: Record<string, unknown> & {
    screenMode?: unknown;
    screenIntent?: unknown;
  };
  query: URLSearchParams;
  asyncRequested: boolean;
  source: StockScreenSource;
  /** Pre-admitted mode (E*TRADE route: admitted before listings). */
  modeSelection?: ScreenModeSelection;
  /**
   * Issue #4431 (S5/N3): the tenant-resolved data provider, resolved
   * by the calling route (resolveManualScreenProviders) and carried
   * onto the spec verbatim. No per-route hardcode lives here: a
   * market-data spec no longer means "yahoo" by construction, and an
   * E*TRADE spec no longer means an unset agent default.
   */
  provider?: StockScreenProvider;
  /**
   * Issue #3922: the hosting instance's per-login settings
   * reader, forwarded to the internal mode admission when no
   * pre-admitted selection rides — the ND gate then resolves
   * through the stored layer. Absent → env-only admission.
   */
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  /** Issue #2908 (G1): provenance the route knows; trigger defaults by source (goal -> "goal", nlq/mesh -> "copilot" (#5053), else "manual"). */
  trigger?: StockScreenTrigger;
  userLogin?: string;
  scheduleId?: string;
  jobId?: string;
  goalId?: string;
  patternRef?: StockScreenPatternRef;
  presetRef?: StockScreenPresetRef;
  patternQualifications?: string[];
}): Promise<BuildStockScreenRunSpecResult> {
  const modeSelection =
    args.modeSelection ??
    (await admitScreenModeSelection(args.env, args.method, args.rawFilters, args.query, {
      asyncRequested: args.asyncRequested,
      readSettingRaw: args.readSettingRaw,
    }));
  if (!modeSelection.ok) {
    return { ok: false, error: modeSelection.error };
  }
  const parsedScreen = parseStockScreenRequest(args.rawFilters);
  if (!parsedScreen.ok) {
    return { ok: false, error: parsedScreen.error };
  }
  const {
    filters,
    universe,
    minScore,
    emailTo,
    pushToSlack,
    slackChannel,
    webhookUrl,
    generatePdf,
  } = parsedScreen.value;
  // Issue #2909 (G2): the request body's pattern provenance
  // rides the spec — an explicit builder arg wins, otherwise
  // the parsed request's patternRef/qualifications (sent by
  // the New Screen form for an intact applied pattern).
  const patternRef = args.patternRef ?? parsedScreen.value.patternRef;
  const patternQualifications =
    args.patternQualifications ?? parsedScreen.value.patternQualifications;
  // Issue #6761: manual sources resolve delivery defaults
  // (envelope > settings > env > default) instead of the
  // market-data envelope discard; non-manual sources keep
  // their pinned no-delivery divergence.
  const manualSource =
    args.source === "market-data" || args.source === "broker" || args.source === "etrade";
  const resolvedDelivery = manualSource
    ? resolveManualDelivery(
        (args.env ?? {}) as Record<string, unknown>,
        args.readSettingRaw ? await readPipelineSettings(args.readSettingRaw) : undefined,
        { emailTo, pushToSlack, slackChannel, webhookUrl },
      )
    : null;
  const delivery: StockScreenDelivery = resolvedDelivery
    ? {
        ...(resolvedDelivery.emailTo !== undefined ? { emailTo: resolvedDelivery.emailTo } : {}),
        ...(resolvedDelivery.pushToSlack !== undefined
          ? { pushToSlack: resolvedDelivery.pushToSlack }
          : {}),
        ...(resolvedDelivery.slackChannel !== undefined
          ? { slackChannel: resolvedDelivery.slackChannel }
          : {}),
        ...(resolvedDelivery.webhookUrl !== undefined
          ? { webhookUrl: resolvedDelivery.webhookUrl }
          : {}),
        ...(generatePdf !== undefined ? { generatePdf } : {}),
      }
    : {};
  return {
    ok: true,
    spec: {
      source: args.source,
      ...(args.provider ? { provider: args.provider } : {}),
      deliver: resolvedDelivery ? resolvedDelivery.deliver : false,
      ...(resolvedDelivery?.deliverSkipReason
        ? { deliverSkipReason: resolvedDelivery.deliverSkipReason }
        : {}),
      filters,
      universe,
      ...(parsedScreen.value.symbols !== undefined ? { symbols: parsedScreen.value.symbols } : {}),
      ...(minScore !== undefined ? { minScore } : {}),
      asyncRequested: args.asyncRequested,
      delivery,
      ...(modeSelection.screenMode
        ? { screenMode: modeSelection.screenMode, screenIntent: modeSelection.screenIntent }
        : {}),
      // Issue #2908 (G1): provenance, set once here — never
      // re-derived downstream. Undefined fields stay absent.
      // Issue #5053: a chat source (nlq / mesh) is a copilot
      // dispatch — the spec trigger is "copilot", mirroring the
      // goal -> "goal" precedent. The `source` field still
      // records nlq/mesh, so no provenance is lost.
      trigger:
        args.trigger ??
        (args.source === "goal"
          ? "goal"
          : args.source === "nlq" || args.source === "mesh"
            ? "copilot"
            : "manual"),
      ...(args.userLogin !== undefined ? { userLogin: args.userLogin } : {}),
      ...(args.scheduleId !== undefined ? { scheduleId: args.scheduleId } : {}),
      ...(args.jobId !== undefined ? { jobId: args.jobId } : {}),
      ...(args.goalId !== undefined ? { goalId: args.goalId } : {}),
      ...(patternRef !== undefined ? { patternRef } : {}),
      ...(args.presetRef !== undefined ? { presetRef: args.presetRef } : {}),
      ...(patternQualifications !== undefined ? { patternQualifications } : {}),
    },
  };
}
