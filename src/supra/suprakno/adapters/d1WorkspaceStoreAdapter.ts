/** #7530 DO-exit: D1 adapter (suprakno home), portable ANSI SQL, schema pre-deploy. */
/**
 * Issue #3491 / #3896 — DO SQLite adapter for per-agent workspace files (`mas_agent_workspace_files`).
 *
 * Lives in `src/data/` per ADR 0022 D-D.2 so `src/actors/cfAgentsAdapter.ts`
 * contains zero above-layer SQL `.exec(` calls beyond its single `ActorStatePort` shim.
 */

export interface WorkspaceSqlLike {
  exec(sql: string, ...params: unknown[]): Iterable<unknown>;
}

export interface WorkspaceSqlRow {
  path: string;
  content?: string;
  size: number;
  updated_at?: string;
}

export function ensureWorkspaceSqlSchema(sql?: WorkspaceSqlLike): void {
  if (!sql?.exec) return;
  try {
  } catch {
    // Best-effort table creation when sql is a minimal mock
  }
}

export async function readWorkspaceSqlFile(db: D1Database,
  scopeId: string,
  canonicalPath: string
): { content: string; updatedAt?: string } | null {
  if (!sql?.exec) return null;
  ensureWorkspaceSqlSchema(sql);
  try {
    const rows = Array.from(
      await execD1(db, 
        `SELECT content, updated_at FROM mas_agent_workspace_files WHERE user_login = ? AND path = ? LIMIT 1`,
        scopeId,
        canonicalPath
      )
    ) as Array<{ content?: string; updated_at?: string }>;
    if (rows[0] && typeof rows[0].content === "string") {
      return { content: rows[0].content, updatedAt: rows[0].updated_at };
    }
  } catch {
    // Ignore when mock sql does not implement this table
  }
  return null;
}

export async function writeWorkspaceSqlFile(db: D1Database,
  scopeId: string,
  canonicalPath: string,
  content: string,
  size: number,
  updatedAt: string
): void {
  if (!sql?.exec) return;
  ensureWorkspaceSqlSchema(sql);
  try {
    await execD1(db, 
      `INSERT INTO mas_agent_workspace_files (user_login, path, content, size, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_login, path) DO UPDATE SET
         content = excluded.content,
         size = excluded.size,
         updated_at = excluded.updated_at`,
      scopeId,
      canonicalPath,
      content,
      size,
      updatedAt
    );
  } catch {
    // Best-effort SQLite write
  }
}

export async function deleteWorkspaceSqlFile(db: D1Database,
  scopeId: string,
  canonicalPath: string
): boolean {
  if (!sql?.exec) return false;
  ensureWorkspaceSqlSchema(sql);
  try {
    await execD1(db, 
      `DELETE FROM mas_agent_workspace_files WHERE user_login = ? AND path = ?`,
      scopeId,
      canonicalPath
    );
    return true;
  } catch {
    return false;
  }
}

export async function listWorkspaceSqlFiles(db: D1Database,
  scopeId: string
): WorkspaceSqlRow[] {
  if (!sql?.exec) return [];
  ensureWorkspaceSqlSchema(sql);
  try {
    const rows = Array.from(
      await execD1(db, 
        `SELECT path, size, updated_at FROM mas_agent_workspace_files WHERE user_login = ? ORDER BY path ASC`,
        scopeId
      )
    ) as Array<{ path?: string; size?: number; updated_at?: string }>;
    return rows
      .filter((r): r is { path: string; size?: number; updated_at?: string } => typeof r.path === "string" && r.path.length > 0)
      .map((r) => ({
        path: r.path,
        size: Number(r.size ?? 0),
        updated_at: r.updated_at,
      }));
  } catch {
    return [];
  }
}

async function execD1(db: D1Database, sql: string, ...params: unknown[]): Promise<any> {
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;
  if (/^\s*(SELECT|WITH)/i.test(sql)) return (await bound.all()).results;
  const r: any = await bound.run();
  return Object.assign([], { changes: r?.meta?.changes ?? 0 });
}
