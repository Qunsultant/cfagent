/**
 * Issue #7530 DO-exit — composition root for the
 * orchestrator-owned table family over D1 (AGENT_DB):
 * mas_autopilot, mas_policy_verdicts,
 * mas_report_confirmations, mas_screener_presets. A missing
 * binding fails closed; there is no Durable Object fallback.
 * Autopilot/verdict ports were already async; confirmations
 * and presets are async here (D1 is async-only).
 *
 * This module is SERVER-ONLY in effect; client-reachable
 * modules must import the port TYPES from
 * orchestratorTablePorts.ts (type-only), never this root.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createD1AutopilotStateDb,
  D1AutopilotStateAdapter,
} from "./d1AutopilotStateAdapter";
import {
  createD1PolicyVerdictDb,
  D1PolicyVerdictAdapter,
} from "./d1PolicyVerdictAdapter";
import {
  createD1ReportConfirmationDb,
  D1ReportConfirmationAdapter,
} from "./d1ReportConfirmationAdapter";
import {
  deleteD1ScreenerPreset,
  getD1ScreenerPresetResolutionRow,
  insertD1ScreenerPreset,
  listD1ScreenerPresets,
} from "./d1ScreenerPresetsAdapter";
import {
  InMemoryAutopilotStateStore,
  InMemoryPolicyVerdictStore,
  InMemoryReportConfirmationStore,
  InMemoryScreenerPresetStore,
} from "./inMemoryOrchestratorTableAdapters";
import type {
  AutopilotStatePort,
  PolicyVerdictPort,
  ReportConfirmationPort,
  ScreenerPresetPort,
  ScreenerPresetRow,
} from "./orchestratorTablePorts";

/** Async twin of ScreenerPresetPort over D1. */
export interface AsyncScreenerPresetPort {
  ensureSchema(): Promise<void>;
  /** One user's presets, most recently updated first. */
  listByUser(userLogin: string): Promise<ScreenerPresetRow[]>;
  insertPreset(row: ScreenerPresetRow): Promise<void>;
  existsForUser(id: string, userLogin: string): Promise<boolean>;
  deleteForUser(id: string, userLogin: string): Promise<void>;
  getResolutionRow(
    id: string,
    userLogin: string,
  ): Promise<{ asset_class: unknown; criteria_json: unknown } | null>;
}

export interface OrchestratorTablePorts {
  autopilot: AutopilotStatePort;
  verdicts: PolicyVerdictPort;
  confirmations: D1ReportConfirmationAdapter;
  presets: AsyncScreenerPresetPort;
}

/** The in-memory test-double shape (sync port contracts). */
export interface InMemoryOrchestratorTablePorts {
  autopilot: AutopilotStatePort;
  verdicts: PolicyVerdictPort;
  confirmations: ReportConfirmationPort;
  presets: ScreenerPresetPort;
}

function d1ScreenerPresetPort(db: D1Database): AsyncScreenerPresetPort {
  return {
    async ensureSchema(): Promise<void> {
      /* D1 DDL runs pre-deploy (#7530) */
    },
    async listByUser(userLogin: string): Promise<ScreenerPresetRow[]> {
      const rows = await listD1ScreenerPresets(db, userLogin);
      // Port contract: most recently updated first. The D1
      // list helper orders by created_at; re-sort here so the
      // composed port keeps the contract.
      return [...rows].sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at),
      );
    },
    insertPreset: (row) => insertD1ScreenerPreset(db, row),
    async existsForUser(id: string, userLogin: string): Promise<boolean> {
      return (await getD1ScreenerPresetResolutionRow(db, id, userLogin)) !== null;
    },
    async deleteForUser(id: string, userLogin: string): Promise<void> {
      await deleteD1ScreenerPreset(db, id, userLogin);
    },
    getResolutionRow: (id, userLogin) =>
      getD1ScreenerPresetResolutionRow(db, id, userLogin),
  };
}

/** Compose the family's ports over the bound AGENT_DB. */
export function createOrchestratorTablePorts(
  d1: D1Database | undefined | null,
): OrchestratorTablePorts {
  if (!d1) {
    throw new BusinessError(
      "Orchestrator table storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  return {
    autopilot: new D1AutopilotStateAdapter(createD1AutopilotStateDb(d1)),
    verdicts: new D1PolicyVerdictAdapter(createD1PolicyVerdictDb(d1)),
    confirmations: new D1ReportConfirmationAdapter(
      createD1ReportConfirmationDb(d1),
    ),
    presets: d1ScreenerPresetPort(d1),
  };
}

/** Compose the family's ports over the in-memory adapters (tests). */
export function createInMemoryOrchestratorTablePorts(): InMemoryOrchestratorTablePorts {
  return {
    autopilot: new InMemoryAutopilotStateStore(),
    verdicts: new InMemoryPolicyVerdictStore(),
    confirmations: new InMemoryReportConfirmationStore(),
    presets: new InMemoryScreenerPresetStore(),
  };
}
