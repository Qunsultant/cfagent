/**
 * @deprecated Issue #7895 — superseded by the D1 research task
 * ledger (`research_tasks`, src/data/d1ResearchTaskLedgerAdapter.ts
 * behind src/services/researchTaskLedger.ts). Per suprarec-SW-3
 * there is no DO→D1 data migration: rows in the DO
 * `research_task_store` table remain frozen history, readable
 * through this module as history only — no live route reads or
 * writes them. Phase 3 of the ResearchAgent elimination archives
 * this file with the class.
 */
import type {
  ResearchStoreSqlExecutor,
  ResearchTaskStorePort,
} from "./researchStorePorts";
import { doTableSql } from "./schemaComponent/doCatalogue.deprecated";

export class DoSqliteResearchTaskStore implements ResearchTaskStorePort {
  constructor(private readonly sql: ResearchStoreSqlExecutor) {}

  ensureSchema(): void {
    // Issue #577: durable task ledger store (key/value, same idiom as
    // research_settings — table is created in code, no wrangler migration).
    this.sql.exec(doTableSql("research_task_store"));
  }

  get(key: string): string | null {
    try {
      const rows = Array.from(
        this.sql.exec("SELECT value FROM research_task_store WHERE key = ?", key)
      ) as Array<{ value?: unknown }>;
      const v = rows[0]?.value;
      return typeof v === "string" ? v : null;
    } catch {
      return null;
    }
  }

  set(key: string, value: string): void {
    const now = new Date().toISOString();
    // DELETE+INSERT (not INSERT OR REPLACE) keeps MockSqlStorage compatible.
    this.sql.exec("DELETE FROM research_task_store WHERE key = ?", key);
    this.sql.exec(
      "INSERT INTO research_task_store (key, value, updated_at) VALUES (?, ?, ?)",
      key,
      value,
      now
    );
  }

  delete(key: string): void {
    this.sql.exec("DELETE FROM research_task_store WHERE key = ?", key);
  }

  list(prefix: string): Array<{ key: string; value: string }> {
    try {
      const rows = Array.from(
        this.sql.exec(
          "SELECT key, value FROM research_task_store WHERE key LIKE ?",
          `${prefix}%`
        )
      ) as Array<{ key?: unknown; value?: unknown }>;
      return rows
        .filter((r) => typeof r.key === "string" && typeof r.value === "string")
        .map((r) => ({ key: r.key as string, value: r.value as string }));
    } catch {
      return [];
    }
  }
}


/** In-memory twin of the deprecated DO task store (frozen-history tests only). */
export class InMemoryResearchTaskStore implements ResearchTaskStorePort {
  private readonly values = new Map<string, string>();
  ensureSchema(): void {}
  get(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  set(key: string, value: string): void {
    this.values.delete(key);
    this.values.set(key, value);
  }
  delete(key: string): void {
    this.values.delete(key);
  }
  list(prefix: string): Array<{ key: string; value: string }> {
    const out: Array<{ key: string; value: string }> = [];
    for (const [key, value] of this.values) {
      if (key.startsWith(prefix)) out.push({ key, value });
    }
    return out;
  }
}

