#!/usr/bin/env node
/**
 * Issue #8614 — automated Docker live proof (SupraIVV verdict),
 * moved to scripts/ci/deploy/ by #8758 slice 4, behavior-identical.
 * Consumes generated surfaces only: served MCP catalogue, generated
 * OpenAPI behind Scalar, MCP protocol listing; advertised vs
 * callable compared, auth fail-closed. Suites (#8744): api/mcp/ux,
 * default all from config/ci/deploy.json, unknown/empty fails
 * closed. Exit 0 only when every check passes; failure writes
 * evidence JSON + issue-ready summary for the Docker CI loop.
 *
 * Usage: node scripts/ci/deploy/live-proof.mjs --base-url <url>
 *   --evidence <file> [--issue-body <file>] [--suites api,mcp,ux]
 * Auth: LIVE_PROOF_TOKEN (bearer) or LIVE_PROOF_COOKIE (session).
 */
import { loadDeployPolicy } from "./config.mjs";

const DEFAULT_TIMEOUT_MS = 15_000; // fallback; deploy.json liveProof.timeoutMs wins in main()

export const LIVE_PROOF_SUITES = ["api", "mcp", "ux"];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--"))
      args[arg.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[(i += 1)] : "true";
  }
  return args;
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function runLiveProof({
  baseUrl,
  suites = LIVE_PROOF_SUITES,
  fetchImpl = fetch,
  token = "",
  cookie = "",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  now = () => new Date().toISOString(),
} = {}) {
  if (!baseUrl) throw new Error("baseUrl is required (--base-url / LIVE_PROOF_BASE_URL)");
  const base = baseUrl.replace(/\/$/, "");
  const authHeaders = {};
  if (token) authHeaders.Authorization = `Bearer ${token}`;
  if (cookie) authHeaders.Cookie = cookie;
  const checks = [];
  const counts = {};
  const selected = [...new Set(suites ?? [])];
  const unknown = selected.filter((suite) => !LIVE_PROOF_SUITES.includes(suite));
  const record = (suite, name, expected, actual, pass) =>
    checks.push({ suite, name, expected, actual, pass: Boolean(pass) });
  if (selected.length === 0 || unknown.length > 0) {
    record(
      "selection",
      "suite selection",
      `one or more of ${LIVE_PROOF_SUITES.join(",")}`,
      selected.length === 0 ? "empty selection" : `unknown suite(s): ${unknown.join(",")}`,
      false,
    );
    return {
      schema: "supraivv-live-proof/1",
      issue: 8614,
      baseUrl: base,
      startedAt: now(),
      suites: selected,
      counts,
      checks,
      verdict: "fail",
    };
  }
  const wants = (suite) => selected.includes(suite);

  const get = async (path, headers = {}) => {
    const res = await fetchWithTimeout(fetchImpl, `${base}${path}`, { headers }, timeoutMs);
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* HTML surfaces are checked as text */
    }
    return { status: res.status, text, json };
  };

  // 1. Compose-up surface serves the app shell. (ux suite)
  if (wants("ux"))
    try {
      const root = await get("/");
      record(
        "ux",
        "root serves app shell",
        "HTTP 200",
        `HTTP ${root.status}`,
        root.status === 200 && root.text.length > 0,
      );
    } catch (err) {
      record("ux", "root serves app shell", "HTTP 200", String(err?.message ?? err), false);
    }

  // 2. Generated OpenAPI document: Scalar Try-It auth schemes present. (api suite)
  let openApiPaths = 0;
  if (wants("api"))
    try {
      const spec = await get("/api/v2/openapi.json");
      const schemes = spec.json?.components?.securitySchemes ?? {};
      openApiPaths = Object.keys(spec.json?.paths ?? {}).length;
      counts.openApiPaths = openApiPaths;
      record(
        "api",
        "openapi security schemes",
        "cookieAuth + bearerAuth",
        Object.keys(schemes).sort().join(",") || "none",
        spec.status === 200 && Boolean(schemes.cookieAuth) && Boolean(schemes.bearerAuth),
      );
      record(
        "api",
        "openapi catalogue path",
        "/api/v2/mcp/catalog documented",
        spec.json?.paths?.["/api/v2/mcp/catalog"] ? "documented" : "missing",
        Boolean(spec.json?.paths?.["/api/v2/mcp/catalog"]?.get),
      );
    } catch (err) {
      record(
        "api",
        "openapi security schemes",
        "cookieAuth + bearerAuth",
        String(err?.message ?? err),
        false,
      );
    }

  // 3. Scalar UI serves. (ux suite)
  if (wants("ux"))
    try {
      const docs = await get("/api/v2/docs");
      record("ux", "scalar docs serve", "HTTP 200", `HTTP ${docs.status}`, docs.status === 200);
    } catch (err) {
      record("ux", "scalar docs serve", "HTTP 200", String(err?.message ?? err), false);
    }

  // 4. Catalogue advertised == MCP callable listing (fail-closed on auth). (mcp suite)
  if (!wants("mcp")) {
    // Not selected: no check recorded, selection is in the evidence.
  } else if (!token && !cookie) {
    record(
      "mcp",
      "catalogue advertised == callable",
      "LIVE_PROOF_TOKEN or LIVE_PROOF_COOKIE supplied",
      "no credential supplied",
      false,
    );
  } else {
    try {
      const cat = await get("/api/v2/mcp/catalog", authHeaders);
      const tools = cat.json?.tools ?? [];
      const resources = cat.json?.resources ?? [];
      const prompts = cat.json?.prompts ?? [];
      counts.tools = tools.length;
      counts.resources = resources.length;
      counts.prompts = prompts.length;
      record(
        "mcp",
        "catalogue shape",
        "tools/resources/prompts arrays, non-empty",
        `tools=${tools.length} resources=${resources.length} prompts=${prompts.length} HTTP ${cat.status}`,
        cat.status === 200 && tools.length > 0 && resources.length > 0 && prompts.length > 0,
      );

      const rpc = async (method) => {
        const res = await fetchWithTimeout(
          fetchImpl,
          `${base}/mcp/v2`,
          {
            method: "POST",
            headers: {
              ...authHeaders,
              "Content-Type": "application/json",
              Accept: "application/json, text/event-stream",
            },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {} }),
          },
          timeoutMs,
        );
        return { status: res.status, json: await res.json().catch(() => null) };
      };
      const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
      const listedTools = await rpc("tools/list");
      const listedResources = await rpc("resources/list");
      const listedPrompts = await rpc("prompts/list");
      const callable = {
        tools: (listedTools.json?.result?.tools ?? []).map((t) => t.name),
        resources: (listedResources.json?.result?.resources ?? []).map((r) => r.uri),
        prompts: (listedPrompts.json?.result?.prompts ?? []).map((p) => p.name),
      };
      counts.callableTools = callable.tools.length;
      counts.callableResources = callable.resources.length;
      counts.callablePrompts = callable.prompts.length;
      record(
        "mcp",
        "catalogue advertised == callable",
        `tools=${tools.length} resources=${resources.length} prompts=${prompts.length}`,
        `tools=${callable.tools.length} resources=${callable.resources.length} prompts=${callable.prompts.length}`,
        sameSet(
          tools.map((t) => t.name),
          callable.tools,
        ) &&
          sameSet(
            resources.map((r) => r.uri),
            callable.resources,
          ) &&
          sameSet(
            prompts.map((p) => p.name),
            callable.prompts,
          ),
      );
    } catch (err) {
      record(
        "mcp",
        "catalogue advertised == callable",
        "catalogue == MCP listing",
        String(err?.message ?? err),
        false,
      );
    }
  }

  const verdict = checks.every((c) => c.pass) ? "pass" : "fail";
  return {
    schema: "supraivv-live-proof/1",
    issue: 8614,
    baseUrl: base,
    startedAt: now(),
    suites: selected,
    counts,
    checks,
    verdict,
  };
}

export function formatFailureIssue(evidence) {
  const failed = evidence.checks.filter((c) => !c.pass);
  const lines = [
    `Automated Docker live proof failed (${evidence.startedAt}, ${evidence.baseUrl}).`,
    "",
    ...failed.map((c) => `- ${c.name}: expected ${c.expected}, actual ${c.actual}`),
    "",
    `Counts: ${JSON.stringify(evidence.counts)}`,
    "Evidence: machine-readable live-proof JSON attached by the CI job.",
    "Loop: fix, merge, proof re-runs automatically; close only on a passing verdict (SupraIVV #7770, harness #8614).",
  ];
  return lines.join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const policy = loadDeployPolicy().liveProof;
  const evidence = await runLiveProof({
    baseUrl: args["base-url"] ?? process.env.LIVE_PROOF_BASE_URL,
    token: process.env.LIVE_PROOF_TOKEN ?? "",
    cookie: process.env.LIVE_PROOF_COOKIE ?? "",
    timeoutMs: Number(
      args["timeout-ms"] ?? process.env.LIVE_PROOF_TIMEOUT_MS ?? policy.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    ),
    suites: (args.suites ?? process.env.LIVE_PROOF_SUITES ?? (policy.suites ?? LIVE_PROOF_SUITES).join(","))
      .split(",")
      .map((suite) => suite.trim())
      .filter(Boolean),
  });
  const { writeFile } = await import("node:fs/promises");
  if (args.evidence) await writeFile(args.evidence, `${JSON.stringify(evidence, null, 2)}\n`);
  if (evidence.verdict === "fail" && args["issue-body"]) {
    await writeFile(args["issue-body"], `${formatFailureIssue(evidence)}\n`);
  }
  for (const check of evidence.checks) {
    console.log(
      `${check.pass ? "PASS" : "FAIL"} ${check.name}: expected ${check.expected}, actual ${check.actual}`,
    );
  }
  console.log(
    `live-proof verdict=${evidence.verdict} suites=${evidence.suites.join(",")} counts=${JSON.stringify(evidence.counts)}`,
  );
  process.exit(evidence.verdict === "pass" ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`live-proof error: ${err?.message ?? err}`);
    process.exit(1);
  });
}
