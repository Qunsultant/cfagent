/**
 * Privacy & compliance branches for the Worker entry (src/server.ts).
 *
 * Slice 4 of Qunsultant/cfagent#2902 — moves only. Each handler below is a
 * verbatim block moved out of handleFetch, in its original position in the
 * dispatch chain; it returns null when no branch matches so handleFetch
 * falls through to the next delegation exactly as the inline chain did.
 * Branch lines keep their original indentation on purpose: re-indenting
 * would shift lines inside template literals and change response bytes.
 *
 * Handler signatures take the handleFetch locals the branches used
 * (request, env, url, path); shared auth comes from ../auth.
 */

import type { Env } from "../../types";
import { BusinessError } from "../../outcomes/outcomeAspects";
import { clearSessionCookie } from "@supra/sec";
import { wiredMembershipStore } from "@supra/sec";
import { createD1FamilyKvForEnv } from "@supra/sec/adapters/d1GenesisMarkerKv";
import type { KvLike } from "@supra/sec/ports/kvResilience";
import { requiresStepUpForAction } from "@supra/sec/authz/iaaaGates";
import { handlePrivacyErasureRoute, handlePrivacyExportRoute, handlePrivacyPreferencesRoute, handlePrivacyStatusRoute } from "../../supra/suprapri/adapters/privacyRoutes";
import { buildExportPayload, type ErasureLeg, type PrivacyPreferences } from "../../supra/suprapri/core/privacyDsar";
import { isWiringEnabled } from "@supra/sec/identity/providers";
import { requireAuth, authenticateRequest } from "@supra/sec/doors/auth";
import { SHARED_ORCHESTRATOR_INSTANCE } from "@supra/sec/identity/serviceIdentity";
import { createWiredAuditStore } from "@supra/sec/audit/iaaaAuditStore";
import { buildAdminOverview } from "@supra/sec/doors/iaaaAdminOverview";
import { recordAuditEvent } from "@supra/sec/audit/iaaaAudit";
import {
  handleChainStatusRoute,
  handleReconcileChainsRoute,
  readChainStatus,
} from "@supra/tik";
import {
  listD1SynthesizedSourceRecords,
  reconcileChainSchedulesFromSource,
  reconcileUsageEventsFromD1Source,
} from "../../services/privacyReconcileService";
import { handleJobHistoryRoute, handleReconcileJobsRoute } from "../../data/shardJobRoute";
import { createTraceReader, handleMeshTraceRoute } from "../../data/meshTraceRoute";
import { createShardJobAdapter, readJobHistory } from "../../data/createShardJobPorts";
import { handleMeshRegistryRoute } from "./handlers/meshRegistryRoute";
import { handleProductCatalogRoute } from "./handlers/productCatalogRoute";
import { createPriceCatalogueAdapter } from "../../data/createPriceCataloguePorts";
import { createSubscriptionAdapter } from "../../data/createSubscriptionPorts";
import { createProductAdapter } from "../../data/createProductPorts";
import { handleRetentionPurgeRoute } from "../../data/retentionRoute";
import { buildPurgeAuditEventInput } from "../../data/retention1766";
import { countUsageEvents, eraseUsageEvents, runShardJobReconcile } from "@supra/lin";
import { createRunLedgerAdapter, ensureRunLedgerTables } from "../../data/createRunLedgerPorts";
import { createRetentionPurgeStore, runRetentionPurgeForTenant } from "../../data/createRetentionPorts";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { handleAuditHistoryRoute, handleReportsRoute, handleReconcileUsageEventsRoute, handleSeedReportsRoute } from "../../data/auditReportRoute";
import { createAuditReportAdapter, readAuditHistory, readReports } from "../../data/createAuditReportPorts";
import { createUsageEventMirrorAdapter } from "../../data/createUsageEventMirrorPorts";
import { isLoginShaped } from "@supra/sec/identity/serviceIdentity";

import { createStructuredLogger } from "../../supra/supraobs/core/structuredLogger";
import { createObservabilitySink } from "../../supra/supraobs/ports/createObservabilityPorts";

/**
 * Slice 4 of Qunsultant/cfagent#2902 (Privacy & compliance) — moves only.
 * The privacy family of handleFetch, verbatim and in original order:
 * /api/privacy/status, /api/privacy/preferences, /api/privacy/export,
 * /api/privacy/erasure (one combined block, sub-branches by path).
 * Returns null when no branch matches, so handleFetch falls through to the
 * next delegation exactly as the inline chain did.
 */
export async function handlePrivacyRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // Issue #1765 (parent #1717, F-41 / PRV-001–PRV-004): privacy
    // routes — status (ADMT notice + GPC), preferences (ADMT
    // opt-out), export, erasure cascade. Session-gated: the
    // handlers 401/403, and every route serves ONLY the
    // caller's own subject (derived from the session's
    // internalUserId, never from request input).
    // Production wiring, stated honestly: preferences live in
    // D1 (`iaaa_privacy_preferences`, #7381) under
    // privacy:prefs:<subject>; the erasure session leg deletes
    // that record and the response clears the caller's session
    // cookie. The Orchestrator/Research/Screener DO legs and
    // Vectorize are registered as DEFERRED — no per-subject
    // delete RPC exists on those stores on current main
    // (verified by grep: zero deleteUser/erase/purgeUser hits
    // in src/agents), so the cascade reports them instead of
    // claiming erasure it cannot perform. Adding one
    // eraseSubjectData callable per DO is the named
    // follow-up; until then the erasure report's
    // complete=false is the honest production answer.
    // Export coverage is likewise per-source: mas_messages /
    // research_runs / screener_runs rows live in DO SQLite
    // with no per-subject server read path, so they are
    // listed as not_wired, never implied included.
    if (
      path === "/api/privacy/status" ||
      path === "/api/privacy/preferences" ||
      path === "/api/privacy/export" ||
      path === "/api/privacy/erasure"
    ) {
      const session = await requireAuth(request, env).catch(() => null);
      const subject = typeof session?.internalUserId === "string" ? session.internalUserId : "";
      // Issue #7381 (#7379, #6803): prefs read D1 through the
      // family kv, never the SessionQuota. The kv is built
      // lazily — on first prefs use, never eagerly — so an
      // unauthenticated caller still gets the handlers' 401
      // when AGENT_DB is unbound (auth-first, #7388); an
      // authenticated caller fails closed (throw) instead.
      let kv: KvLike | null = null;
      const getKv = (): KvLike => (kv ??= createD1FamilyKvForEnv(env));
      const prefsKey = `privacy:prefs:${subject}`;
      const loadPrefs = async (): Promise<PrivacyPreferences> => {
        const raw = subject ? await getKv().get(prefsKey).catch(() => null) : null;
        if (!raw) return { saleSharingOptOut: false, admtOptOut: false };
        try {
          const parsed = JSON.parse(raw) as Partial<PrivacyPreferences>;
          return {
            saleSharingOptOut: parsed.saleSharingOptOut === true,
            admtOptOut: parsed.admtOptOut === true,
          };
        } catch {
          return { saleSharingOptOut: false, admtOptOut: false };
        }
      };
      const savePrefs = async (prefs: PrivacyPreferences): Promise<void> => {
        await getKv().put(prefsKey, JSON.stringify(prefs));
      };
      const secGpcHeader = request.headers.get("Sec-GPC");
      if (path === "/api/privacy/status") {
        return handlePrivacyStatusRoute({
          session,
          method: request.method,
          secGpcHeader,
          preferences: await loadPrefs(),
        });
      }
      if (path === "/api/privacy/preferences") {
        let body: unknown = null;
        if (request.method === "POST") {
          try {
            body = await request.json();
          } catch {
            body = null;
          }
        }
        return handlePrivacyPreferencesRoute({
          session,
          method: request.method,
          subject,
          secGpcHeader,
          body,
          load: loadPrefs,
          save: async (_s, prefs) => savePrefs(prefs),
        });
      }
      if (path === "/api/privacy/export") {
        // #3102 (#945 Q4): sensitive export requires fresh
        // authentication inside the 10-minute window. Wiring OFF
        // keeps legacy behavior; a null session is left to the
        // export handler's own gate (401).
        if (session && requiresStepUpForAction(session, "sensitive-export", isWiringEnabled(env), Date.now())) {
          return Response.json({ error: "Step-up authentication required: please sign in again and retry." }, { status: 403 });
        }
        return handlePrivacyExportRoute({
          session,
          method: request.method,
          subject,
          loadExport: async (s) =>
            buildExportPayload({
              subject: s,
              session: { login: session?.githubLogin ?? null, hasInternalUserId: true },
              messages: [],
              researchRuns: [],
              screenerRuns: [],
              preferences: await loadPrefs(),
              generatedAt: Date.now(),
              coverage: [
                { source: "session", status: "included", note: "caller session summary + stored preferences" },
                {
                  source: "mas_messages",
                  status: "not_wired",
                  note: "rows live in OrchestratorAgent DO SQLite; no per-subject server read path on current main (#1765 follow-up)",
                },
                {
                  source: "research_runs",
                  status: "not_wired",
                  note: "rows live in ResearchExecutor DO SQLite; no per-subject server read path on current main (#1765 follow-up)",
                },
                {
                  source: "screener_runs",
                  status: "not_wired",
                  note: "rows live in ScreenerAgent DO SQLite; no per-subject server read path on current main (#1765 follow-up)",
                },
                {
                  source: "vectorize",
                  status: "not_wired",
                  note: "vectors keyed by report/plan/outcome id, never by subject; no per-subject read path on current main",
                },
              ],
            }),
        });
      }
      // /api/privacy/erasure
      // Issue #8559: usage_events erase/count run direct in the
      // Worker over the one D1 store (SupraLin usageEventsDoors,
      // #7530) — no stub hop. The other legs stay deferred
      // — no per-subject delete RPC exists for those stores on
      // current main (#1765 follow-up) — and the report stays
      // honestly incomplete until that follow-up wires them.
      const usageEventsDeps = (login: string) => ({
        env,
        sessionKey: () => login,
      });
      const legs: ErasureLeg[] = [
        {
          name: "session",
          erase: async (s) => {
            const before = await getKv().get(`privacy:prefs:${s}`).catch(() => null);
            await getKv().delete(`privacy:prefs:${s}`);
            const after = await getKv().get(`privacy:prefs:${s}`).catch(() => null);
            return { deleted: before ? 1 : 0, residual: after ? 1 : 0 };
          },
          count: async (s) => ((await getKv().get(`privacy:prefs:${s}`).catch(() => null)) ? 1 : 0),
        },
        {
          name: "usage_events",
          erase: async () => {
            const login = session?.githubLogin ?? "";
            if (!login) throw new Error("usage-events erasure requires a wired session login.");
            return eraseUsageEvents(undefined, undefined, usageEventsDeps(login), login);
          },
          count: async () => {
            const login = session?.githubLogin ?? "";
            if (!login) return 0;
            return countUsageEvents(undefined, undefined, usageEventsDeps(login), login);
          },
        },
        {
          name: "orchestrator",
          deferred: "no per-subject delete RPC on OrchestratorAgent on current main (#1765 follow-up)",
        },
        {
          name: "research",
          deferred: "no per-subject delete RPC on ResearchExecutor on current main (#1765 follow-up)",
        },
        {
          name: "screener",
          deferred: "no per-subject delete RPC on ScreenerAgent on current main (#1765 follow-up)",
        },
        {
          name: "vectorize",
          deferred: "no per-subject vector key on current main; vectors keyed by report/plan/outcome id",
        },
      ];
      const erasureResponse = await handlePrivacyErasureRoute({
        session,
        method: request.method,
        subject,
        legs,
      });
      // Erasure terminates the caller's own session: clear its
      // cookie on any handled (200) erasure response. Other
      // sessions of the same subject cannot be enumerated
      // (KvLike has no list) — recorded in the §15 report.
      if (erasureResponse.status === 200) {
        const headers = new Headers(erasureResponse.headers);
        headers.set("Set-Cookie", clearSessionCookie());
        return new Response(erasureResponse.body, {
          status: erasureResponse.status,
          headers,
        });
      }
      return erasureResponse;
    }
  return null;
}

/**
 * Slice 4 of Qunsultant/cfagent#2902 (Privacy & compliance) — moves only.
 * The chains / jobs / traces / registry / catalog / reconcile family of
 * handleFetch, verbatim and in original order: /api/chains/status,
 * /api/chains/reconcile, /api/jobs/history, /api/traces,
 * /api/agents/registry, /api/products/catalog, /api/jobs/reconcile,
 * /api/retention/purge. Returns null when no branch matches, so
 * handleFetch falls through to the next delegation exactly as the inline
 * chain did.
 */
export async function handlePrivacyChainsRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // Issue #3515 S3 batch 6, #5587 — env-wired logger: the sink is built
    // from the request's env so events reach the Analytics Engine
    // `observability` dataset; a module-level logger built with an empty
    // env is console-only (the binding is construction-time).
    const structuredLog = createStructuredLogger(createObservabilitySink(env), {
      component: "server/routes/privacy",
    });
    // --- Chain/schedule projection status (issue #1651, slice 1) ---
    // GET /api/chains/status?chainId=: tenant-scoped read of the
    // AgentDB projection ONLY — never the durable object. Gated
    // by requireAuth (any signed-in user); the tenant comes from
    // the IAAA tenant resolution, so a caller can only ever see
    // their own tenant's rows. Unbound AgentDB → 503.
    if (path === "/api/chains/status") {
      const session = await requireAuth(request, env);
      const tenantId = resolveIaaaTenant(env);
      const chainId = url.searchParams.get("chainId") ?? "";
      const status = session
        ? await readChainStatus(env, tenantId, chainId)
        : null;
      if (!session) {
        return handleChainStatusRoute({
          session: null,
          method: request.method,
          tenantId,
          chainId,
          readStatus: async () => ({ chain: null, schedule: null }),
        });
      }
      if (status === null) {
        return Response.json(
          { error: "Chain status unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      return handleChainStatusRoute({
        session,
        method: request.method,
        tenantId,
        chainId,
        readStatus: async () => status,
      });
    }

    // --- Chain/schedule reconciliation (issue #1651, slice 1) ---
    // POST /api/chains/reconcile: the deliberate operator
    // invocation point for projection reconciliation. Gating
    // reuses the IAAA admin pattern exactly (requireAuth → wired
    // session → live platform-admin membership, fail-closed, no
    // data on 403). Never auto-run: no boot, deploy, or tick
    // path calls it. Reads the D1 synthesized-source home
    // (agent_synthesized_source, issue #6935 slice 6 D7) and
    // reconciles the projection from it — no agent call.
    if (path === "/api/chains/reconcile") {
      const session = await requireAuth(request, env);
      let isPlatformAdmin = false;
      if (session?.internalUserId) {
        try {
          const overview = await buildAdminOverview(
            {
              membershipStore: wiredMembershipStore(env),
              auditStore: createWiredAuditStore(env),
              kv: createD1FamilyKvForEnv(env),
              tenantId: resolveIaaaTenant(env),
              nowMs: Date.now(),
            },
            { callerInternalUserId: session.internalUserId },
          );
          isPlatformAdmin = overview.allowed;
        } catch {
          return Response.json({ error: "Chain reconciliation unavailable." }, { status: 500 });
        }
      }
      return handleReconcileChainsRoute({
        session,
        method: request.method,
        isPlatformAdmin,
        tenantId: resolveIaaaTenant(env),
        // Issue #2426: the operator's login rides to the service so
        // the reconcile audit row names its real actor.
        // Issue #6935 (slice 6, D7): the reconcile runs Worker-side
        // over the D1 synthesized-source home — no agent stub.
        runReconcile: async ({ tenantId, actor }) => {
          const source = await listD1SynthesizedSourceRecords(env, tenantId);
          if (!source) {
            return { checked: 0, reconciled: 0, alreadyCurrent: 0, errors: [] };
          }
          return reconcileChainSchedulesFromSource(env, {
            tenantId,
            actor,
            records: source.records,
            provenanceSourceDo: "D1:agent_synthesized_source",
            sourceErrors: source.errors,
          });
        },
      });
    }

    // --- Shard job projection history (issue #1676, slice 2) ---
    // GET /api/jobs/history?chainId=: tenant-scoped read of the
    // AgentDB projection ONLY — never the durable object. Gated
    // by requireAuth (any signed-in user); the tenant comes from
    // the IAAA tenant resolution, so a caller can only ever see
    // their own tenant's rows. Unbound AgentDB → 503.
    if (path === "/api/jobs/history") {
      const session = await requireAuth(request, env);
      const tenantId = resolveIaaaTenant(env);
      const chainId = url.searchParams.get("chainId") ?? "";
      const history = session
        ? await readJobHistory(env, tenantId, chainId)
        : null;
      if (!session) {
        return handleJobHistoryRoute({
          session: null,
          method: request.method,
          tenantId,
          chainId,
          readHistory: async () => [],
        });
      }
      if (history === null) {
        return Response.json(
          { error: "Job history unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      return handleJobHistoryRoute({
        session,
        method: request.method,
        tenantId,
        chainId,
        readHistory: async () => history,
      });
    }

    // --- Async-job status (issue #7146, Gap 2) ---
    // GET /api/jobs?limit=: the tenant's async jobs, newest first,
    // from the D1 run ledger ONLY — never the durable object. Gated
    // by requireAuth (any signed-in user); session-scoped exactly
    // like the DO read this replaces. Unbound AgentDB → 503.
    // GET /api/jobs/{jobId}: one async job by id (the status URL
    // the MCP door returns), tenant-scoped. The id is tried as
    // given, then with the "job:" prefix stripped, then added —
    // the stored id carries the prefix the door minted, but a
    // caller may quote it either way. A workflow job id falls
    // through to the D1 job run records (matched on asyncJobId,
    // then on jobId). Unknown in both → 404 FAILURE_NOT_FOUND.
    // Both answer GET only and write nothing.
    if (path === "/api/jobs" && request.method === "GET") {
      const auth = await authenticateRequest(request, env);
      if (!auth) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }
      const tenantId = resolveIaaaTenant(env);
      const limitRaw = Number(url.searchParams.get("limit") ?? "30");
      const limit = Number.isFinite(limitRaw)
        ? Math.min(100, Math.max(1, Math.floor(limitRaw)))
        : 30;
      try {
        const { listProjectedWorkflowRunJobs } = await import(
          "../../services/runLedgerReads"
        );
        const jobs = await listProjectedWorkflowRunJobs(env, {
          tenantId,
          sessionId: auth.sessionId,
          limit,
        });
        return Response.json({ jobs, status: "ok" });
      } catch (err) {
        return Response.json(
          {
            error: `Job list unavailable: ${err instanceof Error ? err.message : String(err)}`,
          },
          { status: 503 },
        );
      }
    }
    // The {jobId} shape must not swallow the reserved sub-routes:
    // /api/jobs/reconcile (and /api/jobs/history) are real routes
    // handled by their own conditions below/above — matching them
    // here would 401 at the auth gate instead of reaching the
    // reconcile handler's unbound-AgentDB 503.
    const jobIdMatch = /^\/api\/jobs\/(?!reconcile$|history$)([^/]+)$/.exec(path);
    if (jobIdMatch && request.method === "GET") {
      const auth = await authenticateRequest(request, env);
      if (!auth) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }
      const tenantId = resolveIaaaTenant(env);
      const rawId = decodeURIComponent(jobIdMatch[1]);
      const candidates = [rawId];
      if (rawId.startsWith("job:")) candidates.push(rawId.slice("job:".length));
      else candidates.push(`job:${rawId}`);
      try {
        const { createRunLedgerAdapter, ensureRunLedgerTables } = await import(
          "../../data/createRunLedgerPorts"
        );
        const adapter = createRunLedgerAdapter(env);
        if (!adapter) {
          return Response.json(
            { error: "Job status unavailable: AgentDB is not bound." },
            { status: 503 },
          );
        }
        await ensureRunLedgerTables(adapter);
        for (const candidate of candidates) {
          const job = await adapter.getAsyncJob(tenantId, candidate);
          if (!job) continue;
          return Response.json({
            jobId: job.jobId,
            status: job.status,
            displayName: job.displayName,
            capability: job.capability,
            stage: job.stage,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt,
            startedAt: job.startedAt,
            completedAt: job.completedAt,
            error: job.error,
            errorCode: job.errorCode,
            result: job.resultJson ? JSON.parse(job.resultJson) : null,
            statusUrl: `/api/jobs/${encodeURIComponent(job.jobId)}`,
            historyUrl: job.chainId
              ? `/api/jobs/history?chainId=${encodeURIComponent(job.chainId)}`
              : null,
          });
        }
        // Fallback: a workflow job id — the D1 job run records,
        // matched on the async-job link first, then on the job id.
        const { listD1JobRunRecords } = await import(
          "../../supra/supraflo/core/jobRunRecordReads"
        );
        const records = await listD1JobRunRecords(env, 100);
        const record =
          records.find((r) => r.asyncJobId === rawId) ??
          records.find((r) => r.jobId === rawId) ??
          records.find((r) => r.asyncJobId && candidates.includes(r.asyncJobId)) ??
          null;
        if (record) {
          return Response.json({
            jobId: record.jobId,
            status: record.outcome,
            startedAt: record.started,
            completedAt: record.finished,
            workflowId: record.workflowId,
            asyncJobId: record.asyncJobId,
            error: record.error ?? null,
            descriptor: record.descriptor ?? null,
            statusUrl: `/api/jobs/${encodeURIComponent(rawId)}`,
            historyUrl: `/api/jobs/history?chainId=${encodeURIComponent(record.jobId)}`,
          });
        }
        return Response.json(
          { error: "Not found", code: "FAILURE_NOT_FOUND", path },
          { status: 404 },
        );
      } catch (err) {
        return Response.json(
          {
            error: `Job status unavailable: ${err instanceof Error ? err.message : String(err)}`,
          },
          { status: 503 },
        );
      }
    }

    // --- Mesh trace read (issue #2000, Phase 5 slice 3) ---
    // GET /api/traces?traceId=: tenant-scoped read of one
    // trace's assembled hops — the surfacing route for the
    // mesh trace spine (before this slice no route exposed
    // hopsFor; the assembly lived only behind the MCP read
    // command). Gated by requireAuth (any signed-in user);
    // the tenant comes from the IAAA tenant resolution, like
    // the job-history read above. Unbound AgentDB → 503 (the
    // durable hop record requires AGENT_DB; isolate-local
    // in-memory hops are never served as a trace). Unknown
    // trace, or another tenant's trace → 404. The handler
    // answers GET only and writes nothing.
    if (path === "/api/traces") {
      const session = await requireAuth(request, env);
      const tenantId = resolveIaaaTenant(env);
      const traceId = url.searchParams.get("traceId") ?? "";
      return handleMeshTraceRoute({
        session,
        method: request.method,
        traceId,
        readTrace: createTraceReader(env, tenantId),
      });
    }

    // --- Agent Mesh registry view (issue #2469, S20/G9) ---
    // GET /api/agents/registry: the Agents view's data route — a
    // read-only rendering of the G0 registry (src/agents/
    // registry.ts), derived at request time. Gated by requireAuth
    // (any signed-in user), like the job-history read; the payload
    // is fleet facts recorded in code (credential posture as env
    // names only — never secret values), so no tenant scoping
    // applies. The handler answers GET only.
    if (path === "/api/agents/registry") {
      const session = await requireAuth(request, env);
      return handleMeshRegistryRoute({ session, method: request.method });
    }

    // --- Product catalog view (issue #2695, Platform Phase 4) ---
    // GET /api/products/catalog: the Products view's data route —
    // a read-only rendering of the Phase 2 product catalog with
    // Phase 3 access parity, derived at request time. Gated by
    // requireAuth (any signed-in user), like the registry read.
    // The price list comes from the price-catalogue adapter bound
    // to AGENT_DB; unbound → the handler answers 503 (a read route
    // never auto-migrates a schema). Issue #4696: the catalog also
    // lists operator-created subscription products — the plan list
    // (all rows, so the builder can tell "no versions" from "none
    // effective") from the subscription adapter and the product
    // list from the product adapter, same binding, same fail-closed
    // direction. Exactly one bounded query per store per request
    // (price catalogue, plans, products); no SessionQuota reads
    // beyond requireAuth's own session check. The handler answers
    // GET only and writes nothing.
    if (path === "/api/products/catalog") {
      const session = await requireAuth(request, env);
      const adapter = createPriceCatalogueAdapter(
        env as { AGENT_DB?: unknown },
      );
      const subsAdapter = createSubscriptionAdapter(
        env as { AGENT_DB?: unknown },
      );
      const productsAdapter = createProductAdapter(
        env as { AGENT_DB?: unknown },
      );
      return handleProductCatalogRoute({
        session,
        method: request.method,
        listPrices: adapter ? () => adapter.getAllPrices() : null,
        listPlans: subsAdapter ? () => subsAdapter.listPlans(false) : null,
        listProducts: productsAdapter ? () => productsAdapter.listProducts() : null,
      });
    }

    // --- Shard job reconciliation (issue #1676, slice 2) ---
    // POST /api/jobs/reconcile: the deliberate operator
    // invocation point for shard job reconciliation. Gating
    // reuses the IAAA admin pattern exactly (requireAuth → wired
    // session → live platform-admin membership, fail-closed, no
    // data on 403). Never auto-run: no boot, deploy, or tick
    // path calls it. Issue #8559: runs in the Worker — the rails
    // source is the tenant-scoped D1 async-jobs projection
    // (agent_async_jobs, the same rows /api/jobs reads), bounded
    // to the most recent 100 like the stub path it replaces.
    // Scope note: the stub read only the shared instance's
    // session rows; the D1 read is tenant-scoped (the reconcile
    // target is the tenant projection, and the route is
    // platform-admin gated), so terminal chain rows from any
    // session in the tenant now converge. Unbound AgentDB → 503
    // (checked before the handler runs).
    if (path === "/api/jobs/reconcile") {
      const session = await requireAuth(request, env);
      let isPlatformAdmin = false;
      if (session?.internalUserId) {
        try {
          const overview = await buildAdminOverview(
            {
              membershipStore: wiredMembershipStore(env),
              auditStore: createWiredAuditStore(env),
              kv: createD1FamilyKvForEnv(env),
              tenantId: resolveIaaaTenant(env),
              nowMs: Date.now(),
            },
            { callerInternalUserId: session.internalUserId },
          );
          isPlatformAdmin = overview.allowed;
        } catch {
          return Response.json({ error: "Job reconciliation unavailable." }, { status: 500 });
        }
      }
      if (!createShardJobAdapter(env)) {
        return Response.json(
          { error: "Job reconciliation unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      return handleReconcileJobsRoute({
        session,
        method: request.method,
        isPlatformAdmin,
        tenantId: resolveIaaaTenant(env),
        runReconcile: async ({ tenantId }) => {
          const ledger = createRunLedgerAdapter(env);
          if (!ledger) {
            throw new BusinessError("FAILURE_LEDGER_STORE_UNAVAILABLE", { entry: "privacy-reconcile" });
          }
          await ensureRunLedgerTables(ledger);
          return runShardJobReconcile(
            undefined,
            undefined,
            {
              env,
              listRailsJobs: async () => {
                const rows = await ledger.listAsyncJobs(tenantId, 100);
                return rows.map((row) => ({
                  jobId: row.jobId,
                  chainId: row.chainId ?? undefined,
                  status: row.status,
                  stage: row.stage ?? undefined,
                  capability: row.capability,
                  error: row.error ?? undefined,
                  createdAt: row.createdAt,
                  updatedAt: row.updatedAt ?? row.createdAt,
                }));
              },
            },
            tenantId,
            Date.now(),
          );
        },
      });
    }

    // --- AgentDB retention purge (issue #1701, slice 6) ---
    // POST /api/retention/purge: the deliberate operator
    // invocation point for retention enforcement. Gating
    // reuses the IAAA admin pattern exactly (requireAuth →
    // wired session → live platform-admin membership,
    // fail-closed, no data on 403). Never auto-run: no boot,
    // deploy, or tick path calls it. Unlike reconciliation,
    // the purge needs no durable-object hop — it touches
    // only the AgentDB projection, so the server calls it
    // directly. Unbound AgentDB → 503 (checked before the
    // handler runs). The governed job definition
    // (RETENTION_PURGE_JOB) is activated by an operator as
    // a separate step; nothing here schedules it.
    // Issue #1766 (F-58): every purge run appends a
    // retention.purge IAAA audit event after the purge
    // succeeds; auditOk:false on the report means the
    // append failed and the run must not be reported as
    // audited.
    if (path === "/api/retention/purge") {
      const session = await requireAuth(request, env);
      let isPlatformAdmin = false;
      if (session?.internalUserId) {
        try {
          const overview = await buildAdminOverview(
            {
              membershipStore: wiredMembershipStore(env),
              auditStore: createWiredAuditStore(env),
              kv: createD1FamilyKvForEnv(env),
              tenantId: resolveIaaaTenant(env),
              nowMs: Date.now(),
            },
            { callerInternalUserId: session.internalUserId },
          );
          isPlatformAdmin = overview.allowed;
        } catch {
          return Response.json({ error: "Retention purge unavailable." }, { status: 500 });
        }
      }
      if (!createRetentionPurgeStore(env)) {
        return Response.json(
          { error: "Retention purge unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      return handleRetentionPurgeRoute({
        session,
        method: request.method,
        isPlatformAdmin,
        tenantId: resolveIaaaTenant(env),
        runPurge: async ({ tenantId }) => {
          // Null is unreachable here (unbound store returned 503
          // above); the throw keeps the handler's contract total
          // and maps to 500 rather than a silent null.
          const report = await runRetentionPurgeForTenant(env, tenantId, {
            nowMs: Date.now(),
          });
          if (!report) {
            throw new Error(
              "Retention purge unavailable: AgentDB is not bound.",
            );
          }
          // Issue #1766 (F-58): the purge run IS an audit event.
          // The append is best-effort in one direction only: an
          // audit failure is surfaced as auditOk:false on the
          // report (never reported as audited when it was not)
          // and never hides the purge result itself.
          try {
            const audit = await recordAuditEvent(createWiredAuditStore(env), buildPurgeAuditEventInput(
              report,
              {
                actorPrincipalId:
                  typeof session?.internalUserId === "string"
                    ? session.internalUserId
                    : "system",
                tenantId,
                nowMs: Date.now(),
              },
            ));
            report.auditOk = audit.ok;
            if (!audit.ok) {
              structuredLog.error("privacy.retention_purge_audit_append_failed", { message: "[retention] purge audit append failed:", error: audit.error });
            }
          } catch (err) {
            report.auditOk = false;
            structuredLog.error("privacy.retention_purge_audit_append_threw", {
              message: "[retention] purge audit append threw:",
              error: err instanceof Error ? err.message : String(err),
            });
          }
          return report;
        },
      });
    }
  return null;
}

/**
 * Slice 4 of Qunsultant/cfagent#2902 (Privacy & compliance) — moves only.
 * The audit / reports family of handleFetch, verbatim and in original
 * order: /api/audit/history, /api/reports/list,
 * /api/reports/seed-canonical. Returns null when no branch matches, so
 * handleFetch falls through to the next delegation exactly as the inline
 * chain did.
 */
export async function handlePrivacyReportsRoutes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
    // --- Audit history (issue #1688, slice 3) ---
    // GET /api/audit/history?chainId=: tenant-scoped read of the
    // AgentDB audit projection ONLY — never the durable object.
    // Gated by requireAuth (any signed-in user); the tenant comes
    // from the IAAA tenant resolution, so a caller can only ever
    // see their own tenant's rows. Unbound AgentDB → 503.
    if (path === "/api/audit/history") {
      const session = await requireAuth(request, env);
      const tenantId = resolveIaaaTenant(env);
      const chainId = url.searchParams.get("chainId") ?? "";
      const history = session
        ? await readAuditHistory(env, tenantId, chainId)
        : null;
      if (!session) {
        return handleAuditHistoryRoute({
          session: null,
          method: request.method,
          tenantId,
          chainId,
          readHistory: async () => [],
        });
      }
      if (history === null) {
        return Response.json(
          { error: "Audit history unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      return handleAuditHistoryRoute({
        session,
        method: request.method,
        tenantId,
        chainId,
        readHistory: async () => history,
      });
    }

    // --- Canonical reports list (issue #1688, slice 3) ---
    // GET /api/reports/list[?reportId=]: tenant-scoped read of
    // the AgentDB report projection ONLY — never the durable
    // object. Without reportId, latest row per report, newest
    // first; with reportId, that one report. Gated by
    // requireAuth (any signed-in user); tenant from IAAA
    // resolution. Unbound AgentDB → 503. Bodies stay out of
    // the list shape — the durable object holds the full copy.
    if (path === "/api/reports/list") {
      const session = await requireAuth(request, env);
      const tenantId = resolveIaaaTenant(env);
      const reportId = url.searchParams.get("reportId");
      const reports = session
        ? await readReports(env, tenantId, reportId)
        : null;
      if (!session) {
        return handleReportsRoute({
          session: null,
          method: request.method,
          tenantId,
          reportId,
          readReports: async () => [],
        });
      }
      if (reports === null) {
        return Response.json(
          { error: "Reports unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      return handleReportsRoute({
        session,
        method: request.method,
        tenantId,
        reportId,
        readReports: async () => reports,
      });
    }

    // --- Canonical reports seed (issue #1688, slice 3) ---
    // POST /api/reports/seed-canonical: RETIRED by #6101 step 8
    // (410 Gone). The seed copied the instance's DO mas_reports
    // rows into D1 agent_reports, which the replacement ruling
    // forbids — existing DO data is never copied to D1. The
    // route stays as a named tombstone: the auth/admin gating
    // still runs first (an unauthenticated caller still gets
    // 401, not the existence signal), then the handler answers
    // 410 with the reason. No stub call, no D1 check — the
    // handler needs neither.
    if (path === "/api/reports/seed-canonical") {
      const session = await requireAuth(request, env);
      let isPlatformAdmin = false;
      if (session?.internalUserId) {
        try {
          const overview = await buildAdminOverview(
            {
              membershipStore: wiredMembershipStore(env),
              auditStore: createWiredAuditStore(env),
              kv: createD1FamilyKvForEnv(env),
              tenantId: resolveIaaaTenant(env),
              nowMs: Date.now(),
            },
            { callerInternalUserId: session.internalUserId },
          );
          isPlatformAdmin = overview.allowed;
        } catch {
          return Response.json({ error: "Reports seed unavailable." }, { status: 500 });
        }
      }
      return handleSeedReportsRoute({
        session,
        method: request.method,
        isPlatformAdmin,
        tenantId: resolveIaaaTenant(env),
      });
    }

    // --- Usage-events reconcile (issue #3185, bridge slice, sweep
    // carrier) --- POST /api/ops/usage-events-reconcile: the
    // deliberate operator invocation point for the one-off
    // usage-events backfill + 365d prune pass. Gating reuses the
    // IAAA admin pattern exactly (requireAuth → wired session →
    // live platform-admin membership, fail-closed, no data on
    // 403). Never auto-run: no boot, deploy, or tick path calls
    // it. Issue #6935 (slice 6, D9): the sweep runs Worker-side
    // over the D1 primary store (`agent_usage_events`) — no agent
    // stub, no per-instance DO read. The optional `instance` in
    // the JSON body is accepted (and still validated) for
    // backward compatibility with operator scripts, but it no
    // longer selects a source: there is one store, and one call
    // reconciles it all. A second call reconciles zero rows when
    // everything is already current.
    if (path === "/api/ops/usage-events-reconcile") {
      const session = await requireAuth(request, env);
      let isPlatformAdmin = false;
      if (session?.internalUserId) {
        try {
          const overview = await buildAdminOverview(
            {
              membershipStore: wiredMembershipStore(env),
              auditStore: createWiredAuditStore(env),
              kv: createD1FamilyKvForEnv(env),
              tenantId: resolveIaaaTenant(env),
              nowMs: Date.now(),
            },
            { callerInternalUserId: session.internalUserId },
          );
          isPlatformAdmin = overview.allowed;
        } catch {
          return Response.json({ error: "Usage-events reconcile unavailable." }, { status: 500 });
        }
      }
      if (!createUsageEventMirrorAdapter(env)) {
        return Response.json(
          { error: "Usage-events reconcile unavailable: AgentDB is not bound." },
          { status: 503 },
        );
      }
      let body: { instance?: unknown; limit?: unknown } = {};
      try {
        body = (await request.json()) as typeof body;
      } catch {
        body = {};
      }
      const instance =
        typeof body.instance === "string" && body.instance.trim() !== ""
          ? body.instance.trim()
          : SHARED_ORCHESTRATOR_INSTANCE;
      if (instance !== SHARED_ORCHESTRATOR_INSTANCE && !isLoginShaped(instance)) {
        return Response.json(
          { error: "Usage-events reconcile refused: instance must be a login or the shared instance." },
          { status: 400 },
        );
      }
      const limit =
        typeof body.limit === "number" && Number.isFinite(body.limit)
          ? body.limit
          : undefined;
      return handleReconcileUsageEventsRoute({
        session,
        method: request.method,
        isPlatformAdmin,
        tenantId: resolveIaaaTenant(env),
        runReconcile: () => reconcileUsageEventsFromD1Source(env, { limit }),
      });
    }
  return null;
}
