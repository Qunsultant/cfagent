/** #7530 DO-exit: D1 adapter (supraflo home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #5034 — DO SQLite adapter for `mas_cancel_previews` (#3885).
 */
import type { SqlStorage } from "../../../orm";
import type { CancelPreviewRecord, CancelPreviewStore } from "../../../data/cancelPreviewPorts";

export interface AsyncCancelPreviewStore {
  save(record: Omit<CancelPreviewRecord, "usedAt">): Promise<void>;
  find(token: string): Promise<CancelPreviewRecord | null>;
  markUsed(token: string, usedAt: string): Promise<void>;
}

export function createD1CancelPreviewStore(db: D1Database): AsyncCancelPreviewStore {
  let ensured = false;
  const ensure = () => {
    if (ensured) return;
    try {
      ensured = true;
    } catch {
      // A store that cannot create its table still fails loud on save/find.
    }
  };
  const parse = (row: Record<string, any> | undefined): CancelPreviewRecord | null => {
    if (!row) return null;
    let ids: string[] = [];
    try {
      const parsed = JSON.parse(String(row.ids_json ?? "[]"));
      ids = Array.isArray(parsed) ? parsed.map((id) => String(id)) : [];
    } catch {
      ids = [];
    }
    return {
      token: String(row.token),
      ids,
      createdAt: String(row.created_at ?? ""),
      expiresAt: String(row.expires_at ?? ""),
      usedAt: row.used_at ? String(row.used_at) : null,
    };
  };

  return {
    async save(record) {
      
      await execD1(db, "DELETE FROM mas_cancel_previews WHERE token = ?", record.token);
      await execD1(db, 
        "INSERT INTO mas_cancel_previews (token, ids_json, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, NULL)",
        record.token,
        JSON.stringify(record.ids),
        record.createdAt,
        record.expiresAt,
      );
    },
    async find(token) {
      
      const row = Array.from(await execD1(db, "SELECT * FROM mas_cancel_previews WHERE token = ?", token))[0] as
        | Record<string, any>
        | undefined;
      return parse(row);
    },
    async markUsed(token, usedAt) {
      
      await execD1(db, "UPDATE mas_cancel_previews SET used_at = ? WHERE token = ?", usedAt, token);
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
