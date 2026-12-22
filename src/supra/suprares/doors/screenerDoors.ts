/**
 * Issue #5828 — the screener doors (SupraRes): the deterministic
 * surface that replaces the retired screener Durable Object's report /
 * latest / history / task getters. No logic lives on an agent: the
 * doors read D1 run records (SupraRec), fetch and store artifacts
 * in R2 through SupraDoc, and regenerate through the SupraDoc
 * engine + writer. A thin agent shell may delegate here over A2A;
 * every operation is equally callable without one
 * (agent-independence).
 *
 * Homes, per the #5828 inventory (MISSING builds):
 * - latest / history: D1 canonical run records, owner-filtered by
 *   the bound login (createScreenerDoors(env, { userLogin }) or
 *   (env, userLogin); a per-call userLogin argument overrides, and
 *   with neither the service login binds), merged with the
 *   engine's D1 job run records through
 *   runSummaries' merge logic for artifact pointers.
 * - artifact fetch by key: SupraDoc fetch, R2 direct, no DO meta,
 *   with the old getters' family prefix validation.
 * - options xlsx/csv + strategy report generation: the existing
 *   trading generators, stored through the SupraDoc writer door to
 *   R2 under the same key families, latest pointer included.
 * - regenerate: the D1 latest record re-rendered through
 *   generateReport and stored through the writer; the canonical
 *   row's pdf fields refresh in place.
 * - tasks: the D1 screener task ledger, owner-filtered.
 *
 * Fail-closed by name: D1 readers refuse with SUPRADOC_NOT_CONFIGURED
 * naming AGENT_DB when the binding is absent; artifact stores
 * refuse naming REPORTS_BUCKET (writer.ts). Artifact fetch keeps
 * the established getter contract — null when the key resolves to
 * nothing, unbound bucket included — so download routes keep their
 * 404 answer.
 */
import { codedMessage } from "../../../outcomes/outcomeAspects";
import { createD1ScreenerTaskStore } from "../../../data/d1ScreenerTaskStoreAdapter";
import { createD1McpStore } from "../../../data/d1McpStore";
import { createD1QuotaPort } from "../../../data/d1QuotaAdapter";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import { checkAndChargeUserRequestQuotaAsync, resolveUserRequestQuota } from "@supra/sec/throttle/userRequestQuota";
import { readUserRequestQuotaSettingsFromStore } from "../../supraset/core/quotaPolicy";
import {
  listScheduledReports,
  refreshCanonicalReportPdfFields,
  resolveCanonicalReportBody,
  type ScheduledReportHit,
} from "../../../services/scheduledReports";
import {
  listD1JobRunRecordSummaries,
  mergeRunSummaries,
  runSummaryFromReport,
  screenerRunResultFromReportBody,
  type RunSummary,
} from "../../../services/runSummaries";
import {
  DEFAULT_STALE_AFTER_MS,
  ScreenerTaskLedger,
  type ScreenerTask,
} from "../../../services/screenerTaskLedger";
import { withRetry } from "../../../services/resilience";
import { resolvePipelinePolicy } from "../../supraset/core/pipelinePolicy";
import { generateReport } from "@supra/doc";
import {
  fetchSupraDocArtifactForFamily,
  type SupraDocArtifactBytes,
  type SupraDocArtifactFamily,
} from "@supra/doc";
import {
  recordSupraDocArtifactKey,
  storeSupraDocArtifact,
} from "@supra/doc";
import {
  SUPRADOC_NOT_CONFIGURED,
  SupraDocError,
} from "@supra/doc";
import {
  generateOptionsXlsx,
  optionsXlsxFileName,
} from "@supra/doc";
import {
  generateOptionsCsv,
  optionsCsvFileName,
} from "@supra/doc";
import { generateStrategyReportCsv, generateStrategyReportPdf, generateStrategyReportXlsx, strategyReportFileName, type StrategyReportArtifactOutcome, type StrategyReportInput } from "@supra/doc";
import type { OptionScreenResult } from "../../../types";
import type { ScreenerRunResult } from "../ports/screenerPorts";
import { agentDbBinding, reportsBucketBinding } from "../../../config/envBindings";
import type { PlatformContext } from "../../supraset/core/platformContext";
import { screenerPlatformContextFor } from "./screenerPlatformContext";


/** The bindings the doors read; everything else rides through untouched. */
export interface ScreenerDoorsEnv {
  AGENT_DB?: unknown;
  REPORTS_BUCKET?: unknown;
  [key: string]: unknown;
}

/** Optional canonical-record identity for a generated artifact. */
export interface ScreenerArtifactRecordMeta {
  userLogin?: string;
  generationId?: string;
}

/**
 * Test seams. Production passes none: every reader/writer defaults
 * to its D1/R2 home. Fakes replace exactly one seam each.
 */
export interface ScreenerDoorsDeps {
  /** Bound login: the owner every no-arg read answers for. */
  userLogin?: string;
  /** #7743: catalogue service id (default stockscr). */
  serviceId?: string;
  /** #7743: tenant for the one PlatformContext identity. */
  tenantId?: string;
  /** #7743: tenant broker account; absent ⇒ no broker tuple. */
  accountId?: string;
  /** #7743: caller-resolved context; validated, never substituted. */
  platformContext?: PlatformContext;
  /** #7743: SupraWho/SupraSec identity/PDP absorbed by shared resolver. */
  execution?: import("@supra/sec/doors").ExecutionContext;
  /** #7743: SupraSet env/modes absorbed by shared resolver. */
  universal?: import("../../../config/environment").UniversalEnvContext;
  fetchArtifact?: (
    family: SupraDocArtifactFamily,
    key: string,
  ) => Promise<SupraDocArtifactBytes | null>;
  putArtifact?: (input: {
    key: string;
    fileName: string;
    bytes: Uint8Array;
    contentType: string;
    latestKey?: string;
  }) => Promise<{ key: string; fileName: string; sha256: string }>;
  listReports?: (opts: {
    userLogin?: string;
    limit: number;
  }) => Promise<ScheduledReportHit[]>;
  resolveReportBody?: (hit: ScheduledReportHit) => Promise<string | null>;
  listJobRunSummaries?: (limit: number) => Promise<RunSummary[]>;
  listTasks?: (limit: number) => Promise<ScreenerTask[]>;
  sweepTasks?: () => Promise<unknown[]>;
  pruneTasks?: () => Promise<unknown[]>;
  chargeQuota?: (input: {
    userLogin: string;
    tenantId: string;
    runId: string;
  }) => Promise<void>;
}

/** Latest-pointer keys, the families the old getters served. */
const LATEST_KEYS = {
  screenerPdf: "screener:latest.pdf",
  screenerXlsx: "screener:latest.xlsx",
  screenerCsv: "screener:latest.csv",
  optionsPdf: "options:latest.pdf",
  optionsXlsx: "options:latest.xlsx",
  optionsCsv: "options:latest.csv",
} as const;

const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DEFAULT_HISTORY_LIMIT = 50;
const REPORT_SCAN_LIMIT = 100;

function notConfigured(binding: string, operation: string): SupraDocError {
  return new SupraDocError(
    SUPRADOC_NOT_CONFIGURED,
    `${operation}: the ${binding} binding is not bound — refusing to answer from no record home.`,
  );
}

export function createScreenerDoors(
  env: ScreenerDoorsEnv,
  depsOrUserLogin: ScreenerDoorsDeps | string = {},
) {
  const deps: ScreenerDoorsDeps =
    typeof depsOrUserLogin === "string"
      ? { userLogin: depsOrUserLogin }
      : depsOrUserLogin;
  // Bindings arrive through the one env port (envBindings) —
  // doors never read AGENT_DB / REPORTS_BUCKET directly.
  const bindings = (env ?? {}) as Record<string, unknown>;
  const AGENT_DB = agentDbBinding(env);
  const REPORTS_BUCKET = reportsBucketBinding(env);
  // #7743: resolved once per doors instance from catalogue defaults.
  const platformContext = screenerPlatformContextFor({
    serviceId: deps.serviceId,
    userLogin: deps.userLogin ?? getServiceUserLogin(bindings as never) ?? undefined,
    tenantId: deps.tenantId,
    accountId: deps.accountId,
    platformContext: deps.platformContext,
    execution: deps.execution,
    universal: deps.universal,
  });

  /**
   * The login a read answers for: per-call override, then the
   * bound login, then the configured service login. Null only
   * when no identity is configured at all.
   */
  const resolveLogin = (override?: string | null): string | null =>
    override ?? deps.userLogin ?? getServiceUserLogin(bindings as never);

  /** resolveLogin, failing closed by name when no login resolves. */
  const requireLogin = (override: string | null | undefined, operation: string): string => {
    const login = resolveLogin(override);
    if (!login) {
      throw notConfigured("SERVICE_USER_LOGIN", operation);
    }
    return login;
  };

  const taskLedger = (): ScreenerTaskLedger => {
    if (!AGENT_DB) throw notConfigured("AGENT_DB", "screener task ledger");
    return new ScreenerTaskLedger(createD1ScreenerTaskStore(AGENT_DB as never));
  };

  const fetchArtifact = (
    family: SupraDocArtifactFamily,
    key: string,
  ): Promise<SupraDocArtifactBytes | null> =>
    deps.fetchArtifact
      ? deps.fetchArtifact(family, key)
      : fetchSupraDocArtifactForFamily(
          { env: { REPORTS_BUCKET } },
          family,
          key,
        );

  const putArtifact = (input: {
    key: string;
    fileName: string;
    bytes: Uint8Array;
    contentType: string;
    latestKey?: string;
  }) =>
    deps.putArtifact
      ? deps.putArtifact(input)
      : storeSupraDocArtifact(
          { env: bindings as never },
          input,
        );

  const requireDb = (operation: string): void => {
    if (!AGENT_DB && !deps.listReports && !deps.listTasks) {
      throw notConfigured("AGENT_DB", operation);
    }
  };

  /** Canonical report hits with pointer bodies resolved, newest first. */
  const reportHits = async (
    userLogin: string | undefined,
    limit: number,
  ): Promise<Array<{ hit: ScheduledReportHit; body: string }>> => {
    const hits = deps.listReports
      ? await deps.listReports({ userLogin, limit })
      : await listScheduledReports(bindings as never, { userLogin, limit });
    return Promise.all(
      hits.map(async (hit) => ({
        hit,
        body:
          (deps.resolveReportBody
            ? await deps.resolveReportBody(hit)
            : await resolveCanonicalReportBody(
                { REPORTS_BUCKET: REPORTS_BUCKET as never },
                hit,
              )) ?? "",
      })),
    );
  };

  /**
   * Screener run results from the D1 canonical records, newest
   * first, owner-filtered — the ONE read path every latest/history
   * surface consumes (HTTP door, A2A/MCP, StockHub). A canonical
   * row whose body is not a screener run result (per-format chain
   * rows, other families) contributes no result — never a
   * fabricated one. Issue #7146: a parent collation row IS a run
   * (timestamp = the row's createdAt); its child shard rows are
   * absorbed — opportunities merged into the parent, never listed
   * as separate runs.
   */
  const screenerResults = async (
    userLogin: string,
    limit: number,
  ): Promise<ScreenerRunResult[]> => {
    requireDb("screener latest/history");
    const rows = await reportHits(userLogin, REPORT_SCAN_LIMIT);
    const screenerRows = rows.filter(
      ({ hit, body }) => runSummaryFromReport({ ...hit, body }).kind === "screener",
    );
    const parsedById = new Map<string, ScreenerRunResult>();
    const childIds = new Set<string>();
    const childRunIds = new Set<string>();
    for (const { hit, body } of screenerRows) {
      const result = screenerRunResultFromReportBody(body, hit.createdAt);
      if (result) parsedById.set(hit.id, result as ScreenerRunResult);
      try {
        const parsed = JSON.parse(body) as {
          parentJobId?: unknown;
          childReportIds?: unknown;
          childRunIds?: unknown;
        };
        if (typeof parsed.parentJobId === "string" && parsed.parentJobId) {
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
      } catch {
        // Unparseable body: no linkage, no result (handled above).
      }
    }
    const results: ScreenerRunResult[] = [];
    for (const { hit, body } of screenerRows) {
      if (childIds.has(hit.id) || childRunIds.has(hit.runId)) continue;
      const result = parsedById.get(hit.id);
      if (!result) continue;
      try {
        const parsed = JSON.parse(body) as { parentJobId?: unknown; childReportIds?: unknown };
        if (typeof parsed.parentJobId === "string" && parsed.parentJobId && Array.isArray(parsed.childReportIds)) {
          const opportunities = parsed.childReportIds.flatMap((id) =>
            typeof id === "string"
              ? (parsedById.get(id)?.opportunities ?? [])
              : [],
          );
          if (opportunities.length > 0) {
            result.opportunities = opportunities;
            if (opportunities.length > result.matchedCount) {
              result.matchedCount = opportunities.length;
            }
          }
        }
      } catch {
        // Result already parsed; linkage is best-effort detail.
      }
      results.push(result);
      if (results.length >= limit) break;
    }
    return results;
  };

  /**
   * The newest artifact key of one kind/format from the D1 run
   * records: canonical summaries merged with the engine's job run
   * records (unscoped reads only — job records carry no owner, so
   * an owner-scoped read never borrows another run's pointer).
   */
  const latestArtifactKey = async (
    userLogin: string | undefined,
    kind: RunSummary["kind"],
    field: "pdfKey" | "xlsxKey" | "csvKey",
  ): Promise<string | null> => {
    requireDb("screener latest artifact");
    const rows = await reportHits(userLogin, REPORT_SCAN_LIMIT);
    const canonical = rows.map(({ hit, body }) =>
      runSummaryFromReport({ ...hit, body }),
    );
    let merged = canonical;
    if (!userLogin) {
      const jobRows = deps.listJobRunSummaries
        ? await deps.listJobRunSummaries(REPORT_SCAN_LIMIT)
        : AGENT_DB
          ? await listD1JobRunRecordSummaries(bindings, REPORT_SCAN_LIMIT)
          : [];
      merged = mergeRunSummaries([canonical, jobRows], REPORT_SCAN_LIMIT);
    }
    for (const row of merged) {
      if (row.kind !== kind && !(kind === "screener" && row.source === "job-pipeline")) {
        continue;
      }
      const key = row[field];
      if (key) return key;
    }
    return null;
  };

  /**
   * Latest artifact of a family: the D1 run record's pointer wins;
   * an unscoped read with no D1 pointer falls back to the family's
   * R2 latest-pointer object (pre-#5828 runs wrote it; no data
   * migration). An owner-scoped read never falls back — the
   * pointer object names no owner.
   */
  const latestArtifact = async (
    userLoginOverride: string | null | undefined,
    kind: RunSummary["kind"],
    field: "pdfKey" | "xlsxKey" | "csvKey",
    family: SupraDocArtifactFamily,
    latestKey: string,
  ): Promise<SupraDocArtifactBytes | null> => {
    const userLogin = resolveLogin(userLoginOverride) ?? undefined;
    const key = await latestArtifactKey(userLogin, kind, field);
    if (key) return fetchArtifact(family, key);
    if (userLogin) return null;
    return fetchArtifact(family, latestKey);
  };

  const reportRetry = () =>
    resolvePipelinePolicy(bindings as Record<string, unknown>).retry.report;

  /** Record a stored artifact's key canonically when identity is known. */
  const recordKey = async (
    meta: ScreenerArtifactRecordMeta | undefined,
    stored: { key: string; fileName: string; sha256: string },
    format: "pdf" | "xlsx" | "csv",
    contentType: string,
    title: string,
  ): Promise<void> => {
    if (!meta?.userLogin || !meta.generationId) return;
    await recordSupraDocArtifactKey(
      { env: bindings as never },
      {
        generationId: meta.generationId,
        userLogin: meta.userLogin,
        type: "options",
        format,
        title,
        summary: title,
        key: stored.key,
        fileName: stored.fileName,
        sha256: stored.sha256,
        contentType,
      },
    );
  };

  return {
    /** #7743: the one PlatformContext these doors resolved. */
    platformContext,

    async getLatest(
      userLogin?: string | null,
    ): Promise<ScreenerRunResult | null> {
      const login = requireLogin(userLogin, "screener latest");
      const [latest] = await screenerResults(login, 1);
      return latest ?? null;
    },

    async getHistory(
      userLoginOrLimit?: string | number | null,
      limitArg?: number,
    ): Promise<ScreenerRunResult[]> {
      const login = requireLogin(
        typeof userLoginOrLimit === "string" ? userLoginOrLimit : undefined,
        "screener history",
      );
      const limit =
        (typeof userLoginOrLimit === "number" ? userLoginOrLimit : limitArg) ??
        DEFAULT_HISTORY_LIMIT;
      return screenerResults(
        login,
        Math.max(1, Math.floor(limit) || DEFAULT_HISTORY_LIMIT),
      );
    },

    getLatestPdf: (userLogin?: string | null) =>
      latestArtifact(userLogin, "screener", "pdfKey", "screener-pdf", LATEST_KEYS.screenerPdf),
    getPdfByKey: (key: string) => fetchArtifact("screener-pdf", key),
    getLatestXlsx: (userLogin?: string | null) =>
      latestArtifact(userLogin, "screener", "xlsxKey", "screener-xlsx", LATEST_KEYS.screenerXlsx),
    getXlsxByKey: (key: string) => fetchArtifact("screener-xlsx", key),
    getCsvByKey: (key: string) => fetchArtifact("screener-csv", key),
    getLatestCsv: (userLogin?: string | null) =>
      latestArtifact(userLogin, "screener", "csvKey", "screener-csv", LATEST_KEYS.screenerCsv),
    getGoalScreenArtifactByKey: (key: string) => fetchArtifact("goal-screen", key),
    getLatestOptionsPdf: (userLogin?: string | null) =>
      latestArtifact(userLogin, "options_scanner", "pdfKey", "options-pdf", LATEST_KEYS.optionsPdf),
    getDiscoveryReportByKey: (key: string) => fetchArtifact("discovery", key),
    getOptionsPdfByKey: (key: string) => fetchArtifact("options-pdf", key),

    async generateAndStoreOptionsXlsx(
      result: OptionScreenResult,
      meta?: ScreenerArtifactRecordMeta,
    ): Promise<{ key: string; fileName: string }> {
      const key = `options:xlsx:${crypto.randomUUID().slice(0, 8)}`;
      const stored = await withRetry(
        async () =>
          putArtifact({
            key,
            fileName: optionsXlsxFileName(result),
            bytes: generateOptionsXlsx(result),
            contentType: XLSX_CONTENT_TYPE,
            latestKey: LATEST_KEYS.optionsXlsx,
          }),
        reportRetry(),
        { label: "options-xlsx" },
      );
      await recordKey(meta, stored, "xlsx", XLSX_CONTENT_TYPE, "Options screen report (XLSX)");
      return { key: stored.key, fileName: stored.fileName };
    },

    getOptionsXlsxByKey: (key: string) => fetchArtifact("options-xlsx", key),

    async generateAndStoreOptionsCsv(
      result: OptionScreenResult,
      meta?: ScreenerArtifactRecordMeta,
    ): Promise<{ key: string; fileName: string }> {
      const key = `options:csv:${crypto.randomUUID().slice(0, 8)}`;
      const stored = await withRetry(
        async () =>
          putArtifact({
            key,
            fileName: optionsCsvFileName(result),
            // generateOptionsCsv renders through the one tabular
            // renderer (csv-stringify + OWASP sanitization).
            bytes: new TextEncoder().encode(generateOptionsCsv(result)),
            contentType: "text/csv",
            latestKey: LATEST_KEYS.optionsCsv,
          }),
        reportRetry(),
        { label: "options-csv" },
      );
      await recordKey(meta, stored, "csv", "text/csv", "Options screen report (CSV)");
      return { key: stored.key, fileName: stored.fileName };
    },

    getOptionsCsvByKey: (key: string) => fetchArtifact("options-csv", key),
    getLatestOptionsCsv: (userLogin?: string | null) =>
      latestArtifact(userLogin, "options_scanner", "csvKey", "options-csv", LATEST_KEYS.optionsCsv),
    getLatestOptionsXlsx: (userLogin?: string | null) =>
      latestArtifact(userLogin, "options_scanner", "xlsxKey", "options-xlsx", LATEST_KEYS.optionsXlsx),

    async generateAndStoreStrategyReport(
      input: StrategyReportInput,
      meta?: ScreenerArtifactRecordMeta,
    ): Promise<StrategyReportArtifactOutcome> {
      const policy = reportRetry();
      const id = crypto.randomUUID().slice(0, 8);
      const outcome: StrategyReportArtifactOutcome = {
        pdfStatus: "failed",
        xlsxStatus: "failed",
        csvStatus: "failed",
      };
      const legs = [
        {
          format: "pdf" as const,
          key: `options:pdf:strategy:${id}`,
          contentType: "application/pdf",
          render: () => generateStrategyReportPdf(input),
          errorCode: null,
          set: (key: string) => {
            outcome.pdfKey = key;
            outcome.pdfStatus = "generated";
          },
          fail: (error: string) => {
            outcome.pdfError = error;
          },
        },
        {
          format: "xlsx" as const,
          key: `options:xlsx:strategy:${id}`,
          contentType: XLSX_CONTENT_TYPE,
          render: async () => generateStrategyReportXlsx(input),
          errorCode: "FAILURE_REPORT_XLSX_GENERATION",
          set: (key: string) => {
            outcome.xlsxKey = key;
            outcome.xlsxStatus = "generated";
          },
          fail: (error: string) => {
            outcome.xlsxError = error;
          },
        },
        {
          format: "csv" as const,
          key: `options:csv:strategy:${id}`,
          contentType: "text/csv",
          render: async () =>
            new TextEncoder().encode(generateStrategyReportCsv(input)),
          errorCode: "FAILURE_REPORT_CSV_GENERATION",
          set: (key: string) => {
            outcome.csvKey = key;
            outcome.csvStatus = "generated";
          },
          fail: (error: string) => {
            outcome.csvError = error;
          },
        },
      ];
      for (const leg of legs) {
        try {
          const bytes = await leg.render();
          const stored = await withRetry(
            () =>
              putArtifact({
                key: leg.key,
                fileName: strategyReportFileName(input, leg.format),
                bytes,
                contentType: leg.contentType,
              }),
            policy,
            { label: `strategy-${leg.format}` },
          );
          leg.set(stored.key);
          await recordKey(
            meta,
            stored,
            leg.format,
            leg.contentType,
            `Strategy report (${leg.format.toUpperCase()})`,
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          leg.fail(leg.errorCode ? codedMessage(leg.errorCode, message) : message);
        }
      }
      return outcome;
    },

    async regenerateLatestReport(userLoginOverride?: string | null): Promise<{
      pdfStatus: "generated" | "failed";
      pdfKey?: string;
      pdfError?: string;
      timestamp?: string;
    }> {
      const userLogin = requireLogin(userLoginOverride, "screener regenerate");
      const [latest] = await screenerResults(userLogin, 1);
      if (!latest) {
        return {
          pdfStatus: "failed",
          pdfError: codedMessage(
            "FAILURE_REPORT_ARTIFACT_MISSING",
            "no stored screener run to regenerate",
          ),
        };
      }
      const generated = await generateReport({
        type: "screener",
        formats: ["pdf"],
        analyzedArtifact: latest,
        result: latest,
        generationId: `screener:${latest.timestamp}`,
        userLogin,
        config: { finishedAtIso: latest.timestamp },
      });
      const pdf = generated.outcomes.find((o) => o.format === "pdf");
      if (!pdf || pdf.status !== "generated" || pdf.body === undefined) {
        return {
          pdfStatus: "failed",
          pdfError:
            pdf?.error ??
            codedMessage(
              "FAILURE_REPORT_ARTIFACT_MISSING",
              "the SupraDoc engine produced no PDF for the latest run",
            ),
          timestamp: latest.timestamp,
        };
      }
      const bytes =
        typeof pdf.body === "string"
          ? new TextEncoder().encode(pdf.body)
          : pdf.body;
      const key = `screener:pdf:${crypto.randomUUID().slice(0, 8)}`;
      try {
        await putArtifact({
          key,
          fileName: pdf.fileName ?? "screener-report.pdf",
          bytes,
          contentType: "application/pdf",
          latestKey: LATEST_KEYS.screenerPdf,
        });
      } catch (err) {
        return {
          pdfStatus: "failed",
          pdfError: err instanceof Error ? err.message : String(err),
          timestamp: latest.timestamp,
        };
      }
      // The canonical row's pdf fields refresh in place (update
      // only, owner re-checked); a missing row is not recreated.
      if (AGENT_DB) {
        await refreshCanonicalReportPdfFields(bindings as never, {
          generationId: `screener:${latest.timestamp}`,
          userLogin,
          pdfKey: key,
          pdfStatus: "generated",
        });
      }
      return { pdfStatus: "generated", pdfKey: key, timestamp: latest.timestamp };
    },

    async listScreenerTasks(
      userLoginOrLimit?: string | number | null,
      limitArg?: number,
    ): Promise<ScreenerTask[]> {
      requireDb("screener list tasks");
      const login = requireLogin(
        typeof userLoginOrLimit === "string" ? userLoginOrLimit : undefined,
        "screener list tasks",
      );
      const limit =
        (typeof userLoginOrLimit === "number" ? userLoginOrLimit : limitArg) ??
        DEFAULT_HISTORY_LIMIT;
      const capped = Math.max(1, Math.floor(limit) || DEFAULT_HISTORY_LIMIT);
      const scanLimit = Math.max(capped, REPORT_SCAN_LIMIT);
      const tasks = deps.listTasks
        ? await deps.listTasks(scanLimit)
        : await taskLedger().list(scanLimit);
      return tasks
        .filter((task) => task.userLogin === login)
        .slice(0, capped);
    },

    /** Get one screener task by id, owner-checked (#5828 audit). */
    async getScreenerTask(userLogin: string, id: string): Promise<ScreenerTask | null> {
      const login = requireLogin(userLogin, "screener get task");
      const task = await taskLedger().get(id);
      return task && task.userLogin === login ? task : null;
    },

    /** Cancel one screener task, owner-checked (#5828 audit). */
    async cancelScreenerTask(userLogin: string, id: string, note?: string): Promise<ScreenerTask | null> {
      const login = requireLogin(userLogin, "screener cancel task");
      const task = await taskLedger().get(id);
      if (!task || task.userLogin !== login) return null;
      return taskLedger().cancel(id, note);
    },

    /** Find stale screener tasks without sweeping (#5828 audit). */
    async findStaleScreenerTasks(
      staleAfterMs: number = DEFAULT_STALE_AFTER_MS,
    ): Promise<ScreenerTask[]> {
      return taskLedger().findStale(staleAfterMs);
    },

    /** Recover interrupted tasks: terminally mark + escalate (#5828 audit; old onStart recovery). */
    async recoverInterruptedScreenerTasks(reason: string): Promise<ScreenerTask[]> {
      return taskLedger().recoverInterrupted(reason);
    },

    /** Sweep stale screener tasks in the D1 ledger; returns the swept tasks. */
    async sweepStaleScreenerTasks(
      staleAfterMs: number = DEFAULT_STALE_AFTER_MS,
    ): Promise<unknown[]> {
      if (deps.sweepTasks) return deps.sweepTasks();
      return taskLedger().sweepStale(staleAfterMs);
    },

    /** Prune expired screener tasks from the D1 ledger; returns the pruned ids. */
    async pruneExpiredScreenerTasks(): Promise<unknown[]> {
      if (deps.pruneTasks) return deps.pruneTasks();
      return taskLedger().pruneExpired();
    },

    /**
     * Charge one screen against the request quota (SupraPay,
     * deterministic in D1) — the old chargeScreenQuota gate,
     * minus the agent: D1 quota port + stored-settings policy.
     * A refusal throws; an unbound AGENT_DB fails closed by name.
     */
    async chargeScreenQuota(input: {
      userLogin?: string | null;
      tenantId?: string;
      runId: string;
    }): Promise<void> {
      const login = requireLogin(input.userLogin, "screener charge quota");
      const tenantId = input.tenantId ?? ((deps.tenantId || deps.platformContext) ? platformContext.identity.tenantId : login);
      if (deps.chargeQuota) {
        return deps.chargeQuota({ userLogin: login, tenantId, runId: input.runId });
      }
      if (!AGENT_DB) throw notConfigured("AGENT_DB", "screener charge quota");
      const policy = resolveUserRequestQuota(
        bindings as never,
        await readUserRequestQuotaSettingsFromStore(
          createD1McpStore(AGENT_DB as never),
          login,
        ),
      );
      await checkAndChargeUserRequestQuotaAsync({
        port: createD1QuotaPort(AGENT_DB as never),
        policy,
        tenantId,
        userLogin: login,
        kind: "screen",
        runId: input.runId,
      });
    },
  };
}

/** The screener doors surface, as built by createScreenerDoors. */
export type ScreenerDoors = ReturnType<typeof createScreenerDoors>;

