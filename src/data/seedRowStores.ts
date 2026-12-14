/**
 * Issue #7654 — seed row store adapters for the SupraReg
 * seeding mechanism: D1 (production, AGENT_DB) and in-memory
 * (tests). Identifiers are allowlisted against the seed-file
 * areas — a table/column outside SPINE_SEED_AREAS refuses by
 * name, values always bound.
 */
import {
  SPINE_SEED_AREAS,
  type SeedRowStore,
  type SpineSeedArea,
} from "../supra/suprareg/core/seedRows";

const ALLOWED = new Map(SPINE_SEED_AREAS.map((a) => [a.table, new Set(a.columns)]));

function assertAllowed(area: SpineSeedArea): void {
  const columns = ALLOWED.get(area.table);
  if (!columns || area.columns.some((c) => !columns.has(c))) {
    throw new Error(
      `SEED_TABLE_NOT_ALLOWLISTED: "${area.table}" (${area.columns.join(",")}) is not a registered seed area — refusing.`,
    );
  }
}

interface D1Like {
  prepare(sql: string): {
    bind(...params: unknown[]): {
      run(): Promise<unknown>;
      first<T>(): Promise<T | null>;
    };
  };
}

export function createD1SeedRowStore(db: D1Like): SeedRowStore {
  return {
    async count(table) {
      if (!ALLOWED.has(table)) {
        throw new Error(`SEED_TABLE_NOT_ALLOWLISTED: "${table}" is not a registered seed area — refusing.`);
      }
      const row = await db
        .prepare(`SELECT COUNT(*) AS n FROM "${table}"`)
        .bind()
        .first<{ n: number }>();
      return row?.n ?? 0;
    },
    async insertRows(area) {
      assertAllowed(area);
      const cols = area.columns.map((c) => `"${c}"`).join(", ");
      const marks = area.columns.map(() => "?").join(", ");
      for (const row of area.rows) {
        await db
          .prepare(`INSERT INTO "${area.table}" (${cols}) VALUES (${marks})`)
          .bind(...row)
          .run();
      }
    },
  };
}

export function createInMemorySeedRowStore(): SeedRowStore & {
  rows(table: string): unknown[][];
} {
  const tables = new Map<string, unknown[][]>();
  return {
    async count(table) {
      return tables.get(table)?.length ?? 0;
    },
    async insertRows(area) {
      assertAllowed(area);
      tables.set(area.table, area.rows.map((r) => [...r]));
    },
    rows(table) {
      return tables.get(table) ?? [];
    },
  };
}
