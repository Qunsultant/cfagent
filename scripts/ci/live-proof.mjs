#!/usr/bin/env node
/**
 * Issue #8614 — automated Docker live proof (SupraIVV, CISO-owned verdict).
 *
 * Consumes the generated surfaces only: the served MCP catalogue
 * (GET /api/v2/mcp/catalog, derived from the registered server), the
 * generated OpenAPI document behind Scalar, and MCP protocol listing.
 * No parallel generator, gate, or hand-maintained endpoint list: counts
 * are read from the running system and compared advertised vs callable.
 *
 * Usage:
 *   node scripts/ci/live-proof.mjs --base-url http://localhost:8787 \
 *     --evidence live-proof-evidence.json [--issue-body live-proof-issue.md]
 * Auth (catalogue/MCP are fail-closed): LIVE_PROOF_TOKEN (bearer) or
 * LIVE_PROOF_COOKIE (session cookie) environment variables. Without auth
 * the proof fails closed and names the missing credential — a skipped
 * catalogue check is never a pass.
 *
 * Exit 0 only when every check passes. On failure the evidence JSON and
 * an issue-ready markdown summary are written so the CI job (SupraOps
 * Docker CI, #8548/#8549) can create/update the owned failure issue —
 * the recursive loop: merge -> proof -> failure issue -> fix -> re-proof.
 */

const DEFAULT_TIMEOUT_MS = 15_000;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) args[arg.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[(i += 1)] : "true";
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
  const record = (name, expected, actual, pass) => checks.push({ name, expected, actual, pass: Boolean(pass) });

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

  // 1. Compose-up surface serves the app shell.
  try {
    const root = await get("/");
    record("root serves app shell", "HTTP 200", `HTTP ${root.status}`, root.status === 200 && root.text.length > 0);
  } catch (err) {
    record("root serves app shell", "HTTP 200", String(err?.message ?? err), false);
  }

  // 2. Generated OpenAPI document: Scalar Try-It auth schemes present.
  let openApiPaths = 0;
  try {
    const spec = await get("/api/v2/openapi.json");
    const schemes = spec.json?.components?.securitySchemes ?? {};
    openApiPaths = Object.keys(spec.json?.paths ?? {}).length;
    counts.openApiPaths = openApiPaths;
    record(
      "openapi security schemes",
      "cookieAuth + bearerAuth",
      Object.keys(schemes).sort().join(",") || "none",
      spec.status === 200 && Boolean(schemes.cookieAuth) && Boolean(schemes.bearerAuth),
    );
    record(
      "openapi catalogue path",
      "/api/v2/mcp/catalog documented",
      spec.json?.paths?.["/api/v2/mcp/catalog"] ? "documented" : "missing",
      Boolean(spec.json?.paths?.["/api/v2/mcp/catalog"]?.get),
    );
  } catch (err) {
    record("openapi security schemes", "cookieAuth + bearerAuth", String(err?.message ?? err), false);
  }

  // 3. Scalar UI serves.
  try {
    const docs = await get("/api/v2/docs");
    record("scalar docs serve", "HTTP 200", `HTTP ${docs.status}`, docs.status === 200);
  } catch (err) {
    record("scalar docs serve", "HTTP 200", String(err?.message ?? err), false);
  }

  // 4. Catalogue advertised == MCP callable listing (fail-closed on auth).
  if (!token && !cookie) {
    record(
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
            headers: { ...authHeaders, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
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
        "catalogue advertised == callable",
        `tools=${tools.length} resources=${resources.length} prompts=${prompts.length}`,
        `tools=${callable.tools.length} resources=${callable.resources.length} prompts=${callable.prompts.length}`,
        sameSet(tools.map((t) => t.name), callable.tools) &&
          sameSet(resources.map((r) => r.uri), callable.resources) &&
          sameSet(prompts.map((p) => p.name), callable.prompts),
      );
    } catch (err) {
      record("catalogue advertised == callable", "catalogue == MCP listing", String(err?.message ?? err), false);
    }
  }

  const verdict = checks.every((c) => c.pass) ? "pass" : "fail";
  return { schema: "supraivv-live-proof/1", issue: 8614, baseUrl: base, startedAt: now(), counts, checks, verdict };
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
  const evidence = await runLiveProof({
    baseUrl: args["base-url"] ?? process.env.LIVE_PROOF_BASE_URL,
    token: process.env.LIVE_PROOF_TOKEN ?? "",
    cookie: process.env.LIVE_PROOF_COOKIE ?? "",
    timeoutMs: Number(args["timeout-ms"] ?? process.env.LIVE_PROOF_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS),
  });
  const { writeFile } = await import("node:fs/promises");
  if (args.evidence) await writeFile(args.evidence, `${JSON.stringify(evidence, null, 2)}\n`);
  if (evidence.verdict === "fail" && args["issue-body"]) {
    await writeFile(args["issue-body"], `${formatFailureIssue(evidence)}\n`);
  }
  for (const check of evidence.checks) {
    console.log(`${check.pass ? "PASS" : "FAIL"} ${check.name}: expected ${check.expected}, actual ${check.actual}`);
  }
  console.log(`live-proof verdict=${evidence.verdict} counts=${JSON.stringify(evidence.counts)}`);
  process.exit(evidence.verdict === "pass" ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`live-proof error: ${err?.message ?? err}`);
    process.exit(1);
  });
}
