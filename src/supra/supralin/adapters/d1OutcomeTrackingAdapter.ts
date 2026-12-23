/** #7530 DO-exit: D1 adapter (supralin home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #2356 (#1976 step 4c) — the DO-SQLite implementation
 * of the outcome-tracking port: the legacy src/services/
 * outcomeTracking.ts, moved into the data layer
 * statement-for-statement. The mas_outcomes side of the join
 * goes through the goal/scenario port (constructor-injected),
 * exactly as the legacy module went through
 * goalScenarioStore's listOutcomes. The service module is
 * now a re-export shim over this adapter and
 * outcomeTrackingPorts.
 */
import type { GoalScenarioStore } from "../../../data/goalScenarioPorts";
import {
  OUTCOME_TRACKING_TABLE,
  summarizeTrackingEvents,
  type OutcomeTrackingSqlExecutor,
  type OutcomeTrackingStore,
  type OutcomeTrackingSummary,
  type OutcomesPathEntry,
  type RecordOutcomeTerminalInput,
  type StartOutcomeTrackingInput,
  type TrackingEvent,
} from "../../../data/outcomeTrackingPorts";
import type { TrackRecord } from "../../../services/researchTrackRecord";

export class D1OutcomeTrackingStore {
  private exec = (sql: string, ...p: unknown[]) => execD1(this.db, sql, ...p);
  constructor(private readonly db: D1Database,
    private readonly goals: Pick<GoalScenarioStore, "listOutcomes"> | { listOutcomes(userLogin: string): Promise<ReturnType<GoalScenarioStore["listOutcomes"]>> },
  ) {}

  async ensureSchema(): Promise<void> { /* schema pre-deploy in D1 (#7530) */ }

  private async readEvents(userLogin: string): Promise<TrackingEvent[]> {
    
    const rows = Array.from(
      await this.exec(
        `SELECT event_json FROM ${OUTCOME_TRACKING_TABLE} WHERE user_login = ? ORDER BY seq ASC`,
        userLogin
      )
    ) as any[];
    return rows.map((r) => JSON.parse(String(r.event_json)) as TrackingEvent);
  }

  private async appendEvent(userLogin: string, event: TrackingEvent): Promise<void> {
    
    await this.exec(
      `INSERT INTO ${OUTCOME_TRACKING_TABLE} (id, user_login, recommendation_ref, seq, event_kind, event_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `ot-${userLogin}-${event.recommendationRef}-${event.seq}`,
      userLogin,
      event.recommendationRef,
      event.seq,
      event.kind,
      JSON.stringify(event),
      event.at
    );
  }

  private async summaryFor(
    userLogin: string,
    recommendationRef: string,
  ): Promise<OutcomeTrackingSummary | null> {
    const events = (await this.readEvents(userLogin)).filter(
      (e) => e.recommendationRef === recommendationRef
    );
    return summarizeTrackingEvents(events);
  }

  async start(userLogin: string, input: StartOutcomeTrackingInput): Promise<OutcomeTrackingSummary | null> {
    const existing = await this.summaryFor(userLogin, input.recommendationRef);
    if (existing) return existing;

    const outcome = (await this.goals.listOutcomes(userLogin)).find(
      (o) => o.recommendationRef === input.recommendationRef
    );
    if (!outcome) return null;

    const now = input.now ?? new Date();
    const provenance = {
      screenRunRef: input.screenRunRef ?? outcome.screenRunRef ?? null,
      goalId: input.goalId ?? outcome.goalId ?? null,
      scenarioId: input.scenarioId ?? outcome.scenarioId ?? null,
      weightsVersion: input.weightsVersion ?? null,
      evalSetVersion: input.evalSetVersion ?? null,
      expiryDate: input.expiryDate ?? null,
    };
    const seq = (await this.readEvents(userLogin)).length + 1;
    await this.appendEvent(userLogin, {
      seq,
      recommendationRef: input.recommendationRef,
      kind: "tracked",
      at: now.toISOString(),
      provenance,
    });
    return await this.summaryFor(userLogin, input.recommendationRef);
  }

  async recordTerminal(
    userLogin: string,
    recommendationRef: string,
    input: RecordOutcomeTerminalInput,
  ): Promise<{ appended: boolean; reason?: string }> {
    const summary = await this.summaryFor(userLogin, recommendationRef);
    if (!summary) return { appended: false, reason: "recommendation is not tracked" };
    if (summary.status !== "open") {
      return {
        appended: false,
        reason: `already terminal (${summary.status}); the first terminal record stands`,
      };
    }
    const now = input.now ?? new Date();
    const seq = (await this.readEvents(userLogin)).length + 1;
    await this.appendEvent(userLogin, {
      seq,
      recommendationRef,
      kind: input.kind,
      at: now.toISOString(),
      pnlAfterCost: input.pnlAfterCost ?? null,
      notes: input.notes,
    });
    return { appended: true };
  }

  async list(userLogin: string): Promise<OutcomeTrackingSummary[]> {
    const events = await this.readEvents(userLogin);
    const byRef = new Map<string, TrackingEvent[]>();
    for (const e of events) {
      const list = byRef.get(e.recommendationRef) ?? [];
      list.push(e);
      byRef.set(e.recommendationRef, list);
    }
    const out: OutcomeTrackingSummary[] = [];
    for (const list of byRef.values()) {
      const s = summarizeTrackingEvents(list);
      if (s) out.push(s);
    }
    return out.sort((a, b) => (a.trackedAt < b.trackedAt ? 1 : -1));
  }

  async expireDue(
    userLogin: string,
    input: { now: Date; finalPnlByRef: Record<string, number> },
  ): Promise<{ expired: string[]; awaitingPrice: string[] }> {
    const expired: string[] = [];
    const awaitingPrice: string[] = [];
    const nowIso = input.now.toISOString();
    for (const summary of await this.list(userLogin)) {
      if (summary.status !== "open") continue;
      const expiry = summary.provenance.expiryDate;
      if (!expiry || expiry > nowIso.slice(0, 10)) continue;
      const pnl = input.finalPnlByRef[summary.recommendationRef];
      if (typeof pnl !== "number") {
        awaitingPrice.push(summary.recommendationRef);
        continue;
      }
      const res = await this.recordTerminal(userLogin, summary.recommendationRef, {
        kind: "expired",
        pnlAfterCost: pnl,
        now: input.now,
      });
      if (res.appended) expired.push(summary.recommendationRef);
    }
    return { expired, awaitingPrice };
  }

  async buildPath(userLogin: string, track: TrackRecord): Promise<OutcomesPathEntry[]> {
    const tracking = new Map(
      (await this.list(userLogin)).map((s) => [s.recommendationRef, s])
    );
    return (await this.goals.listOutcomes(userLogin)).map((outcome) => ({
      outcome,
      tracking: outcome.recommendationRef
        ? (tracking.get(outcome.recommendationRef) ?? null)
        : null,
      trackIdeas: outcome.screenRunRef
        ? track.ideas.filter((i) => i.runId === outcome.screenRunRef)
        : [],
    }));
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
