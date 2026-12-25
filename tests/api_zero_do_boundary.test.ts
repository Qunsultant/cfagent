import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/ai-chat", () => ({ AIChatAgent: class MockAIChatAgent {} }));
vi.mock("agents", () => ({ routeAgentRequest: async () => null, Agent: class MockAgent {} }));
vi.mock("agents/mcp", () => ({ McpAgent: class MockMcpAgent {} }));
vi.mock("agents/x402", () => ({ withX402: (cls: any) => cls }));
import worker from "../src/server";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { seedD1Session } from "./d1-session-seed";
import { TEST_TIMEOUTS } from "../config/timeouts";
const SESSION_ID = "0d9a6853-1c2b-4e3f-8a5b-000000000001";

const ROOT = join(__dirname, "..");

describe("#6858 Permanent zero-API-in-DO CI boundary gate", () => {
  it("src/server/routes/core.ts has zero /api/* catch-all forwarding to ORCHESTRATOR_AGENT", () => {
    const core = readFileSync(join(ROOT, "src", "server", "routes", "core.ts"), "utf8");
    expect(core).not.toContain(
      "actorGateway.dispatch(env.ORCHESTRATOR_AGENT, userLogin, forwardReq)",
    );
    expect(core).not.toContain("x-async-eligible");
    const internalUrls = core.match(/https:\/\/agent\.internal[^\s"']*/g) ?? [];
    expect(
      internalUrls.every((u) => {
        const parsed = new URL(u);
        return (
          parsed.origin === "https://agent.internal" &&
          (parsed.pathname === "/" || parsed.pathname === "/chat")
        );
      }),
    ).toBe(true);
    expect(core).toContain('new URL("/chat" + url.search, "https://agent.internal")');
    expect(core).not.toContain('new URL(subPath + url.search, "https://agent.internal")');
  });

  it("unmatched /api/* requests return 404 JSON in Worker with zero DO forwarding", async () => {
    const forwarded: string[] = [];
    // #6989: sessions live on D1 now — seed the fixed session id there
    // (the DO fake's session rows are never read) and bind AGENT_DB.
    const d1 = new MockD1Database();
    await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
      githubLogin: "alice",
      userLogin: "alice",
    });
    const env = {
      AGENT_DB: d1 as unknown as D1Database,
      ORCHESTRATOR_AGENT: {
        idFromName: (name: string) => ({ name }),
        get: () => ({
          fetch: async (req: Request) => {
            forwarded.push(new URL(req.url).pathname);
            return Response.json({ ok: true });
          },
        }),
      },
      SERVICE_API_TOKEN: "test-token-6858",
      SERVICE_API_TOKEN_USER: "alice",
    } as unknown as Env;

    const unauth = await worker.fetch(
      new Request("https://app.example.com/api/nonexistent-endpoint"),
      env,
    );
    expect(unauth.status).toBe(401);

    const authed = await worker.fetch(
      new Request("https://app.example.com/api/nonexistent-endpoint", {
        headers: {
          Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
          "X-CSRF-Token": "csrf-test-token",
        },
      }),
      env,
    );
    expect(authed.status).toBe(404);
    expect(forwarded).toHaveLength(0);
  });

  it("pre-core.ts routes enforce conversational/telemetry-only DO dispatch (#6908, Epic #6904)", () => {
    // #7579 slice 2: schedule webhook door moved to SupraPub doors/.
    const scheduleWebhook = readFileSync(
      join(ROOT, "src", "supra", "suprapub", "doors", "scheduleWebhook.ts"),
      "utf8",
    );
    expect(scheduleWebhook).not.toContain("actorGateway.dispatch");

    const trading = readFileSync(join(ROOT, "src", "server", "routes", "trading.ts"), "utf8");
    expect(trading).not.toContain("actorGateway.dispatch(env.SCHEDULED_AGENT");
    const tradingDispatches = trading.match(/actorGateway\.dispatch\(/g) ?? [];
    expect(tradingDispatches.length).toBeLessThanOrEqual(5);

    const platform = readFileSync(join(ROOT, "src", "server", "routes", "platform.ts"), "utf8");
    const platformDispatches = platform.match(/actorGateway\.dispatch\(/g) ?? [];
    expect(platformDispatches.length).toBeLessThanOrEqual(1);
    expect(platform).toContain("/enrichment/status");
    expect(platform).not.toContain(
      "actorGateway.dispatch(env.ORCHESTRATOR_AGENT, userLogin, forwardReq)",
    );
  });

  it(
    "every /api/* path the client calls is claimed by a Worker router or the named /api/chat dispatch (#7249)",
    async () => {
      // The inverse of the #6858 gate: that gate pins that no /api/*
      // path forwards to a DO; this pin proves the other direction —
      // every /api/* path the client can request resolves to a Worker
      // router (or the one named /api/chat dispatch). #7249 is the
      // regression that proved the gap: /api/research/* and
      // /api/options/* were client-called and unmounted for five days
      // while the gate stayed green, because the gate only checks the
      // routes that exist, never the calls that need one.
      //
      // Collection: every "/api/..." literal under src/client, except
      // catalog-only files (endpoint metadata, never fetched). A
      // literal is a live call site or a constant a call site uses.
      const CLIENT_ROOT = join(ROOT, "src", "client");
      const EXCLUDED_FILES = new Set(["mcpEndpointsData.deprecated.ts", "iaaaEndpointCatalog.ts"]);
      const paths = new Set<string>();
      const rejected: string[] = [];
      const skipped = new Set<string>();
      const stripComments = (src: string): string =>
        src
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .split("\n")
          .filter((line) => !/^\s*\/\//.test(line))
          .join("\n");
      // Template literals and OpenAPI path parameters: a ${...} or {param}
      // that fills a whole path segment ("/runs/${runId}/stages",
      // "/api/v2/jobs/{runId}") becomes a dummy id; a ${...} that
      // holds a query string or a dynamic suffix (".../news${params}",
      // "/api/broker${suffix}") ends the path there — the path is
      // everything before it. A literal that normalizes to nothing
      // usable is rejected, never silently dropped.
      const normalizeTemplate = (raw: string): string | null => {
        let p = raw.replace(/\/(?:\$\{[^}]*\}|\{[A-Za-z0-9_.-]+\})/g, "/test-id");
        const cut = p.indexOf("${");
        if (cut >= 0) p = p.slice(0, cut);
        p = p.split(/[?#\s`$]/)[0];
        if (p.endsWith("/")) p = p.slice(0, -1);
        // Colon custom methods (supravia-SW-10, e.g.
        // "/api/v2/screener/reports:regenerate") are grammar-conforming.
        if (!/^\/api\/[A-Za-z0-9/_.:-]+$/.test(p)) return null;
        return p;
      };
      // Paths the pin deliberately does not probe over HTTP:
      // - "/api/broker" and "/api/etrade" are truncated forms of the
      //   dynamic-suffix templates in portfolioRiskApi.ts:42
      //   (`/api/broker${suffix}` / `/api/etrade${suffix}`); the suffix
      //   always starts with "/" ("/portfolio-risk"), so the truncated
      //   form is never requested — the real completions are probed
      //   explicitly below (EXTRA_PROBES). No bare "/api/broker" or
      //   "/api/etrade" literal exists anywhere in src/client.
      // - "/api/market/quotes/ws" is a WebSocket endpoint, not a REST
      //   call (quotesService.ts:86, landing.ts:1826); an HTTP probe
      //   cannot validate it.
      const NOT_PROBED = new Set(["/api/broker", "/api/etrade", "/api/market/quotes/ws"]);
      const EXTRA_PROBES = [
        // Real completions of the dynamic-suffix templates above
        // (portfolioRiskApi.ts:42, suffix "/portfolio-risk").
        "/api/etrade/portfolio-risk",
        "/api/broker/portfolio-risk",
      ];
      const collectFile = (file: string): void => {
        if (EXCLUDED_FILES.has(basename(file))) return;
        const src = stripComments(readFileSync(file, "utf8"));
        const re = /["'`](\/api\/[^"'`\n]+)["'`]/g;
        for (const m of src.matchAll(re)) {
          const p = normalizeTemplate(m[1]);
          if (p === null) {
            rejected.push(m[1]);
            continue;
          }
          if (NOT_PROBED.has(p)) {
            skipped.add(p);
            continue;
          }
          paths.add(p);
        }
      };
      const walk = (dir: string): void => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (/\.(ts|tsx)$/.test(entry.name)) collectFile(full);
        }
      };
      walk(CLIENT_ROOT);
      // Sanity guards: a broken extractor must fail loudly, never pass
      // vacuously on an empty set, and never silently drop a literal.
      expect(rejected).toEqual([]);
      expect([...skipped].sort()).toEqual([...NOT_PROBED].sort());
      for (const p of EXTRA_PROBES) paths.add(p);
      expect(paths.size).toBeGreaterThan(100);

      // Probe each path against the real Worker routing table. A path
      // is claimed when the response is anything but the core.ts
      // fallthrough (404 + code FAILURE_NOT_FOUND): a handler's own
      // 404/400/405/500, a redirect, or a throw inside a matched
      // handler all prove a router claimed the path. The fallthrough
      // never throws and never returns anything else, so it is the
      // exact unmounted signal. POST-only routes are retried with an
      // empty-body POST; the test env is fully mocked (MockD1, fake
      // session store, mocked DO bindings), so no probe can reach a
      // real broker, store, or agent.
      const d1 = new MockD1Database();
      await seedD1Session(d1 as unknown as D1Database, SESSION_ID, {
        githubLogin: "alice",
        userLogin: "alice",
      });
      const env = {
        AGENT_DB: d1 as unknown as D1Database,
        ORCHESTRATOR_AGENT: {
          idFromName: (name: string) => ({ name }),
          get: () => ({
            fetch: async () => Response.json({ ok: true }),
          }),
        },
        SERVICE_API_TOKEN: "test-token-6858",
        SERVICE_API_TOKEN_USER: "alice",
      } as unknown as Env;
      const headers = {
        Cookie: `session_id=${SESSION_ID}; csrf_token=csrf-test-token`,
        "X-CSRF-Token": "csrf-test-token",
      };
      const isFallthrough = async (res: Response): Promise<boolean> => {
        if (res.status !== 404) return false;
        try {
          const body = (await res.clone().json()) as { code?: unknown };
          return body?.code === "FAILURE_NOT_FOUND";
        } catch {
          return false;
        }
      };
      const probe = async (path: string, method: "GET" | "POST"): Promise<boolean> => {
        // A slow or throwing probe means a handler is doing work — the
        // fallthrough answers immediately, so slowness itself is a claim.
        const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 2000));
        const attempt = (async (): Promise<boolean> => {
          try {
            const res = await worker.fetch(
              new Request(`https://app.example.com${path}`, {
                method,
                headers:
                  method === "POST" ? { ...headers, "Content-Type": "application/json" } : headers,
                body: method === "POST" ? "{}" : undefined,
              }),
              env,
            );
            return !(await isFallthrough(res));
          } catch {
            return true;
          }
        })();
        return Promise.race([attempt, timeout]);
      };
      const unmounted: string[] = [];
      for (const path of [...paths].sort()) {
        const claimed = (await probe(path, "GET")) || (await probe(path, "POST"));
        if (!claimed) unmounted.push(path);
      }
      // KNOWN_UNMOUNTED: client-called /api/* paths no Worker router
      // claims yet. Each entry is a real gap that needs its own
      // DO-exit slice issue (filed under #6957) — this list is the
      // exact set, so a path landing here by accident, a listed path
      // getting mounted, or a NEW unmounted path all fail the pin.
      // #7249 mounts /api/research/* + /api/options/*; everything
      // below is a different family, deliberately NOT mounted here
      // (one issue per slice; see the #7249 build log). The
      // screening/adaptation families are the same one-line mount
      // pattern (their handlers already live in screenerResearch.ts)
      // but their Worker-deps behavior is unverified, so they wait
      // for their own issues instead of riding this PR.
      const KNOWN_UNMOUNTED: string[] = [
        // Adaptation family (strategy-adaptation loop; handler
        // branches exist in screenerResearch.ts, unmounted).
        "/api/adaptation/candidates",
        "/api/adaptation/candidates/approvals",
        "/api/adaptation/candidates/approve",
        "/api/adaptation/candidates/evaluate",
        "/api/adaptation/candidates/evaluations",
        "/api/adaptation/candidates/gate",
        "/api/adaptation/candidates/generate",
        "/api/adaptation/candidates/verdicts",
        "/api/adaptation/promotions",
        "/api/adaptation/promotions/promote",
        "/api/adaptation/promotions/rollback",
        "/api/adaptation/weights",
        // Broker disconnect by dummy id (#7390 slice 5 — NOT a real gap,
        // no #6957 issue needed): the typed client calls
        // `/api/broker/disconnect/{broker}` and the collector normalizes
        // the {broker} segment to test-id; the handler serves alpaca
        // only, so the dummy-id probe is unmounted. The only real
        // instantiation, /api/broker/disconnect/alpaca, IS mounted
        // (it was collected and claimed before the migration, and the
        // sign-in card always passes broker "alpaca").
        "/api/broker/disconnect/test-id",
        // Broker connect by dummy id (#7649 baseline fix — same shape
        // as disconnect above): typed client calls
        // `/api/broker/connect/{broker}`, collector normalizes to
        // test-id; handler serves alpaca/public only, so dummy-id
        // probe is unmounted. Real instantiations ARE mounted.
        "/api/broker/connect/test-id",
        // Chat activity feed.
        "/api/chat-activity",
        // Data-providers family (provider job/pipeline surfaces).
        "/api/data-providers/test-id/analyze-jobs/test-id/test-id",
        "/api/data-providers/test-id/deliver-jobs/test-id/test-id",
        "/api/data-providers/test-id/enrich-jobs/test-id/test-id",
        // #7523: feed-jobs path is claimed by the typed Worker route now.
        "/api/data-providers/test-id/generate-jobs/test-id/test-id",
        "/api/data-providers/test-id/pipeline-chains/test-id/test-id",
        "/api/data-providers/test-id/test-id",
        // E*TRADE watchlist family.
        "/api/etrade/watchlist/create",
        "/api/etrade/watchlist/delete",
        "/api/etrade/watchlist/details",
        "/api/etrade/watchlist/save-screen",
        "/api/etrade/watchlists",
        // Jobs family (async-job reads, definitions, chains).
        "/api/job-chains/test-id/retry",
        "/api/job-definitions",
        "/api/job-definitions/test-id/define",
        "/api/jobs/test-id",
        "/api/jobs/test-id/retry",
        "/api/jobs/test-id/runs/test-id/replay",
        "/api/jobs/test-id/stages/test-id/test-id",
        // Maintenance family (admin queue/table tools).
        "/api/maintenance/clear-table",
        "/api/maintenance/events-export",
        // Market-data snapshot (the /api/market-data prefix is
        // claimed, but no handler serves /snapshot).
        "/api/market-data/snapshot",
        // Report detail.
        "/api/reports/test-id",
        // Screener preset by id (#7838 v2 door: DELETE by id only —
        // GET/POST by id are not routes; the client DELETE is claimed).
        "/api/v2/screener/presets/test-id",
        // Screening family (goal screen, controls, outcomes; handler
        // branches exist in screenerResearch.ts, unmounted).
        "/api/screening/activity",
        "/api/screening/backtest",
        "/api/screening/controls",
        "/api/screening/goal-screen",
        "/api/screening/goal-screen/report.csv",
        "/api/screening/goal-screen/report.pdf",
        "/api/screening/goal-screen/report.xlsx",
        "/api/screening/goals",
        "/api/screening/goals/decide",
        "/api/screening/outcomes",
        "/api/screening/reselection-proposals",
        // Trading settings/setup catalog.
        "/api/trading/settings/report-dispatch-hitl",
        "/api/trading/setup-catalog",
        // Legacy schedule/workflow-run routes archived (#7865); client paths are now unmounted.
        "/api/schedules/create",
        "/api/workflow-runs/control",
        "/api/workflow-runs/run",
      ];
      expect(unmounted).toEqual([...KNOWN_UNMOUNTED].sort());
    },
    TEST_TIMEOUTS.apiZeroDoBoundaryClaimedPathsMs,
  );
});
