/**
 * SupraRes core — the screener doors' pure selection logic (#8007).
 *
 * Everything here is a deterministic function of its inputs: login
 * resolution, limit normalization, run-result selection, latest
 * artifact-key picking, task owner filtering, and the quota tenant
 * resolution. The doors (doors/screenerDoors.ts) keep the I/O —
 * D1 reads, R2 stores, quota charging — and call these for every
 * decision, so the behavior the doors shipped with is pinned here
 * by tests/supra/suprares/component/core-convergence.generated.contract.medium.i2.test.ts.
 */
import type { ScreenerRunResult } from "../ports/screenerPorts";

export const SCREENER_DEFAULT_HISTORY_LIMIT = 50;
export const SCREENER_REPORT_SCAN_LIMIT = 100;

/**
 * The login a read answers for: per-call override, then the bound
 * login, then the configured service login (resolved lazily —
 * the thunk runs only when the first two miss). Null only when no
 * identity is configured at all.
 */
export function resolveLogin(
  override: string | null | undefined,
  boundLogin: string | undefined,
  serviceLogin: () => string | null,
): string | null {
  return override ?? boundLogin ?? serviceLogin();
}

/**
 * A history/task limit as the doors have always normalized it:
 * absent, zero, or NaN falls back to the default; fractional
 * floors; the result is at least 1.
 */
export function normalizeScreenerLimit(limit: number | undefined): number {
  const raw = limit ?? SCREENER_DEFAULT_HISTORY_LIMIT;
  return Math.max(1, Math.floor(raw) || SCREENER_DEFAULT_HISTORY_LIMIT);
}

/**
 * The doors' (userLoginOrLimit, limitArg) argument shape, parsed:
 * a string first argument is the login override, a number is the
 * limit; the second argument is the limit when the first is not.
 */
export function parseScreenerHistoryArgs(
  userLoginOrLimit?: string | number | null,
  limitArg?: number,
): { loginOverride: string | undefined; limit: number } {
  return {
    loginOverride:
      typeof userLoginOrLimit === "string" ? userLoginOrLimit : undefined,
    limit: normalizeScreenerLimit(
      typeof userLoginOrLimit === "number" ? userLoginOrLimit : limitArg,
    ),
  };
}

/**
 * Screener run results from canonical report rows, newest first:
 * a row whose kind is not "screener" contributes nothing, and a
 * screener row whose body does not parse as a run result
 * contributes nothing — never a fabricated result. A parent run
 * (body carries parentJobId + childReportIds) absorbs its child
 * runs: child rows never list separately, and the parent's
 * opportunities/matchedCount reflect the children's (#7146).
 */
export function selectScreenerResults<
  H extends { id: string; runId?: string; createdAt?: string },
>(
  rows: ReadonlyArray<{ hit: H; body: string }>,
  limit: number,
  kindOf: (row: { hit: H; body: string }) => string,
  parseResult: (body: string, createdAt?: string) => ScreenerRunResult | null,
): ScreenerRunResult[] {
  const screenerRows = rows.filter((row) => kindOf(row) === "screener");
  const parsedById = new Map<string, ScreenerRunResult>();
  const childIds = new Set<string>();
  const childRunIds = new Set<string>();
  const linkage = (body: string) => {
    try {
      return JSON.parse(body) as {
        parentJobId?: unknown;
        childReportIds?: unknown;
        childRunIds?: unknown;
      };
    } catch {
      return null;
    }
  };
  for (const { hit, body } of screenerRows) {
    const result = parseResult(body, hit.createdAt);
    if (result) parsedById.set(hit.id, result);
    const parsed = linkage(body);
    if (parsed && typeof parsed.parentJobId === "string" && parsed.parentJobId) {
      if (Array.isArray(parsed.childReportIds)) {
        for (const id of parsed.childReportIds) {
          if (typeof id === "string" && id) childIds.add(id);
        }
      }
      if (Array.isArray(parsed.childRunIds)) {
        for (const id of parsed.childRunIds) {
          if (typeof id === "string" && id) childRunIds.add(id);
        }
      }
    }
  }
  const results: ScreenerRunResult[] = [];
  for (const { hit, body } of screenerRows) {
    if (childIds.has(hit.id) || (hit.runId && childRunIds.has(hit.runId))) {
      continue;
    }
    const result = parsedById.get(hit.id);
    if (!result) continue;
    const parsed = linkage(body);
    if (
      parsed &&
      typeof parsed.parentJobId === "string" &&
      parsed.parentJobId &&
      Array.isArray(parsed.childReportIds)
    ) {
      const opportunities = parsed.childReportIds.flatMap((id) =>
        typeof id === "string" ? (parsedById.get(id)?.opportunities ?? []) : [],
      );
      if (opportunities.length > 0) {
        result.opportunities = opportunities;
        if (opportunities.length > result.matchedCount) {
          result.matchedCount = opportunities.length;
        }
      }
    }
    results.push(result);
    if (results.length >= limit) break;
  }
  return results;
}

/** The run-summary fields the latest-key pick reads. */
export interface RunSummaryLike {
  kind: string;
  source: string;
  pdfKey: string | null;
  xlsxKey: string | null;
  csvKey: string | null;
}

export type ArtifactKeyField = "pdfKey" | "xlsxKey" | "csvKey";

/**
 * The summaries a latest-key read considers: canonical rows only
 * for an owner-scoped read (job records carry no owner, so an
 * owner-scoped read never borrows another run's pointer); merged
 * with the engine's job run records when unscoped.
 */
export function mergeSummariesForLatestKey<T>(
  canonical: T[],
  jobRows: T[],
  userLogin: string | undefined,
  merge: (lists: T[][], limit: number) => T[],
  limit: number,
): T[] {
  return userLogin ? canonical : merge([canonical, jobRows], limit);
}

/**
 * The newest artifact key of one kind/format: the first row of
 * the kind carrying the key wins. A job-pipeline row answers a
 * screener-kind read (its runs are screener runs recorded by the
 * engine, kinded by their store).
 */
export function pickLatestArtifactKey(
  rows: ReadonlyArray<RunSummaryLike>,
  kind: string,
  field: ArtifactKeyField,
): string | null {
  for (const row of rows) {
    if (row.kind !== kind && !(kind === "screener" && row.source === "job-pipeline")) {
      continue;
    }
    const key = row[field];
    if (key) return key;
  }
  return null;
}

/** How many task rows a list read scans before owner filtering. */
export function taskScanLimit(capped: number): number {
  return Math.max(capped, SCREENER_REPORT_SCAN_LIMIT);
}

/** Tasks answering for one owner, capped. */
export function filterTasksForOwner<T extends { userLogin?: string }>(
  tasks: ReadonlyArray<T>,
  login: string,
  capped: number,
): T[] {
  return tasks.filter((task) => task.userLogin === login).slice(0, capped);
}

/** A task only when it belongs to the resolved owner. */
export function ownerCheckedTask<T extends { userLogin?: string }>(
  task: T | null,
  login: string,
): T | null {
  return task && task.userLogin === login ? task : null;
}

/**
 * The tenant a quota charge bills: an explicit tenant wins; a
 * bound tenant or caller-resolved platform context bills the
 * context's tenant; otherwise the login is its own tenant.
 */
export function resolveQuotaTenantId(args: {
  inputTenantId?: string;
  depsTenantId?: string;
  hasPlatformContext: boolean;
  contextTenantId: string;
  login: string;
}): string {
  return (
    args.inputTenantId ??
    (args.depsTenantId || args.hasPlatformContext
      ? args.contextTenantId
      : args.login)
  );
}
