// superseded-by: src/data/seedRowStores.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #7654 / #7827 item 5 — seed row store adapters for the
 * SupraReg seeding mechanism: D1 (production, AGENT_DB) and
 * in-memory (tests). Smart seeding reads/writes the SAME table
 * operator rows live in, with per-row provenance
 * (seed_hash/seed_version/operator_modified) — no second
 * override table. Identifiers are allowlisted against the
 * seed-file areas; a table/column outside them refuses by
 * name, values always bound.
 */
import {
  ALL_SEED_ROW_AREAS,
  seedRowId,
  type SeedCell,
  type SeedRowRecord,
  type SeedRowStore,
  type SpineSeedArea,
} from "../supra/suprareg/core/seedRows";
import { BusinessError } from "../outcomes/outcomeAspects";

const ALLOWED = new Map(ALL_SEED_ROW_AREAS.map((a) => [a.table, new Set(a.columns)]));
/** Tables whose provenance seeding may stamp/read (definitions written by their own store). */
const PROVENANCE_TABLES = new Set([...ALLOWED.keys(), "job_pipeline_definitions"]);

function assertAllowed(area: SpineSeedArea): void {
  const columns = ALLOWED.get(area.table);
  if (!columns || area.columns.some((c) => !columns.has(c))) {
    throw new BusinessError("SEED_TABLE_NOT_ALLOWLISTED");
  }
}
function assertProvenanceTable(table: string, pkColumn: string): void {
  if (!PROVENANCE_TABLES.has(table) || !/^[a-z_]+$/.test(pkColumn)) {
    throw new BusinessError("SEED_TABLE_NOT_ALLOWLISTED");
  }
}

interface D1Like {
  prepare(sql: string): {
    bind(...params: unknown[]): {
      run(): Promise<unknown>;
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results: T[] } | T[]>;
    };
  };
}

export function createD1SeedRowStore(db: D1Like): SeedRowStore {
  return {
    async count(table) {
      if (!ALLOWED.has(table)) {
        throw new BusinessError("SEED_TABLE_NOT_ALLOWLISTED");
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
    async listSeedRows(area) {
      assertAllowed(area);
      const cols = [...area.columns, "seed_hash", "operator_modified"]
        .map((c) => `"${c}"`)
        .join(", ");
      const out = await db
        .prepare(`SELECT ${cols} FROM "${area.table}"`)
        .bind()
        .all<Record<string, SeedCell>>();
      const rows = Array.isArray(out) ? out : out.results;
      return rows.map((row) => {
        const cells = area.columns.map((c) => row[c] ?? null);
        return {
          id: seedRowId(area, cells),
          cells,
          seedHash: (row.seed_hash as string | null) ?? null,
          operatorModified: row.operator_modified === 1,
        };
      });
    },
    async putSeedRow(area, cells, hash, version) {
      assertAllowed(area);
      const cols = [...area.columns, "seed_hash", "seed_version", "operator_modified"];
      const marks = cols.map(() => "?").join(", ");
      const volatile = new Set(area.volatileColumns ?? []);
      const updates = area.columns
        .filter((c) => !area.pk.includes(c) && !volatile.has(c))
        .map((c) => `"${c}" = excluded."${c}"`);
      updates.push(
        `"seed_hash" = excluded."seed_hash"`,
        `"seed_version" = excluded."seed_version"`,
        `"operator_modified" = 0`,
      );
      await db
        .prepare(
          `INSERT INTO "${area.table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${marks}) ON CONFLICT (${area.pk.map((c) => `"${c}"`).join(", ")}) DO UPDATE SET ${updates.join(", ")}`,
        )
        .bind(...cells, hash, version, 0)
        .run();
    },
    async deleteSeedRow(area, id) {
      assertAllowed(area);
      const pkValues = id.split("\u001f");
      const where = area.pk.map((c) => `"${c}" = ?`).join(" AND ");
      await db
        .prepare(`DELETE FROM "${area.table}" WHERE ${where}`)
        .bind(...pkValues)
        .run();
    },
    async stampSeedProvenance(table, pkColumn, pkValue, hash, version) {
      assertProvenanceTable(table, pkColumn);
      await db
        .prepare(
          `UPDATE "${table}" SET "seed_hash" = ?, "seed_version" = ?, "operator_modified" = 0 WHERE "${pkColumn}" = ?`,
        )
        .bind(hash, version, pkValue)
        .run();
    },
    async listSeedProvenance(table, pkColumn) {
      assertProvenanceTable(table, pkColumn);
      const out = await db
        .prepare(
          `SELECT "${pkColumn}" AS id, "seed_hash" AS seedHash, "operator_modified" AS operatorModified FROM "${table}"`,
        )
        .bind()
        .all<{ id: string; seedHash: string | null; operatorModified: number }>();
      const rows = Array.isArray(out) ? out : out.results;
      return rows.map((r) => ({
        id: r.id,
        seedHash: r.seedHash ?? null,
        operatorModified: r.operatorModified === 1,
      }));
    },
  };
}

interface MemoryRow {
  cells: SeedCell[];
  seedHash: string | null;
  seedVersion: number | null;
  operatorModified: boolean;
}

export function createInMemorySeedRowStore(): SeedRowStore & {
  rows(table: string): unknown[][];
  /** Test hook: simulate an operator write in the same table. */
  operatorPut(area: SpineSeedArea, cells: readonly SeedCell[]): void;
} {
  const tables = new Map<string, Map<string, MemoryRow>>();
  const tableFor = (area: SpineSeedArea): Map<string, MemoryRow> => {
    let table = tables.get(area.table);
    if (!table) {
      table = new Map();
      tables.set(area.table, table);
    }
    return table;
  };
  return {
    async count(table) {
      return tables.get(table)?.size ?? 0;
    },
    async insertRows(area) {
      assertAllowed(area);
      const table = tableFor(area);
      for (const row of area.rows) {
        table.set(seedRowId(area, row), {
          cells: [...row], seedHash: null, seedVersion: null, operatorModified: false,
        });
      }
    },
    async listSeedRows(area): Promise<SeedRowRecord[]> {
      assertAllowed(area);
      return [...tableFor(area).entries()].map(([id, row]) => ({
        id, cells: row.cells, seedHash: row.seedHash,
        operatorModified: row.operatorModified,
      }));
    },
    async putSeedRow(area, cells, hash, version) {
      assertAllowed(area);
      const table = tableFor(area);
      const id = seedRowId(area, cells);
      const existing = table.get(id);
      const volatile = new Set(area.volatileColumns ?? []);
      const merged = cells.map((cell, i) =>
        existing && volatile.has(area.columns[i]) ? existing.cells[i] : cell,
      );
      table.set(id, {
        cells: merged, seedHash: hash, seedVersion: version, operatorModified: false,
      });
    },
    async deleteSeedRow(area, id) {
      assertAllowed(area);
      tableFor(area).delete(id);
    },
    async stampSeedProvenance() {
      // In-memory provenance for externally-written rows is not
      // modelled; the D1 store is the provenance authority.
    },
    async listSeedProvenance() {
      return [];
    },
    rows(table) {
      return [...(tables.get(table)?.values() ?? [])].map((r) => [...r.cells]);
    },
    operatorPut(area, cells) {
      const table = tableFor(area);
      const id = seedRowId(area, cells);
      const existing = table.get(id);
      table.set(id, {
        cells: [...cells],
        seedHash: existing?.seedHash ?? null,
        seedVersion: existing?.seedVersion ?? null,
        operatorModified: true,
      });
    },
  };
}
