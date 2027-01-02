/**
 * Issue #7838 — the SupraRes screener service: the 13 screener
 * operations' deterministic home. Generated doors (REST + MCP)
 * and the remaining legacy callers (routeDispatch,
 * brokerScreenerWorkerApi) call these typed methods directly —
 * (input, userLogin), no Request, no path, no header, no
 * SERVICE_PATH indirection. Identity is the resolved userLogin
 * parameter; a caller header can never name another user.
 *
 * Composition: presets (screenerPresetService, D1 only), screen
 * run/read (screenerScreenService), the #7146 parent/child
 * collation as the ONE latest/history read (screenerCollation),
 * report downloads from R2 by the collation row's key, report
 * regenerate through the screener doors' regenerateLatestReport
 * (never the retired 501), and the D1 task ledger.
 */
import type { Env } from "../../../types";
import { createScreenerDoors, type ScreenerDoors } from "../doors/screenerDoors";
import {
  latestRunHistoryFromD1,
  latestScreenerRunsFromD1,
  reportBlobFromR2,
  type D1ScreenRun,
} from "./screenerCollation";
import {
  createScreenerPresetService,
  type PresetCreateInput,
  type ScreenerPresetStore,
} from "./screenerPresetService";
import {
  createScreenerScreenService,
  type ScreenReadInput,
  type ScreenRunInput,
  type ScreenerScreenServiceDeps,
} from "./screenerScreenService";
import { ScreenerServiceError } from "./screenerServiceError";
import { listFileDefinitions } from "../seeds/definitions";

export { ScreenerServiceError } from "./screenerServiceError";
/** Type-only barrel surface (#7614): the doors value stays a direct server import (#5828). */
export type { ScreenerDoors } from "../doors/screenerDoors";
export type {
  PresetCreateInput,
  ScreenerPreset,
  ScreenerPresetStore,
} from "./screenerPresetService";
export type { ScreenReadInput, ScreenRunInput, ScreenRunOutcome } from "./screenerScreenService";
export type { D1ScreenRun } from "./screenerCollation";

export interface ScreenerServiceDeps extends ScreenerScreenServiceDeps {
  /** Test seam: the D1 preset store. */
  presetStore?: ScreenerPresetStore;
  /** Test seam: the screener doors (regenerate + tasks). */
  doors?: ScreenerDoors;
  /** Test seam: the collation read. */
  latestRuns?: (userLogin: string, limit?: number) => Promise<D1ScreenRun[]>;
  /** Test seam: the R2 report blob read. */
  reportBlob?: (
    key: string,
    ext: "pdf" | "xlsx" | "csv",
  ) => Promise<{ bytes: Uint8Array; fileName: string } | null>;
}

export interface ReportDownload {
  bytes: Uint8Array;
  fileName: string;
  contentType: string;
}

const DOWNLOAD_CONTENT_TYPES = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
} as const;

export function createScreenerService(env: Env, deps: ScreenerServiceDeps) {
  const presets = createScreenerPresetService(
    env as unknown as { AGENT_DB?: unknown },
    deps.presetStore,
  );
  const screen = createScreenerScreenService(env, deps, presets);
  const doors = (): ScreenerDoors => deps.doors ?? createScreenerDoors(env as never, {});
  const latestRuns = (userLogin: string, limit?: number) =>
    deps.latestRuns
      ? deps.latestRuns(userLogin, limit)
      : latestScreenerRunsFromD1(env as unknown as Record<string, unknown>, userLogin, limit);

  /** The collation read, with the ledger-unavailable 503 named. */
  async function collation(userLogin: string, limit?: number): Promise<D1ScreenRun[]> {
    try {
      return await latestRuns(userLogin, limit);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const unavailable = /AGENT_DB is not bound/.test(message);
      throw new ScreenerServiceError(unavailable ? 503 : 500, message, {
        code: unavailable ? "SCREENER_RUN_LEDGER_NOT_CONFIGURED" : "FAILURE_UNEXPECTED_ERROR",
        details: { runs: [] },
      });
    }
  }

  async function reportDownload(
    format: "pdf" | "xlsx" | "csv",
    input: { key?: string },
    userLogin: string,
  ): Promise<ReportDownload> {
    const keyField = format === "pdf" ? "pdfKey" : format === "xlsx" ? "xlsxKey" : "csvKey";
    let key = input.key || undefined;
    if (!key) {
      const runs = await collation(userLogin, 1);
      key = runs[0]?.[keyField];
    }
    const blob = key
      ? deps.reportBlob
        ? await deps.reportBlob(key, format)
        : await reportBlobFromR2(env as unknown as Record<string, unknown>, key, format)
      : null;
    if (!blob) {
      const label = format === "pdf" ? "report" : `${format.toUpperCase()} report`;
      throw new ScreenerServiceError(404, `No screener ${label} available yet`, {
        code: "FAILURE_REPORT_ARTIFACT_MISSING",
      });
    }
    return { ...blob, contentType: DOWNLOAD_CONTENT_TYPES[format] };
  }

  return {
    screenRun: (input: ScreenRunInput, userLogin: string) => screen.screenRun(input, userLogin),
    screenRead: (input: ScreenReadInput, userLogin: string) => screen.screenRead(input, userLogin),
    presetsList: (input: Record<string, never>, userLogin: string) =>
      presets.presetsList(input, userLogin),
    presetsCreate: (input: PresetCreateInput, userLogin: string) =>
      presets.presetsCreate(input, userLogin),
    presetsDelete: (input: { id: string }, userLogin: string) =>
      presets.presetsDelete(input, userLogin),
    /** Patterns list: the externalized pattern definition files are
     * the one source; empty catalogue is a coded failure, never a
     * silent empty list. */
    async patternsList(
      _input: Record<string, never>,
      _userLogin: string,
    ): Promise<{
      patterns: Array<{
        pattern: string;
        id: string;
        description: string;
        status: string;
      }>;
    }> {
      const patterns = listFileDefinitions("pattern").map((d) => ({
        pattern: d.name,
        id: d.id,
        description: `${d.kind} pattern definition (SupraRes assets).`,
        status: d.status === "active" ? "configured" : "registered",
      }));
      if (patterns.length === 0) {
        throw new ScreenerServiceError(
          503,
          "[FAILURE_PATTERNS_CATALOGUE_EMPTY] No pattern definitions are published.",
          { code: "FAILURE_PATTERNS_CATALOGUE_EMPTY" },
        );
      }
      return { patterns };
    },

    /**
     * Regenerate the latest run's PDF through the doors'
     * regenerateLatestReport — the workflow-era regeneration,
     * never the retired DO pipeline's 501.
     */
    async reportRegenerate(
      _input: Record<string, never>,
      userLogin: string,
    ): Promise<{
      status: number;
      body: {
        pdfStatus: string;
        pdfKey?: string;
        pdfError?: string;
        timestamp?: string;
        reportUrl?: string;
      };
    }> {
      let out;
      try {
        out = await doors().regenerateLatestReport(userLogin);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: unknown })?.code;
        throw new ScreenerServiceError(
          code === "SUPRADOC_NOT_CONFIGURED" ? 503 : 500,
          message,
          ...(typeof code === "string" ? [{ code }] : []),
        );
      }
      if (!out.timestamp) {
        throw new ScreenerServiceError(404, out.pdfError || "No screener run to regenerate", {
          code: "FAILURE_REPORT_ARTIFACT_MISSING",
        });
      }
      return {
        status: out.pdfStatus === "generated" ? 200 : 502,
        body: {
          pdfStatus: out.pdfStatus,
          pdfKey: out.pdfKey,
          pdfError: out.pdfError,
          timestamp: out.timestamp,
          reportUrl: out.pdfKey
            ? `/api/v2/screener/reports.pdf?key=${encodeURIComponent(out.pdfKey)}`
            : undefined,
        },
      };
    },

    reportPdf: (input: { key?: string }, userLogin: string) =>
      reportDownload("pdf", input, userLogin),
    reportXlsx: (input: { key?: string }, userLogin: string) =>
      reportDownload("xlsx", input, userLogin),
    reportCsv: (input: { key?: string }, userLogin: string) =>
      reportDownload("csv", input, userLogin),

    /** Latest run: the collation's head, or null. One envelope at the door. */
    async latest(_input: Record<string, never>, userLogin: string): Promise<D1ScreenRun | null> {
      const runs = await collation(userLogin, 1);
      return runs[0] ?? null;
    },

    /** Run history: the same collation, limit-clamped by config. */
    async history(input: { limit?: number }, userLogin: string): Promise<D1ScreenRun[]> {
      return collation(userLogin, input.limit);
    },

    /**
     * Issue #8033 — goal latest/history: the same one collation,
     * kind "goal" (goal_screen canonical parents + standalone
     * body.result rows, honest artifact status via SupraDoc).
     */
    async goalHistory(input: { limit?: number }, userLogin: string): Promise<D1ScreenRun[]> {
      try {
        return await latestRunHistoryFromD1(
          env as unknown as Record<string, unknown>,
          userLogin,
          "goal",
          input.limit,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const unavailable = /AGENT_DB is not bound/.test(message);
        throw new ScreenerServiceError(unavailable ? 503 : 500, message, {
          ...(unavailable ? { code: "SCREENER_RUN_LEDGER_NOT_CONFIGURED" } : {}),
          details: { runs: [] },
        });
      }
    },

    /** Issue #8033 — options history: the same collation, kind "options". */
    async optionsHistory(input: { limit?: number }, userLogin: string): Promise<D1ScreenRun[]> {
      try {
        return await latestRunHistoryFromD1(
          env as unknown as Record<string, unknown>,
          userLogin,
          "options",
          input.limit,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const unavailable = /AGENT_DB is not bound/.test(message);
        throw new ScreenerServiceError(unavailable ? 503 : 500, message, {
          ...(unavailable ? { code: "SCREENER_RUN_LEDGER_NOT_CONFIGURED" } : {}),
          details: { runs: [] },
        });
      }
    },

    /**
     * Parameterized run lookup (#7838): status/stages/error/results
     * for one runId from the ledger. The runId is the task-ledger
     * id (stask-…) while a run is in flight, or the canonical
     * `screener:<timestamp>` / bare timestamp once recorded. Both
     * reads are owner-filtered, so another owner's run answers
     * exactly like a missing one: coded 404 SCREENER_RUN_NOT_FOUND.
     */
    async runRead(input: { runId: string }, userLogin: string) {
      const runId = (input.runId ?? "").trim();
      const notFound = () =>
        new ScreenerServiceError(404, `Screener run not found: ${runId}`, {
          code: "SCREENER_RUN_NOT_FOUND",
          details: { runId },
        });
      if (!runId) throw notFound();
      const doorSet = doors() as Partial<ScreenerDoors>;
      let task = null;
      try {
        task =
          typeof doorSet.getScreenerTask === "function"
            ? await doorSet.getScreenerTask(userLogin, runId)
            : null;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: unknown })?.code;
        throw new ScreenerServiceError(
          code === "SUPRADOC_NOT_CONFIGURED" ? 503 : 500,
          message,
          ...(typeof code === "string" ? [{ code }] : []),
        );
      }
      // Results: the collated canonical run, matched by the task's
      // run timestamp or by the runId itself.
      const runs = await collation(userLogin).catch((err: unknown) => {
        if (task) return [] as D1ScreenRun[];
        throw err;
      });
      const wantedTimestamp =
        task?.runTimestamp ??
        (runId.startsWith("screener:") ? runId.slice("screener:".length) : runId);
      const results = runs.find((run) => run.timestamp === wantedTimestamp) ?? null;
      if (!task && !results) throw notFound();
      if (task) {
        return {
          runId,
          status: task.status,
          stages: task.history.map((stage) => ({
            status: stage.status,
            at: stage.at,
            ...(stage.note ? { note: stage.note } : {}),
          })),
          error: task.error ?? results?.error ?? null,
          universe: task.universe,
          sector: task.sector,
          trigger: task.trigger,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          ...(task.totalScanned !== undefined
            ? { totalScanned: task.totalScanned }
            : results
              ? { totalScanned: results.totalScanned }
              : {}),
          ...(task.matchedCount !== undefined
            ? { matchedCount: task.matchedCount }
            : results
              ? { matchedCount: results.matchedCount }
              : {}),
          results,
        };
      }
      const run = results as D1ScreenRun;
      return {
        runId,
        status: run.success ? "completed" : "failed",
        stages: [{ status: run.success ? "completed" : "failed", at: run.timestamp }],
        error: run.error ?? null,
        ...(run.universe ? { universe: run.universe } : {}),
        sector: run.sector,
        ...(run.trigger ? { trigger: run.trigger } : {}),
        createdAt: run.timestamp,
        updatedAt: run.timestamp,
        totalScanned: run.totalScanned,
        matchedCount: run.matchedCount,
        results: run,
      };
    },

    /** Screener tasks from the D1 task ledger, owner-filtered. */
    async tasks(input: { limit?: number }, userLogin: string) {
      try {
        return await doors().listScreenerTasks(userLogin, input.limit);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: unknown })?.code;
        throw new ScreenerServiceError(
          code === "SUPRADOC_NOT_CONFIGURED" ? 503 : 500,
          message,
          ...(typeof code === "string" ? [{ code }] : []),
        );
      }
    },
  };
}

export type ScreenerService = ReturnType<typeof createScreenerService>;
