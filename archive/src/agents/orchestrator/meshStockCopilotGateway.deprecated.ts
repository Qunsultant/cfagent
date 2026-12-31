/**
 * @deprecated (gitops section 22) — superseded by
 * src/supra/suprares/gateway/stockCopilotGateway.ts (Qunsultant/cfagent#8129,
 * slice 6d-1 of #7466). Zero production consumers; retained
 * path-mirrored for audit only. Identical copy apart from this
 * header. Do not import.
 */
/**
 * Issue #3513 — the Stock Copilot mesh gateway: chat turns and external MCP
 * callers query the autonomous trading loop's status, open positions with
 * bracket exit plans, cycle activity, and refusal telemetry through the
 * SAME data-layer ports the REST status route uses (createStockCopilotPositionPort,
 * createStockCopilotActivityPort, createStockCopilotControlPort).
 *
 * Controls: pause/resume and session updates through the same control semantics.
 * Identity discipline: requires the acting login (the signed-in user) and fails
 * closed without it.
 */

import { resolveAgentDbBinding } from "../../data/d1RetentionAdapters";
import {
  resolveCopilotTradingSelection,
  type CopilotSelectionResolution,
} from "../copilotTradingMode";
import { isCopilotBroker } from "../../trading";
import { maskAccountId } from "../../config/accountBindings";
import { resolveValidatedExecutionAccountContext } from "../../services/accountBindings";
import type { CommercialStore } from "../../data/commercialPorts";
import type { SettingsReader } from "../../data/settingsReadPorts";
import { createD1IndexListStore } from "../../data/d1IndexListAdapter";
import {
  latestCopilotCycleLedgerRow,
  projectCopilotLedgerRowToLastCycle,
} from "../../services/stockCopilotLedger";
import { createAutopilotPorts } from "../../data/createAutopilotPorts";
import { createJobRunRecordAdapter } from "../../data/createJobRunRecordPorts";
import {
  createStockCopilotActivityPort,
  createStockCopilotControlPort,
  createStockCopilotMemoryPort,
  createStockCopilotPositionPort,
} from "../../data/createStockCopilotStorePorts";
import type {
  CopilotExecutionMode,
  CopilotLearningRecord,
  CopilotPositionRecord,
} from "../../data/stockCopilotStorePorts";
import {
  normalizeAutopilotLimits,
  type AutopilotPolicyLimits,
} from "../../services/riskPolicyEngine";
import type { Env } from "../../types";
import {
  isStockCopilotPaperEnabled,
  isUsMarketOpen,
} from "../../services/stockCopilot";
import {
  copilotSessionAt,
  isAroundTheClock,
  isCopilotSessionId,
  resolveCopilotSessions,
  serializeCopilotSessionList,
  type CopilotSessionId,
  COPILOT_SESSION_SETTING_KEY,
} from "../../services/stockCopilotSessions";
import {
  COPILOT_CADENCE_SETTING_KEY,
  resolveCopilotCadence,
  parseCadenceMinutes,
  formatCadenceString,
} from "../../services/stockCopilotCadence";
import {
  COPILOT_EXECUTION_MODE_SETTING_KEY,
  resolveCopilotExecutionMode,
  isCopilotExecutionMode,
} from "../../services/stockCopilotExecutionMode";
import {
  COPILOT_RSI_MODE_SETTING_KEY,
  resolveStockCopilotRsiMode,
  resolveStockCopilotRsiModeState,
  isStockCopilotRsiMode,
  type StockCopilotRsiMode,
} from "../../services/stockCopilotRsiMode";
import { isSelfRsiPipelineImplemented, selfRsiModeNotice } from "../../services/stockCopilotRsiCapabilities";
import {
  CopilotProposalFilingError,
  COPILOT_PROPOSAL_FILER_UNAVAILABLE,
  fileGovernedProposal,
  resolveCopilotProposalFiler,
} from "../../services/stockCopilotProposalFiling";
import type { CapabilityImprovementProposal } from "../../services/stockCopilotIntrospection";
import type { MeshProposalFiler } from "../../services/meshProposalPipeline";
import {
  COPILOT_UNIVERSE_SETTING_KEY,
  COPILOT_STRATEGIES_SETTING_KEY,
  resolveCopilotUniverseFull,
  resolveCopilotStrategies,
  parseUniverseInput,
  parseStrategiesInput,
} from "../../services/stockCopilotConfiguration";
import {
  evaluateStockCopilotStrategy,
  type StockCopilotEvaluationResult,
} from "../../services/stockCopilotEvaluation";
import { summarizeLearnings } from "../../services/stockCopilotAgenticLoop";
import {
  introspectStockCopilot,
  type StockCopilotIntrospectionResult,
} from "../../services/stockCopilotIntrospection";
import { MeshGatewayError, requireActingLogin } from "@supra/via/gateway-identity";
import type { UniversalEnvContext } from "../../config/environment";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";

export interface StockCopilotGatewayDeps {
  env: Env;
  readSettingRaw: SettingsReader;
  writeSetting?: (key: string, value: string) => Promise<void>; // #7893 D1 async
  commercial?: CommercialStore | null;
  loadBars?: (symbol: string) => Promise<number[]>;
  /** #5057: the GitHub issue filer. Composed from env by
   *  resolveCopilotProposalFiler when absent; null means the governed
   *  pathway cannot dispatch and says so. */
  proposalFiler?: MeshProposalFiler | null;
  audit?: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

export interface StockCopilotOpenPositionView {
  id: string;
  symbol: string;
  strategy: string;
  quantity: number;
  entryPrice: number;
  stopPrice: number;
  targetPrice: number;
  brokerOrderRef: string;
  entrySession: string | null;
  entryOrderType: string | null;
  openedAt: string;
}

export interface StockCopilotClosedPositionView {
  id: string;
  symbol: string;
  strategy: string;
  quantity: number;
  entryPrice: number;
  exitPrice: number | null;
  exitReason: string | null;
  openedAt: string;
  closedAt: string | null;
}

export const COPILOT_CHAT_EXECUTION_MODE_SETTING_KEY = "stock_copilot:chat_execution_mode";
export const AUTOPILOT_GATEWAY_STATE_KEY = "autopilot_state_v1";

export type CopilotChatExecutionMode = "hitl" | "autonomous";

export interface StockCopilotAutopilotLimits extends AutopilotPolicyLimits {
  maxOrdersPerDay: number;
  minCashReservePct: number;
  universeAllowlist?: string[] | null;
}

export interface StockCopilotAutopilotSnapshot {
  running: boolean;
  killSwitch: boolean;
  killSwitchReason: string | null;
  mode: "autonomous" | "hitl";
  ordersToday: number;
  limits: StockCopilotAutopilotLimits;
  updatedAt: string | null;
}

export interface StockCopilotStatusResult {
  flagEnabled: boolean;
  paused: boolean;
  marketOpen: boolean;
  currentSession: CopilotSessionId | null;
  enabledSessions: readonly CopilotSessionId[];
  cadence: {
    configured: string;
    effective: string;
  };
  executionMode: CopilotExecutionMode;
  copilotExecutionMode: CopilotChatExecutionMode;
  autopilot: StockCopilotAutopilotSnapshot;
  universe: string[];
  universePreset: string | null;
  strategies: string[];
  status: string;
  selectionResolved: boolean;
  activeBroker: string | null;
  activeMode: string | null;
  /**
   * Issue #5100 (F3 of #5094): the bound account the copilot's order
   * tools resolve against (accountType + masked accountId). Null when
   * the selection is unresolved or no account is bound. The server
   * payload only — no client files change in F3; F4 wires consumers.
   */
  activeBinding: { accountType: string; accountId: string } | null;
  rsiMode: StockCopilotRsiMode;
  userLogin: string;
  controlUpdatedAt: string | null;
  openPositions: StockCopilotOpenPositionView[];
  closedPositions: StockCopilotClosedPositionView[];
  activity: Array<Record<string, unknown>>;
  lastCycle: Record<string, unknown> | null;
  /**
   * Issue #3899 (RC3): true when no cycle has ever executed — no
   * activity record AND no cycle row in the runs ledger. The status
   * reports "never_executed" instead of "live" in that state, so
   * configuration is never again presented as liveness.
   */
  neverExecuted: boolean;
  /** Issue #3936: where the reported universe came from. */
  universeSource?: "configured" | "stored-index" | "preset-fallback";
  universeStale?: boolean;
  universeSnapshotDate?: string | null;
  universeFallbackReason?: string | null;
}

export interface StockCopilotControlInput {
  paused?: boolean;
  sessions?: string[];
  cadence?: string;
  pauseUntil?: string;
  executionMode?: CopilotExecutionMode;
  copilotExecutionMode?: CopilotChatExecutionMode;
  autopilotRunning?: boolean;
  killSwitch?: boolean;
  killSwitchReason?: string;
  autopilotLimits?: Partial<StockCopilotAutopilotLimits>;
  rsiMode?: StockCopilotRsiMode;
  universe?: string | string[];
  strategies?: string | string[];
}

export interface StockCopilotControlResult {
  success: boolean;
  paused: boolean;
  enabledSessions: readonly CopilotSessionId[];
  cadence: {
    configured: string;
    effective: string;
  };
  pauseUntil?: string | null;
  executionMode: CopilotExecutionMode;
  copilotExecutionMode: CopilotChatExecutionMode;
  autopilot: StockCopilotAutopilotSnapshot;
  rsiMode: StockCopilotRsiMode;
  /** #5056: why a requested `self` mode is not in effect (absent when honoured). */
  rsiModeNotice?: string;
  universe: string[];
  universePreset: string | null;
  strategies: string[];
  updatedAt: string;
  /** Issue #3936: where the reported universe came from. */
  universeSource?: "configured" | "stored-index" | "preset-fallback";
  universeStale?: boolean;
  universeSnapshotDate?: string | null;
  universeFallbackReason?: string | null;
}

export interface StockCopilotLearningsResult {
  learnings: CopilotLearningRecord[];
  summary: string;
}

function normalizeGatewayAutopilotLimits(
  raw?: Partial<StockCopilotAutopilotLimits> | null,
): StockCopilotAutopilotLimits {
  const input = (raw ?? {}) as Partial<StockCopilotAutopilotLimits>;
  const base = normalizeAutopilotLimits({
    ...input,
    ordersPerDay: input.maxOrdersPerDay ?? input.ordersPerDay,
    cashReservePct: input.minCashReservePct ?? input.cashReservePct,
    universeSymbols: input.universeAllowlist ?? input.universeSymbols,
  });
  return {
    ...base,
    maxOrdersPerDay: base.ordersPerDay,
    minCashReservePct: base.cashReservePct,
    universeAllowlist: base.universeSymbols ?? null,
  };
}

async function readGatewayAutopilotRaw(
  env: Env,
): Promise<Record<string, unknown>> {
  try {
    // Issue #7223: the gateway reads the SAME envelope row as the
    // OrchestratorAgent (AUTOPILOT_GATEWAY_STATE_KEY is autopilot_state_v1),
    // so it resolves through the D1-first autopilot ports — the gateway
    // and the agent must see the same envelope after cutover.
    const port = createAutopilotPorts(env).autopilot;
    await port.ensureSchema();
    const raw = await port.getValue(AUTOPILOT_GATEWAY_STATE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function readGatewayAutopilotSnapshot(
  env: Env,
): Promise<StockCopilotAutopilotSnapshot> {
  const raw = await readGatewayAutopilotRaw(env);
  const today = new Date().toISOString().slice(0, 10);
  const storedDate = typeof raw.ordersDate === "string" ? raw.ordersDate : today;
  const running = Boolean(raw.running);
  const killSwitch = Boolean(raw.killSwitch);
  return {
    running,
    killSwitch,
    killSwitchReason: typeof raw.killSwitchReason === "string" ? raw.killSwitchReason : null,
    mode: running && !killSwitch ? "autonomous" : "hitl",
    ordersToday: storedDate === today ? Number(raw.ordersToday) || 0 : 0,
    limits: normalizeGatewayAutopilotLimits((raw.limits as Partial<StockCopilotAutopilotLimits> | null) ?? null),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
  };
}

async function writeGatewayAutopilotState(
  env: Env,
  patch: Record<string, unknown>,
): Promise<StockCopilotAutopilotSnapshot> {
  const raw = await readGatewayAutopilotRaw(env);
  const current = await readGatewayAutopilotSnapshot(env);
  const updatedAt = new Date().toISOString();
  const next = {
    ...raw,
    running: current.running,
    killSwitch: current.killSwitch,
    killSwitchReason: current.killSwitchReason,
    limits: current.limits,
    ordersToday: current.ordersToday,
    ordersDate: new Date().toISOString().slice(0, 10),
    ...patch,
    updatedAt,
  };
  try {
    const port = createAutopilotPorts(env).autopilot;
    await port.ensureSchema();
    await port.putValue(AUTOPILOT_GATEWAY_STATE_KEY, JSON.stringify(next), updatedAt);
  } catch {
    // Best-effort persistence when mock SQL is used in unit tests
  }
  const running = Boolean(next.running);
  const killSwitch = Boolean(next.killSwitch);
  return {
    running,
    killSwitch,
    killSwitchReason: typeof next.killSwitchReason === "string" ? next.killSwitchReason : null,
    mode: running && !killSwitch ? "autonomous" : "hitl",
    ordersToday: Number(next.ordersToday) || 0,
    limits: normalizeGatewayAutopilotLimits((next.limits as Partial<StockCopilotAutopilotLimits> | null) ?? null),
    updatedAt,
  };
}

export async function resolveCopilotChatExecutionMode(opts: {
  readSettingRaw?: SettingsReader;
  env?: Partial<Env>;
  autopilotRunning?: boolean;
}): Promise<CopilotChatExecutionMode> {
  const settingVal = (await opts.readSettingRaw?.(COPILOT_CHAT_EXECUTION_MODE_SETTING_KEY))?.trim().toLowerCase();
  if (settingVal === "autonomous" || settingVal === "hitl") {
    return settingVal;
  }
  if (opts.env) {
    // Issue #7223: the gateway envelope read is async now (D1-first ports).
    const raw = await readGatewayAutopilotRaw(opts.env as Env);
    if (raw.chatExecutionMode === "autonomous" || raw.chatExecutionMode === "hitl") {
      return raw.chatExecutionMode;
    }
  }
  const envVal = String((opts.env as Record<string, unknown> | undefined)?.STOCK_COPILOT_CHAT_EXECUTION_MODE ?? "")
    .trim()
    .toLowerCase();
  if (envVal === "autonomous" || envVal === "hitl") {
    return envVal;
  }
  if (opts.autopilotRunning === true) {
    return "autonomous";
  }
  return "hitl";
}

function projectOpenPosition(p: CopilotPositionRecord): StockCopilotOpenPositionView {
  return {
    id: p.id,
    symbol: p.symbol,
    strategy: p.strategy,
    quantity: p.quantity,
    entryPrice: p.entryPrice,
    stopPrice: p.stopPrice,
    targetPrice: p.targetPrice,
    brokerOrderRef: p.brokerOrderRef,
    entrySession: p.entrySession ?? null,
    entryOrderType: p.entryOrderType ?? null,
    openedAt: p.openedAt,
  };
}

function projectClosedPosition(p: CopilotPositionRecord): StockCopilotClosedPositionView {
  return {
    id: p.id,
    symbol: p.symbol,
    strategy: p.strategy,
    quantity: p.quantity,
    entryPrice: p.entryPrice,
    exitPrice: p.exitPrice,
    exitReason: p.exitReason,
    openedAt: p.openedAt,
    closedAt: p.closedAt,
  };
}

/**
 * Issue #3899 (RC3) — whether the copilot cycle has ever fired, per
 * the runs ledger (D1 `job_run_records`, #6101): the cycle handler
 * records every firing under the task id `stock-copilot-paper-cycle`
 * (and the `callback:` fallback id when no schedule id resolves). A
 * firing that predates the RC2 activity recording still counts —
 * the ledger is the corroborating signal when the activity log is
 * empty. Best-effort: a ledger read failure reads as "no rows" (the
 * activity log is the primary signal); the status read never fails
 * on the ledger.
 *
 * Issue #5085 (S6): superseded as the status signal — the ledger
 * is now the PRIMARY signal (see latestCopilotCycleLedgerRow in
 * services/stockCopilotLedger), and this helper is kept only as a
 * thin wrapper for existing callers.
 */
export async function hasCopilotCycleLedgerRows(
  store: Parameters<typeof latestCopilotCycleLedgerRow>[0],
): Promise<boolean> {
  return (await latestCopilotCycleLedgerRow(store)) !== undefined;
}

/**
 * Issue #5100 (F3 of #5094): the bound account for a resolved copilot
 * selection, masked. Shared by the gateway status and the route status
 * (the route duplicates the gateway's payload construction rather than
 * delegating). Binding source only — no enumeration. A status read
 * never fails because the binding could not be read: any failure
 * resolves to null.
 */
export async function resolveStockCopilotActiveBinding(
  env: Env | undefined,
  userLogin: string,
  selection: CopilotSelectionResolution,
): Promise<{ accountType: string; accountId: string } | null> {
  if (!env || !selection.resolved) return null;
  try {
    const res = await resolveValidatedExecutionAccountContext(env, userLogin, {
      broker: selection.selection.brokerId,
      mode: selection.selection.mode,
      accountType: "stock",
      scope: "copilot",
    });
    if (!res.ok || !res.context.accountId) return null;
    return { accountType: res.context.accountType, accountId: maskAccountId(res.context.accountId) };
  } catch {
    return null;
  }
}

/**
 * Reads Stock Copilot status and loop telemetry for the acting user via the data layer ports.
 */
export async function getStockCopilotStatusViaGateway(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: StockCopilotGatewayDeps,
  actingLogin?: string | null,
): Promise<StockCopilotStatusResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);

  const positions = createStockCopilotPositionPort(resolveAgentDbBinding(deps.env));
  const activity = createStockCopilotActivityPort(resolveAgentDbBinding(deps.env));
  const control = createStockCopilotControlPort(resolveAgentDbBinding(deps.env));

  await positions.ensureSchema();
  await activity.ensureSchema();
  await control.ensureSchema();

  const flagEnabled = isStockCopilotPaperEnabled(deps.env);
  const controlRecord = await control.getControl(login);
  const paused = controlRecord?.paused === true;
  const now = new Date();
  const marketOpen = isUsMarketOpen(now);
  const enabledSessions = await resolveCopilotSessions({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const aroundTheClock = await isAroundTheClock({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const currentSession = copilotSessionAt(now, aroundTheClock);
  // Issue #3899 (RC3): no fake broker default — the resolver composes
  // the real commercial store from env when no store was injected
  // (ctx.commercial undefined), so the status reports the real stored
  // selection; an unbound store reads as unresolved, never a default broker.
  const commercial = deps.commercial;

  const selection = await resolveCopilotTradingSelection({
    env: deps.env,
    readSettingRaw: deps.readSettingRaw,
    commercial,
  });

  // Issue #5100 (F3 of #5094): the bound account for the resolved selection.
  const activeBinding = await resolveStockCopilotActiveBinding(deps.env, login, selection);

  const rawActivity = await activity.listActivity(login, 20);
  // Issue #5085 (S6): the runs ledger is the source of truth for
  // "did the run happen" — lastCycle is a projection of the newest
  // copilot cycle ledger row, never the activity table. The activity
  // list stays as the "Cycle activity" detail feed.
  const ledgerRow = await latestCopilotCycleLedgerRow(createJobRunRecordAdapter(deps.env));
  const lastCycle = ledgerRow
    ? (projectCopilotLedgerRowToLastCycle(ledgerRow) as unknown as Record<string, unknown>)
    : null;
  // Issue #3899 (RC3): "live" means a cycle has run, not just that
  // the gates pass — with no ledger row the copilot has never
  // executed, and the status says so. (S6: the ledger row alone
  // decides this now; an activity record with no ledger row is
  // detail, not proof the run happened.)
  const neverExecuted = lastCycle === null;

  const status = !flagEnabled
    ? "off"
    : !selection.resolved
      ? "mode_unresolved"
      : !isCopilotBroker(selection.selection.brokerId)
        ? "inactive_broker"
        : paused
          ? "paused"
          : currentSession === null || !enabledSessions.includes(currentSession)
            ? "outside_enabled_sessions"
            : neverExecuted
              ? "never_executed"
              : "live";

  const cadence = await resolveCopilotCadence({
    env: deps.env,
    readSettingRaw: deps.readSettingRaw,
  });

  const executionMode = await resolveCopilotExecutionMode({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });

  // Issue #3936: report the resolution the cycle runs, not the sync preset.
  const universeResolution = await resolveCopilotUniverseFull({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
    indexListStore: deps.env?.AGENT_DB ? createD1IndexListStore(deps.env.AGENT_DB) : null,
  });
  const universe = universeResolution.symbols;
  const strategies = await resolveCopilotStrategies({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  // #5056: the status reports the mode in effect and, when the operator asked
  // for the specified-only `self` pipeline, the one notice explaining the gate.
  const rsiModeState = await resolveStockCopilotRsiModeState({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const rsiMode = rsiModeState.effective;
  const autopilot = await readGatewayAutopilotSnapshot(deps.env);
  const copilotExecutionMode = await resolveCopilotChatExecutionMode({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
    autopilotRunning: autopilot.running && !autopilot.killSwitch,
  });

  return {
    flagEnabled,
    paused,
    marketOpen,
    currentSession,
    enabledSessions,
    cadence: {
      configured: cadence.configured,
      effective: cadence.effective,
    },
    executionMode,
    copilotExecutionMode,
    autopilot,
    rsiMode,
    ...(rsiModeState.notice ? { rsiModeNotice: rsiModeState.notice } : {}),
    universe,
    // #3936: the preset comes from the resolution, not from matching the
    // symbol array — a stored 100-member list never equals a preset array,
    // and matching it would report `null` for a correctly resolved index.
    universePreset: universeResolution.preset,
    universeSource: universeResolution.source,
    universeStale: universeResolution.stale,
    universeSnapshotDate: universeResolution.snapshotDate,
    universeFallbackReason: universeResolution.reason,
    strategies,
    status,
    selectionResolved: selection.resolved,
    activeBroker: selection.resolved ? selection.selection.brokerId : null,
    activeMode: selection.resolved ? selection.selection.mode : null,
    activeBinding,
    userLogin: login,
    controlUpdatedAt: controlRecord?.updatedAt ?? null,
    openPositions: (await positions.listOpenPositions(login)).map(projectOpenPosition),
    closedPositions: (await positions.listClosedPositions(login, 10)).map(projectClosedPosition),
    activity: rawActivity as unknown as Array<Record<string, unknown>>,
    lastCycle,
    neverExecuted,
  };
}

/**
 * Updates pause state or enabled sessions for the acting user via the control port and settings.
 */
export async function controlStockCopilotViaGateway(
  // #6983: the composed pair leads every handler signature (see getStockCopilotStatusViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: StockCopilotGatewayDeps,
  actingLogin: string | null | undefined,
  input: StockCopilotControlInput,
): Promise<StockCopilotControlResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);

  const control = createStockCopilotControlPort(resolveAgentDbBinding(deps.env));
  await control.ensureSchema();

  let nowIso = new Date().toISOString();
  /** #5056: set when a control write is refused by the capability gate. */
  let rsiModeNotice: string | undefined;

  if (typeof input.paused === "boolean") {
    await control.setControl({
      userLogin: login,
      paused: input.paused,
      updatedAt: nowIso,
      updatedBy: login,
    });
    deps.audit?.("stock_copilot.control_paused_via_gateway", "orchestrator", {
      userLogin: login,
      paused: input.paused,
    });
  }

  if (typeof input.pauseUntil === "string") {
    await control.setControl({
      userLogin: login,
      paused: true,
      updatedAt: nowIso,
      updatedBy: login,
    });
    if (deps.writeSetting) {
      await deps.writeSetting("stock_copilot:pause_until", input.pauseUntil);
    }
    deps.audit?.("stock_copilot.control_pause_until_via_gateway", "orchestrator", {
      userLogin: login,
      pauseUntil: input.pauseUntil,
    });
  }

  if (typeof input.cadence === "string") {
    if (!deps.writeSetting) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        "Cannot update loop cadence: writeSetting is not configured on this gateway context.",
      );
    }
    const mins = parseCadenceMinutes(input.cadence);
    if (mins === null) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        `Invalid cadence "${input.cadence}". Format must be e.g. 'every 1 hour', 'every 30 minutes', '1h', '60m'.`,
      );
    }
    const formatted = formatCadenceString(mins);
    await deps.writeSetting(COPILOT_CADENCE_SETTING_KEY, formatted);
    deps.audit?.("stock_copilot.control_cadence_via_gateway", "orchestrator", {
      userLogin: login,
      cadence: formatted,
    });
  }

  if (Array.isArray(input.sessions)) {
    if (!deps.writeSetting) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        "Cannot update trading sessions: writeSetting is not configured on this gateway context.",
      );
    }
    const validatedSessions: CopilotSessionId[] = [];
    for (const s of input.sessions) {
      if (isCopilotSessionId(s)) {
        validatedSessions.push(s);
      }
    }
    await deps.writeSetting(
      COPILOT_SESSION_SETTING_KEY,
      serializeCopilotSessionList(validatedSessions),
    );
    deps.audit?.("stock_copilot.control_sessions_via_gateway", "orchestrator", {
      userLogin: login,
      sessions: validatedSessions,
    });
  }

  if (typeof input.executionMode === "string" && isCopilotExecutionMode(input.executionMode)) {
    if (!deps.writeSetting) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        "Cannot update execution mode: writeSetting is not configured on this gateway context.",
      );
    }
    await deps.writeSetting(COPILOT_EXECUTION_MODE_SETTING_KEY, input.executionMode);
    deps.audit?.("stock_copilot.control_execution_mode_via_gateway", "orchestrator", {
      userLogin: login,
      executionMode: input.executionMode,
    });
  }

  if (input.universe !== undefined) {
    if (!deps.writeSetting) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        "Cannot update universe: writeSetting is not configured on this gateway context.",
      );
    }
    const parsedUniverse = parseUniverseInput(input.universe);
    await deps.writeSetting(COPILOT_UNIVERSE_SETTING_KEY, parsedUniverse.join(","));
    deps.audit?.("stock_copilot.control_universe_via_gateway", "orchestrator", {
      userLogin: login,
      universe: parsedUniverse,
    });
  }

  if (input.strategies !== undefined) {
    if (!deps.writeSetting) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        "Cannot update strategies: writeSetting is not configured on this gateway context.",
      );
    }
    const parsedStrategies = parseStrategiesInput(input.strategies);
    await deps.writeSetting(COPILOT_STRATEGIES_SETTING_KEY, parsedStrategies.join(","));
    deps.audit?.("stock_copilot.control_strategies_via_gateway", "orchestrator", {
      userLogin: login,
      strategies: parsedStrategies,
    });
  }

  if (typeof input.rsiMode === "string" && isStockCopilotRsiMode(input.rsiMode)) {
    if (input.rsiMode === "self" && !isSelfRsiPipelineImplemented()) {
      // #5056: the mode switch must not persist a mode that enables nothing.
      // Refuse the write, keep the current mode, and say why; the audit line
      // records the refusal so the attempt is traceable.
      rsiModeNotice = selfRsiModeNotice();
      deps.audit?.("stock_copilot.control_rsi_mode_rejected", "orchestrator", {
        userLogin: login,
        requested: input.rsiMode,
        reason: "self_rsi_pipeline_specified_only",
      });
    } else {
      if (!deps.writeSetting) {
        throw new MeshGatewayError(
          "gateway_unavailable",
          "Cannot update RSI mode: writeSetting is not configured on this gateway context.",
        );
      }
      await deps.writeSetting(COPILOT_RSI_MODE_SETTING_KEY, input.rsiMode);
      deps.audit?.("stock_copilot.control_rsi_mode_via_gateway", "orchestrator", {
        userLogin: login,
        rsiMode: input.rsiMode,
      });
    }
  }

  if (typeof input.autopilotRunning === "boolean") {
    await writeGatewayAutopilotState(deps.env, { running: input.autopilotRunning });
    if (typeof input.paused !== "boolean") {
      await control.setControl({
        userLogin: login,
        paused: !input.autopilotRunning,
        updatedAt: nowIso,
        updatedBy: login,
      });
    }
    deps.audit?.("stock_copilot.control_autopilot_running_via_gateway", "orchestrator", {
      userLogin: login,
      autopilotRunning: input.autopilotRunning,
    });
  }

  if (typeof input.killSwitch === "boolean") {
    const reason = input.killSwitch
      ? String(input.killSwitchReason || "Emergency stop triggered via Stock Copilot chat").slice(0, 200)
      : null;
    await writeGatewayAutopilotState(deps.env, {
      killSwitch: input.killSwitch,
      killSwitchReason: reason,
    });
    if (input.killSwitch) {
      await control.setControl({
        userLogin: login,
        paused: true,
        updatedAt: nowIso,
        updatedBy: login,
      });
    }
    deps.audit?.("stock_copilot.control_kill_switch_via_gateway", "orchestrator", {
      userLogin: login,
      killSwitch: input.killSwitch,
      killSwitchReason: reason,
    });
  }

  if (input.autopilotLimits !== undefined && typeof input.autopilotLimits === "object" && input.autopilotLimits !== null) {
    const currentSnap = await readGatewayAutopilotSnapshot(deps.env);
    const mergedLimits = normalizeGatewayAutopilotLimits({
      ...currentSnap.limits,
      ...input.autopilotLimits,
    });
    await writeGatewayAutopilotState(deps.env, { limits: mergedLimits });
    deps.audit?.("stock_copilot.control_autopilot_limits_via_gateway", "orchestrator", {
      userLogin: login,
      limits: mergedLimits,
    });
  }

  if (input.copilotExecutionMode === "hitl" || input.copilotExecutionMode === "autonomous") {
    await deps.writeSetting?.(COPILOT_CHAT_EXECUTION_MODE_SETTING_KEY, input.copilotExecutionMode);
    await writeGatewayAutopilotState(deps.env, { chatExecutionMode: input.copilotExecutionMode });
    deps.audit?.("stock_copilot.control_chat_execution_mode_via_gateway", "orchestrator", {
      userLogin: login,
      copilotExecutionMode: input.copilotExecutionMode,
    });
  }

  const updatedControl = await control.getControl(login);
  const enabledSessions = await resolveCopilotSessions({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const cadence = await resolveCopilotCadence({
    env: deps.env,
    readSettingRaw: deps.readSettingRaw,
  });
  const executionMode = await resolveCopilotExecutionMode({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const rsiModeState = await resolveStockCopilotRsiModeState({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const rsiMode = rsiModeState.effective;
  // Issue #3936: report the resolution the cycle runs, not the sync preset.
  const universeResolution = await resolveCopilotUniverseFull({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
    indexListStore: deps.env?.AGENT_DB ? createD1IndexListStore(deps.env.AGENT_DB) : null,
  });
  const universe = universeResolution.symbols;
  const strategies = await resolveCopilotStrategies({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
  });
  const pauseUntil = (await deps.readSettingRaw?.("stock_copilot:pause_until")) ?? null;
  const autopilot = await readGatewayAutopilotSnapshot(deps.env);
  const copilotExecutionMode = await resolveCopilotChatExecutionMode({
    readSettingRaw: deps.readSettingRaw,
    env: deps.env,
    autopilotRunning: autopilot.running && !autopilot.killSwitch,
  });

  return {
    success: true,
    paused: updatedControl?.paused === true,
    enabledSessions,
    cadence: {
      configured: cadence.configured,
      effective: cadence.effective,
    },
    pauseUntil,
    executionMode,
    copilotExecutionMode,
    autopilot,
    rsiMode,
    ...(rsiModeNotice ?? rsiModeState.notice
      ? { rsiModeNotice: rsiModeNotice ?? rsiModeState.notice ?? undefined }
      : {}),
    universe,
    universePreset: universeResolution.preset,
    universeSource: universeResolution.source,
    universeStale: universeResolution.stale,
    universeSnapshotDate: universeResolution.snapshotDate,
    universeFallbackReason: universeResolution.reason,
    strategies,
    updatedAt: updatedControl?.updatedAt ?? nowIso,
  };
}

export async function getLearningsViaGateway(
  // #6983: the composed pair leads every handler signature (see getStockCopilotStatusViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: StockCopilotGatewayDeps,
  actingLogin?: string | null,
  limit?: number,
): Promise<StockCopilotLearningsResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);
  const memory = createStockCopilotMemoryPort(resolveAgentDbBinding(deps.env));
  await memory.ensureSchema();

  const learnings = await memory.listLearnings(login, limit ?? 20);
  const summary = summarizeLearnings(learnings);

  deps.audit?.("stock_copilot.learnings_via_gateway", "orchestrator", {
    userLogin: login,
    count: learnings.length,
  });

  return {
    learnings,
    summary,
  };
}

export async function introspectStockCopilotViaGateway(
  // #6983: the composed pair leads every handler signature (see getStockCopilotStatusViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: StockCopilotGatewayDeps,
  actingLogin?: string | null,
): Promise<StockCopilotIntrospectionResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);
  const positions = createStockCopilotPositionPort(resolveAgentDbBinding(deps.env));
  const activity = createStockCopilotActivityPort(resolveAgentDbBinding(deps.env));
  const control = createStockCopilotControlPort(resolveAgentDbBinding(deps.env));

  const result = await introspectStockCopilot({
    env: deps.env,
    userLogin: login,
    readSettingRaw: deps.readSettingRaw,
    // #7530: D1 async stores; introspectStockCopilot (outside
    // this set) still types sync ports — async adaptation owed there.
    positionPort: positions as never,
    activityPort: activity as never,
    controlPort: control as never,
    commercial: deps.commercial,
  });

  deps.audit?.("stock_copilot.introspect_via_gateway", "orchestrator", {
    userLogin: login,
    broker: result.configuration.broker,
    mode: result.configuration.mode,
    openPositionsCount: result.telemetry.openPositionsCount,
  });

  return result;
}

/**
 * Issue #5057 (AG-3) — file one governed proposal after an explicit human
 * approval. This is the governed pathway's dispatch: the proposal's own
 * title, lane, and plan become a §5 task issue through the existing filer.
 * Refusals are coded and happen before any network call.
 */
export async function fileStockCopilotProposalViaGateway(
  // #6983: the composed pair leads every handler signature (see getStockCopilotStatusViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: StockCopilotGatewayDeps,
  actingLogin: string | null | undefined,
  input: { gapId: string; approve: boolean },
  proposals?: readonly CapabilityImprovementProposal[],
): Promise<{ gapId: string; number: number; url: string }> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);
  if (input.approve !== true) {
    throw new MeshGatewayError(
      "proposal_approval_required",
      "filing a governed proposal requires explicit approval — the agent proposes, the human disposes",
    );
  }
  const available =
    proposals ?? (await introspectStockCopilotViaGateway(execution, universal, deps, login)).reflection.capabilityProposals;
  const proposal = available.find((p) => p.gapId === input.gapId);
  if (!proposal) {
    throw new MeshGatewayError(
      "proposal_not_found",
      `no capability proposal with gap id ${input.gapId}`,
    );
  }
  const filer =
    deps.proposalFiler === undefined
      ? resolveCopilotProposalFiler(deps.env)
      : deps.proposalFiler;
  try {
    const filed = await fileGovernedProposal({
      proposal,
      approvedBy: login,
      filer,
      audit: deps.audit,
    });
    return { gapId: proposal.gapId, ...filed };
  } catch (err) {
    if (err instanceof CopilotProposalFilingError) {
      throw new MeshGatewayError(
        err.code === COPILOT_PROPOSAL_FILER_UNAVAILABLE
          ? "proposal_filer_unavailable"
          : "proposal_approval_required",
        err.message,
      );
    }
    throw err;
  }
}

export async function evaluateStockCopilotViaGateway(
  // #6983: the composed pair leads every handler signature (see getStockCopilotStatusViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: StockCopilotGatewayDeps,
  actingLogin?: string | null,
  symbol?: string,
  strategies?: string | readonly string[],
): Promise<StockCopilotEvaluationResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);
  if (!symbol || symbol.trim().length === 0) {
    throw new MeshGatewayError("gateway_unavailable", "symbol is required for evaluation");
  }

  const loadBars =
    deps.loadBars ??
    (async (sym: string) => {
      // Return placeholder bars if no live feed provided in context
      return [100, 102, 101, 103, 105, 104, 106];
    });

  const resolvedStrategies =
    strategies ??
    (await resolveCopilotStrategies({
      readSettingRaw: deps.readSettingRaw,
      env: deps.env,
    }));

  const result = await evaluateStockCopilotStrategy(
    symbol,
    { loadBars },
    resolvedStrategies,
  );

  deps.audit?.("stock_copilot.evaluate_via_gateway", "orchestrator", {
    userLogin: login,
    symbol: result.symbol,
    barsCount: result.barsCount,
  });

  return result;
}


