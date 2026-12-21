/** #7530 DO-exit: D1 adapter (supraexe home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #5034 — DO SQLite adapter for `mas_ladder_states` (#3887);
 * a rung is recorded only after the broker returned an id.
 */
import type { SqlStorage } from "../../../orm";
import type { LadderStateStore, StoredLadderRung, StoredLadderState } from "../../../data/ladderStatePorts";

export interface AsyncLadderStateStore {
  save(state: StoredLadderState): Promise<void>;
  load(ladderId: string): Promise<StoredLadderState | null>;
}

export function createD1LadderStateStore(db: D1Database): AsyncLadderStateStore {
  let ensured = false;
  const ensure = () => {
    if (ensured) return;
    try {
      ensured = true;
    } catch {
      // A store that cannot create its table fails loud on the next save.
    }
  };

  return {
    async save(state: StoredLadderState) {
      
      await execD1(db, "DELETE FROM mas_ladder_states WHERE ladder_id = ?", state.ladderId);
      await execD1(db, 
        "INSERT INTO mas_ladder_states (ladder_id, symbol, entry_mode, spec_json, plan_json, placed_json, committed_notional, stopped_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        state.ladderId,
        state.symbol,
        state.entryMode,
        state.specJson,
        state.planJson,
        JSON.stringify(state.placed),
        state.committedNotional,
        state.stoppedBy,
        state.createdAt,
        state.updatedAt,
      );
    },
    async load(ladderId: string): Promise<StoredLadderState | null> {
      
      const row = Array.from(
        await execD1(db, "SELECT * FROM mas_ladder_states WHERE ladder_id = ?", ladderId),
      )[0] as Record<string, any> | undefined;
      if (!row) return null;
      let placed: StoredLadderRung[] = [];
      try {
        const parsed = JSON.parse(String(row.placed_json ?? "[]"));
        placed = Array.isArray(parsed) ? (parsed as StoredLadderRung[]) : [];
      } catch {
        placed = [];
      }
      return {
        ladderId: String(row.ladder_id),
        symbol: String(row.symbol ?? ""),
        entryMode: "baseBreakout",
        specJson: String(row.spec_json ?? "{}"),
        planJson: String(row.plan_json ?? "{}"),
        placed,
        committedNotional: Number(row.committed_notional ?? 0),
        stoppedBy: row.stopped_by ? String(row.stopped_by) : null,
        createdAt: String(row.created_at ?? ""),
        updatedAt: String(row.updated_at ?? ""),
      };
    },
  };
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
