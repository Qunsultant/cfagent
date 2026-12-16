/**
 * SupraTik core — Settings/ORM/audit/session host surface (#7621). mas_settings and the ORM tables remain DO-resident until their D1 homes land; the code no longer lives in the agent file.
 *
 * Extracted verbatim from src/agents/scheduled-agent.ts in the
 * #7606 one-PR thin-agent extraction: the agent file is a thin
 * wrapper delegating to this service through the host port
 * (../ports/host.ts). Behaviour, records, and provenance are
 * unchanged; only the code home moved.
 */
import type { ScheduledAgentRuntime } from "../ports/host";
import { createSettingsPort } from "../../../data/createSettingsPorts";
import { DatabaseORM } from "../../../orm";
import { createResourceUsagePort } from "../../../telemetry/createResourceUsagePorts";

export const scheduledAgentSettingsService = {
  /** The schedules routes' audit funnel on this host: fire-and-forget through the shared poster (best-effort — a failed post never fails the action it records). */
  audit(this: ScheduledAgentRuntime, type: string, agent: string, payload: Record<string, unknown>): void {
    void this.postScheduleAuditEvent({ type, agent, payload });
  },

  /** The instance key the ORM schema init is scoped to (mirrors OrchestratorAgent.sessionKey). */
  sessionKey(this: ScheduledAgentRuntime): string {
    return this.host.sessionId();
  },

  /**
   * Ensure the settings table the schedule controls and the
   * callback-run wrapper read (mas_settings on this host's storage).
   * The ORM schema init does NOT create it (ormFacade.ts), so this
   * explicit ensure is the wiring-flag follow-through: without it the
   * kill-switch and firing-rate reads throw and degrade to
   * firing-allowed.
   */
  async ensureScheduleTables(this: ScheduledAgentRuntime): Promise<void> {
    await createSettingsPort(this.host.sql).ensureSchema();
  },

  /**
   * Issue #992: the schedules routes' ORM accessor, moved as-is from
   * OrchestratorAgent.getOrm — a DatabaseORM over THIS host's
   * SqlStorage, schema-initialized for the instance. The tables it
   * creates (mas_messages, mas_events, webhook_replay_nonces, …)
   * live on ScheduledAgent now; the retention pass and the
   * options-analysis service do NOT run against this ORM in phase 1
   * — their trigger routes delegate to the orchestrator (see
   * onRequest) until their data moves.
   */
  getOrm(this: ScheduledAgentRuntime): DatabaseORM {
    const orm = new DatabaseORM(this.host.sql, {
      resourceSink: createResourceUsagePort(this.host.workerEnv()) ?? undefined,
    });
    orm.initializeSchema(this.sessionKey());
    return orm;
  },

  /**
   * Issue #7215 — the settings writer over THIS host's
   * mas_settings (the module fn over the settings port, same
   * shape as the orchestrator's writeSetting). The research
   * schedule run's Phase 6 steps write through it.
   */
  writeSetting(this: ScheduledAgentRuntime, key: string, value: string): void {
    createSettingsPort(this.host.sql).set(key, value);
  },

  /**
   * Issue #3121 (SupraTik phase 1, item 4) — the settings reader over
   * THIS host's mas_settings, same shape as the orchestrator's
   * readSettingRaw (the module fn over the settings port; a missing
   * table or failed read is null, never a throw). The copilot
   * declaration only reads the cadence here, which defaults when
   * unset — the cycle's real setting reads happen in the core, on
   * this host now (#7215).
   */
  readSettingRaw(this: ScheduledAgentRuntime, key: string): string | null {
    try {
      return createSettingsPort(this.host.sql).get(key);
    } catch {
      return null;
    }
  },
};
