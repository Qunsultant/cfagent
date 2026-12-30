/**
 * Shared async-job test harness (extracted from
 * tests/async_jobs_modes_1724.test.ts, #3309 — the harness is one
 * module now so the 202-parity test reuses the exact same fake SQL
 * and context builder instead of a third copy).
 *
 * Purpose-built fake SqlStorage (async_job_graph precedent) + UPDATE
 * support, and the AsyncJobsDeps builder the J01 contract tests
 * run against. Session-scoped reads, idempotent schedule arming,
 * and the audit spy are the same in every consumer.
 */
import { vi } from "vitest";
import { asyncJobTestDb } from "./async-job-test-db";
import type { AsyncJobsDeps } from "../src/supra/supraflo/index";

export const LEGACY_ASYNC_COLUMNS = [
  "job_id",
  "session_id",
  "capability",
  "display_name",
  "status",
  "payload_json",
  "result_json",
  "response_status",
  "error",
  "created_at",
  "updated_at",
  "started_at",
  "completed_at",
];

/** Purpose-built fake SqlStorage (async_job_graph precedent) + UPDATE support. */
export class FakeAsyncSql {
  columns: string[] = [];
  rows: Array<Record<string, unknown>> = [];

  exec(
    query: string,
    ...args: unknown[]
  ): { rowsWritten: number } & Iterable<Record<string, unknown>> {
    const q = query.trim().replace(/\s+/g, " ");
    const done = (rows: Array<Record<string, unknown>>, rowsWritten = 0) =>
      Object.assign([...rows], { rowsWritten });
    if (/^CREATE TABLE/i.test(q)) {
      if (this.columns.length === 0) this.columns = [...LEGACY_ASYNC_COLUMNS];
      return done([]);
    }
    if (/^PRAGMA table_info/i.test(q)) {
      return done(this.columns.map((name) => ({ name })));
    }
    const alter = q.match(/^ALTER TABLE mas_async_jobs ADD (?:COLUMN )?[`"]?(\w+)/i);
    if (alter) {
      if (!this.columns.includes(alter[1])) this.columns.push(alter[1]);
      return done([]);
    }
    if (/^CREATE INDEX/i.test(q)) return done([]);
    if (/^DELETE FROM mas_async_jobs/i.test(q)) {
      const before = this.rows.length;
      const where = q.match(/WHERE (.+)$/i)?.[1];
      if (where && !/SELECT/i.test(where)) {
        const conds = parseConditions(where, args);
        this.rows = this.rows.filter((row) => !conds.every((c) => matchCond(row, c)));
      } else if (!where) {
        this.rows = [];
      }
      return done([], before - this.rows.length);
    }
    if (/^INSERT INTO mas_async_jobs/i.test(q)) {
      const cols = q
        .match(/\(([^)]+)\)/)![1]
        .split(",")
        .map((c) => c.trim());
      const valueTokens = splitTopLevel(q.match(/VALUES \((.+)\)$/i)![1]);
      const row: Record<string, unknown> = {};
      let argIndex = 0;
      cols.forEach((col, i) => {
        const token = valueTokens[i]?.trim();
        row[col] = token === "?" ? (args[argIndex++] ?? null) : token?.replace(/^'|'$/g, "");
      });
      this.rows.push(row);
      return done([], 1);
    }
    if (/^UPDATE mas_async_jobs/i.test(q)) {
      const setClause = q.match(/SET (.+?) WHERE/i)![1];
      const whereClause = q.match(/WHERE (.+)$/i)![1];
      let argIndex = 0;
      const assignments: Array<{ col: string; value: unknown }> = [];
      for (const token of splitTopLevel(setClause)) {
        const m = token.trim().match(/^(\w+) = (\?|'[^']*'|NULL)$/i);
        if (!m) throw new Error(`FakeAsyncSql: unsupported SET token: ${token}`);
        assignments.push({
          col: m[1],
          value:
            m[2] === "?"
              ? args[argIndex++]
              : m[2].toUpperCase() === "NULL"
                ? null
                : m[2].replace(/^'|'$/g, ""),
        });
      }
      const conds = parseConditions(whereClause, args.slice(argIndex));
      let written = 0;
      for (const row of this.rows) {
        if (!conds.every((c) => matchCond(row, c))) continue;
        for (const a of assignments) row[a.col] = a.value;
        written++;
      }
      return done([], written);
    }
    if (/^SELECT/i.test(q)) return done(this.project(q, args));
    if (/^(CREATE|DROP|ALTER)/i.test(q)) return done([]);
    throw new Error(`FakeAsyncSql: unsupported query: ${q.slice(0, 80)}`);
  }

  private project(query: string, args: unknown[]): Array<Record<string, unknown>> {
    const listMatch = query.match(/SELECT (.+?) FROM mas_async_jobs/i);
    if (!listMatch) return [];
    let rows = [...this.rows];
    const whereMatch = query.match(/WHERE (.+?)( ORDER BY| GROUP BY| LIMIT|$)/i);
    if (whereMatch) {
      const conds = parseConditions(whereMatch[1], args);
      rows = rows.filter((row) => conds.every((c) => matchCond(row, c)));
    }
    const orderMatch = query.match(/ORDER BY (\w+)( DESC| ASC)?/i);
    if (orderMatch) {
      const dir = /DESC/i.test(orderMatch[2] ?? "") ? -1 : 1;
      rows.sort(
        (a, b) =>
          dir * String(a[orderMatch[1]] ?? "").localeCompare(String(b[orderMatch[1]] ?? "")),
      );
    }
    const limitMatch = query.match(/LIMIT (\?|\d+)/i);
    if (limitMatch) {
      const limit = limitMatch[1] === "?" ? Number(args[args.length - 1]) : Number(limitMatch[1]);
      if (Number.isFinite(limit) && limit >= 0) rows = rows.slice(0, limit);
    }
    const colsPart = listMatch[1].trim();
    if (/COUNT\(\*\) AS n/i.test(colsPart)) {
      const groupCol = query.match(/GROUP BY (\w+)/i)?.[1] ?? "status";
      const counts = new Map<unknown, number>();
      for (const row of rows) counts.set(row[groupCol], (counts.get(row[groupCol]) ?? 0) + 1);
      return [...counts.entries()].map(([v, n]) => ({ [groupCol]: v, n }));
    }
    if (colsPart === "*") return rows.map((row) => ({ ...row }));
    const cols = splitTopLevel(colsPart).map((c) => c.trim().split(/\s+/).pop()!);
    return rows.map((row) => {
      const out: Record<string, unknown> = {};
      for (const col of cols) out[col] = row[col] ?? null;
      return out;
    });
  }
}

function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  let inStr = false;
  for (const ch of s) {
    if (ch === "'") inStr = !inStr;
    if (!inStr && ch === "(") depth++;
    if (!inStr && ch === ")") depth--;
    if (ch === "," && depth === 0 && !inStr) {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

interface Cond {
  col: string;
  op: string;
  values: unknown[];
}
function parseConditions(where: string, args: unknown[]): Cond[] {
  const conds: Cond[] = [];
  let argIndex = 0;
  for (const part of where.split(/ AND /i)) {
    const c = part.trim().replace(/^\(|\)$/g, "");
    let m = c.match(/^(\w+) IS NOT NULL$/i);
    if (m) {
      conds.push({ col: m[1], op: "notnull", values: [] });
      continue;
    }
    m = c.match(/^(\w+) IS NULL$/i);
    if (m) {
      conds.push({ col: m[1], op: "null", values: [] });
      continue;
    }
    m = c.match(/^(\w+) IN \(([^)]+)\)$/i);
    if (m) {
      const values = splitTopLevel(m[2]).map((t) =>
        t.trim() === "?" ? args[argIndex++] : t.trim().replace(/^'|'$/g, ""),
      );
      conds.push({ col: m[1], op: "in", values });
      continue;
    }
    m = c.match(/^(\w+)\s*(<>|!=|<=|>=|=|<|>)\s*(\?|'[^']*'|[\w.]+)$/);
    if (m) {
      const value = m[3] === "?" ? args[argIndex++] : m[3].replace(/^'|'$/g, "");
      conds.push({ col: m[1], op: m[2], values: [value] });
      continue;
    }
    // Unrecognized condition: lenient (matches prior fake behavior).
  }
  return conds;
}
function matchCond(row: Record<string, unknown>, c: Cond): boolean {
  const cell = row[c.col] ?? null;
  switch (c.op) {
    case "null":
      return cell === null;
    case "notnull":
      return cell !== null;
    case "in":
      return c.values.includes(cell);
    case "=":
      return cell === c.values[0];
    case "<>":
    case "!=":
      return cell !== c.values[0];
    case "<":
      return String(cell ?? "") < String(c.values[0] ?? "");
    case ">":
      return String(cell ?? "") > String(c.values[0] ?? "");
    case "<=":
      return String(cell ?? "") <= String(c.values[0] ?? "");
    case ">=":
      return String(cell ?? "") >= String(c.values[0] ?? "");
    default:
      return true;
  }
}

export function makeAsyncCtx(sql: FakeAsyncSql, session = "session-1") {
  const storage = sql as unknown as AsyncJobsDeps["agentCtx"]["storage"]["sql"];
  const schedule = vi.fn().mockResolvedValue(undefined);
  const audit = vi.fn();
  const ctx = {
    // #7505: D1 ledger only — AGENT_DB fake over the same rows.
    env: { AGENT_DB: asyncJobTestDb(sql as never) },
    agentCtx: { storage: { sql: storage } },
    ensureTables: () => {
      sql.exec("CREATE TABLE IF NOT EXISTS mas_async_jobs (job_id TEXT PRIMARY KEY)");
      return storage;
    },
    sessionKey: () => session,
    schedule: ((...a: any[]) => schedule(...a)) as any,
    audit: ((...a: any[]) => audit(...a)) as any,
    getOrm: () => ({}) as any,
    routeRequest: async () => new Response("ok"),
    nlqSchedulingPort: () => undefined as any,
    copilotStockScreenPort: () => undefined as any,
    followupReportPort: () => ({}) as any,
    followupDeliveryPort: () => ({}) as any,
  } as unknown as AsyncJobsDeps;
  return { ctx, schedule, audit };
}
