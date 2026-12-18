import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sechubModeFor, sechubConfig, sechubUnconfigured } from "../src/config/sechubModes";
import { isSechubPath, proxyToSechub } from "../src/supra/suprasec/doors/sechubClient";
const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
describe("SecHub standalone (#7781)", () => {
  it("wrangler.sechub: own D1, zero DO/workflows/queues", () => {
    const cfg = JSON.parse(read("wrangler.sechub.jsonc"));
    expect(cfg.name).toBe("sechub");
    expect(cfg.main).toBe("src/sechubWorkerEntry.ts");
    expect(cfg.d1_databases).toHaveLength(1);
    expect(cfg.d1_databases[0].database_name).toBe("sechubdb");
    for (const k of ["durable_objects","migrations","workflows","queues","r2_buckets","ai","assets"]) expect(cfg[k]).toBeUndefined();
  });
  it("compose: sechub profile-gated off by default, suprahub mode switch", () => {
    const c = read("docker-compose.yml");
    // Owner 2026-12-17: one hub (SupraHub) for now; SecHub future,
    // configurable via profile + SECHUB_MODE, never either/or.
    const sechub = c.split("\n  sechub:")[1]?.split("\nvolumes:")[0] ?? "";
    expect(sechub).toContain("profiles:");
    expect(sechub).toContain("- sechub");
    expect(c).toContain("sechub-miniflare");
    expect(c).toContain("sechub_wrangler_state:/app/.wrangler/sechub-state");
    expect(c).toContain("127.0.0.1:${SECHUB_PORT:-8788}:8788");
    expect(c).toContain("SECHUB_MODE=${SECHUB_MODE:-in-process}");
    expect(c).toContain("CONTAINER_CRON_ENABLED=0");
  });
  it("own D1 migration creates exactly the security tables", () => {
    const dir = path.join(ROOT, "src/supra/suprasec/data/migrations");
    const sql = readdirSync(dir).filter(f => f.endsWith(".sql")).map(f => readFileSync(path.join(dir,f),"utf8")).join("\n");
    const tables = [...sql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(m => m[1]).sort();
    expect(tables).toHaveLength(36);
    expect(tables).toContain("iaaa_sessions");
    expect(tables).not.toContain("job_definitions");
  });
  it("mode: unset in-process, garbage fails closed standalone", () => {
    expect(sechubModeFor({}).mode).toBe("in-process");
    const bad = sechubModeFor({ SECHUB_MODE: "banana" });
    expect(bad.mode).toBe("standalone"); expect(bad.invalid).toBe(true);
    expect(sechubUnconfigured(sechubConfig({ SECHUB_MODE: "standalone" }))).toBe(true);
  });
  it("proxy fail-closed: unconfigured/unavailable 503, in-process null", async () => {
    const req = new Request("http://hub/api/v2/sec/iaaa/overview");
    expect(await proxyToSechub(req, {})).toBeNull();
    const un = await proxyToSechub(req, { SECHUB_MODE: "standalone" });
    expect(un?.status).toBe(503); expect(await un?.json()).toMatchObject({ code: "SECHUB_UNCONFIGURED" });
    const down = await proxyToSechub(req, { SECHUB_MODE: "standalone", SECHUB_BASE_URL: "http://sechub:8788", SECHUB_INTERNAL_TOKEN: "t" },
      (async () => { throw new Error("down"); }) as typeof fetch);
    expect(down?.status).toBe(503); expect(await down?.json()).toMatchObject({ code: "SECHUB_UNAVAILABLE" });
    expect(isSechubPath("/api/v2/sec/iaaa/overview")).toBe(true);
    expect(isSechubPath("/api/v2/supraflo/jobs")).toBe(false);
  });
});

import sechubWorker, { isSechubServedPath } from "../src/sechubWorkerEntry";
import {
  proxySechubPathIfStandalone,
  sessionRemoteVerdict,
} from "../src/supra/suprasec/doors/sechubClient";
import { existsSync } from "node:fs";

describe("SecHub entry + SupraHub proxy wiring (#7781)", () => {
  const fetchEntry = (req: Request, env: Record<string, unknown> = {}) =>
    sechubWorker.fetch(req as never, env as never, undefined as never);

  it("entry: health answers, non-security paths 404, src/security gone", async () => {
    const health = await fetchEntry(new Request("http://sechub/healthz"));
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true, service: "sechub", mode: "standalone" });
    const other = await fetchEntry(new Request("http://sechub/api/v2/supraflo/jobs"));
    expect(other.status).toBe(404);
    expect(isSechubServedPath("/login")).toBe(true);
    expect(isSechubServedPath("/api/v2/me")).toBe(true);
    expect(isSechubServedPath("/api/v2/supraflo/jobs")).toBe(false);
    expect(existsSync(path.join(ROOT, "src/security"))).toBe(false);
    const entry = read("src/sechubWorkerEntry.ts");
    expect(entry).not.toMatch(/extends\s+(DurableObject|Agent)\b/);
    expect(entry).not.toContain("cloudflare:workers");
    // SupraHub side: proxy hook wired at ingress, in-process default.
    expect(read("src/server.ts")).toContain("proxySechubPathIfStandalone");
  });

  it("entry: internal-token gate fail-closed when configured", async () => {
    const env = { SECHUB_INTERNAL_TOKEN: "s3cret-test" };
    const noToken = await fetchEntry(new Request("http://sechub/api/v2/me"), env);
    expect(noToken.status).toBe(403);
    expect(await noToken.json()).toMatchObject({ code: "SECHUB_INTERNAL_TOKEN_REQUIRED" });
    const wrong = await fetchEntry(
      new Request("http://sechub/api/v2/me", { headers: { "x-sechub-internal-token": "nope-nope-no" } }),
      env,
    );
    expect(wrong.status).toBe(403);
    const ok = await fetchEntry(
      new Request("http://sechub/api/v2/me", { headers: { "x-sechub-internal-token": "s3cret-test" } }),
      env,
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ authenticated: false });
    // Health stays open for compose/runtime probing.
    expect((await fetchEntry(new Request("http://sechub/healthz"), env)).status).toBe(200);
  });

  it("entry: session resolve refuses unconfigured, verdicts unauthenticated", async () => {
    const unconfigured = await fetchEntry(
      new Request("http://sechub/api/v2/sec/session/resolve", {
        method: "POST", headers: { "content-type": "application/json" }, body: "{}",
      }),
    );
    expect(unconfigured.status).toBe(503);
    expect(await unconfigured.json()).toMatchObject({ code: "SECHUB_UNCONFIGURED" });
    const verdict = await fetchEntry(
      new Request("http://sechub/api/v2/sec/session/resolve", {
        method: "POST",
        headers: { "content-type": "application/json", "x-sechub-internal-token": "s3cret-test" },
        body: JSON.stringify({ cookie: "", authorization: "" }),
      }),
      { SECHUB_INTERNAL_TOKEN: "s3cret-test" },
    );
    expect(verdict.status).toBe(200);
    expect(await verdict.json()).toMatchObject({ ok: true, authenticated: false, session: null });
  });

  it("entry alone: sec doors answer fail-closed, registry 70+2 (#7877)", async () => {
    // No SupraHub process involved: the standalone entry itself
    // answers /api/v2/sec/* and refuses unauthenticated callers.
    const res = await fetchEntry(
      new Request("http://sechub/api/v2/sec/iaaa/overview"),
    );
    expect([401, 403]).toContain(res.status);
    const { SUPRASEC_DOOR_OPERATIONS, SUPRASEC_EXCLUDED_SEC_ROUTES } =
      await import("../src/supra/suprasec/doors/operations");
    expect(SUPRASEC_DOOR_OPERATIONS).toHaveLength(70);
    expect(SUPRASEC_EXCLUDED_SEC_ROUTES).toHaveLength(2);
    for (const op of SUPRASEC_DOOR_OPERATIONS) {
      expect(op.name.length).toBeGreaterThan(0);
    }
  });

  it("proxy hook: only sec paths, token injected, in-process untouched", async () => {
    const standalone = {
      SECHUB_MODE: "standalone",
      SECHUB_BASE_URL: "http://sechub:8788",
      SECHUB_INTERNAL_TOKEN: "s3cret-test",
    };
    let seen: { url: string; token: string | null } | null = null;
    const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen = {
        url: String(input),
        token: new Headers(init?.headers).get("x-sechub-internal-token"),
      };
      return Response.json({ ok: true, from: "sechub" });
    }) as typeof fetch;
    const proxied = await proxySechubPathIfStandalone(
      new Request("http://hub/api/v2/sec/iaaa/overview"), standalone, fakeFetch,
    );
    expect(proxied?.status).toBe(200);
    expect(seen).toEqual({ url: "http://sechub:8788/api/v2/sec/iaaa/overview", token: "s3cret-test" });
    // Non-security path never proxies, even standalone.
    expect(await proxySechubPathIfStandalone(
      new Request("http://hub/api/v2/supraflo/jobs"), standalone, fakeFetch,
    )).toBeNull();
    // In-process default: security path stays local.
    expect(await proxySechubPathIfStandalone(
      new Request("http://hub/api/v2/sec/iaaa/overview"), {}, fakeFetch,
    )).toBeNull();
    // Garbage mode fails closed to standalone -> unconfigured 503, no local fallback.
    const garbage = await proxySechubPathIfStandalone(
      new Request("http://hub/login"), { SECHUB_MODE: "banana" }, fakeFetch,
    );
    expect(garbage?.status).toBe(503);
  });

  it("sessionRemoteVerdict: coded fail-closed errors, verdict passthrough", async () => {
    await expect(sessionRemoteVerdict(new Headers(), { SECHUB_MODE: "standalone" }))
      .rejects.toMatchObject({ code: "SECHUB_UNCONFIGURED" });
    const env = {
      SECHUB_MODE: "standalone",
      SECHUB_BASE_URL: "http://sechub:8788",
      SECHUB_INTERNAL_TOKEN: "s3cret-test",
    };
    await expect(sessionRemoteVerdict(new Headers(), env,
      (async () => { throw new Error("down"); }) as typeof fetch))
      .rejects.toMatchObject({ code: "SECHUB_UNAVAILABLE" });
    const verdict = await sessionRemoteVerdict(new Headers(), env,
      (async () => Response.json({ ok: true, authenticated: false, userLogin: null, principalKind: null, session: null })) as typeof fetch);
    expect(verdict.authenticated).toBe(false);
  });
});
