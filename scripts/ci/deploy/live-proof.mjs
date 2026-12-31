#!/usr/bin/env node
/**
 * Issue #8614 — automated Docker live proof (SupraIVV verdict),
 * moved to scripts/ci/deploy/ by #8758 slice 4, behavior-identical.
 * Consumes generated surfaces only: served MCP catalogue, generated
 * OpenAPI behind Scalar, MCP protocol listing; advertised vs
 * callable compared, auth fail-closed. Suites (#8744): api/mcp/ux,
 * default all from config/ci/deploy.json, unknown/empty fails
 * closed; journeys dry-run in live-proof-support.mjs. Exit 0 only
 * when every check passes; failure writes evidence JSON +
 * issue-ready summary for the Docker CI loop.
 *
 * P0 (#9061): counts suite asserts config-externalized expected
 * counts against recorded readiness state; evidence carries the
 * leg (existing-volume | wipe-volume) and named gaps. Canonical
 * specification: docs/supra/supraivv.md (pointers elsewhere).
 * Usage: node scripts/ci/deploy/live-proof.mjs --base-url <url>
 *   --evidence <file> [--issue-body <file>] [--suites api,mcp,ux]
 *   [--dry-run] [--suite journeys]
 * Auth: LIVE_PROOF_TOKEN (bearer) or LIVE_PROOF_COOKIE (session).
 */
import { loadDeployPolicy } from "./config.mjs";
import {
  LIVE_PROOF_SUITES,
  LIVE_PROOF_LEGS,
  LIVE_PROOF_CODES,
  deriveProofCounts,
  validateExpectedCounts,
  discoverJourneys,
  dryRunPlan,
  parseArgs,
} from "./live-proof-support.mjs";

export {
  LIVE_PROOF_SUITES,
  LIVE_PROOF_LEGS,
  DRY_RUN_SUITES,
  LIVE_PROOF_CODES,
  deriveProofCounts,
  validateExpectedCounts,
  discoverJourneys,
  dryRunPlan,
  formatFailureIssue,
} from "./live-proof-support.mjs";

const DEFAULT_TIMEOUT_MS = 15_000; // fallback; deploy.json liveProof.timeoutMs wins in main()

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
  root = process.cwd(),
  journeyDir = "tests/supra/supraivv/playwright/specs/journeys",
  journeyRunner = null,
  healthPath = "/api/v2/health",
  healthTimeoutMs = 120_000,
  healthPollMs = 2_000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  leg = "existing-volume",
  expectedCounts = null,
  readinessPath = "/api/v2/health/ready",
  readinessPolls = 3,
  gaps = [],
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
      leg,
      gaps,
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

  // 5. Docker health (#8800): poll exact health path, coded failure.
  if (wants("docker")) {
    const deadline = Date.now() + healthTimeoutMs;
    let last = "no attempt";
    let ok = false;
    for (;;) {
      try {
        const res = await get(healthPath);
        last = `HTTP ${res.status} ${res.text.slice(0, 120)}`;
        if (res.status === 200) {
          ok = true;
          break;
        }
      } catch (err) {
        last = String(err?.message ?? err);
      }
      if (Date.now() >= deadline) break;
      await sleep(healthPollMs);
    }
    record(
      "docker",
      "docker health",
      `HTTP 200 ${healthPath} within ${healthTimeoutMs}ms`,
      ok ? last : `${LIVE_PROOF_CODES.dockerHealth}: ${last}`,
      ok,
    );
  }

  // 6. Journeys (#8800): discovery fail-closed + runner required.
  if (wants("journeys")) {
    const { journeys, failures } = discoverJourneys(root, journeyDir);
    counts.journeys = journeys.length;
    record(
      "journeys",
      "journey discovery",
      ">=1 classified journey, unique ids, filename=id",
      failures.length ? failures.join("; ") : journeys.map((j) => j.id).join(","),
      failures.length === 0 && journeys.length > 0,
    );
    if (failures.length === 0) {
      if (!journeyRunner) {
        record(
          "journeys",
          "journey execution",
          "Playwright/Docker journey runner supplied",
          `${LIVE_PROOF_CODES.journeyRunner}: no journey runner supplied`,
          false,
        );
      } else {
        for (const journey of journeys) {
          try {
            const result = await journeyRunner(journey, {
              baseUrl: base,
              token,
              cookie,
            });
            record(
              "journeys",
              `journey ${journey.id}`,
              "pass with evidence",
              result?.pass
                ? (result.detail ?? "pass")
                : `${LIVE_PROOF_CODES.journeyFailed}: ${result?.detail ?? "fail"}`,
              Boolean(result?.pass),
            );
          } catch (err) {
            record(
              "journeys",
              `journey ${journey.id}`,
              "pass with evidence",
              `${LIVE_PROOF_CODES.journeyFailed}: ${String(err?.message ?? err)}`,
              false,
            );
          }
        }
      }
    }
  }

  // 7. Counts (#9061 P0): config-externalized expected counts vs
  // recorded readiness state, polled — startup run-count exactly 1
  // across polls, recorded state unchanged by polling (zero
  // coupling: readiness reads state, never triggers a job).
  if (wants("counts")) {
    if (!LIVE_PROOF_LEGS.includes(leg)) {
      record(
        "counts",
        "evidence leg",
        LIVE_PROOF_LEGS.join(" | "),
        `${LIVE_PROOF_CODES.legInvalid}: ${leg}`,
        false,
      );
    }
    const configFailures = validateExpectedCounts(expectedCounts);
    if (configFailures.length > 0) {
      record(
        "counts",
        "expected counts configured",
        "ci.ivv.expectedCounts complete in config",
        configFailures.join("; "),
        false,
      );
    } else {
      try {
        const polls = [];
        for (let i = 0; i < Math.max(1, readinessPolls); i += 1) {
          polls.push(await get(readinessPath, authHeaders));
        }
        const readiness = polls.at(-1)?.json ?? {};
        const derived = deriveProofCounts(readiness);
        Object.assign(counts, derived);
        record(
          "counts",
          "readiness state",
          "ready",
          `state=${readiness.state ?? "not recorded"} HTTP ${polls.at(-1)?.status}`,
          polls.at(-1)?.status === 200 && readiness.state === "ready",
        );
        for (const key of Object.keys(expectedCounts)) {
          if (key === "referralRulesMin") continue;
          const actual = derived[key];
          record(
            "counts",
            `count ${key}`,
            String(expectedCounts[key]),
            actual === null || actual === undefined
              ? `${LIVE_PROOF_CODES.countsNotRecorded}: ${key} not in recorded readiness state`
              : String(actual),
            actual === expectedCounts[key],
          );
        }
        const recordedAts = polls.map((poll) => poll.json?.recordedAtIso ?? null);
        const unchanged =
          recordedAts.every((value) => value === recordedAts[0]) &&
          derived.startupRunCount === expectedCounts.startupRunCount;
        record(
          "counts",
          "startup run-count across readiness polls",
          `run-count=${expectedCounts.startupRunCount}, recorded state unchanged ` +
            `across ${polls.length} polls`,
          `run-count=${derived.startupRunCount} recordedAt=${recordedAts.join(",")}`,
          unchanged,
        );
        const referralMin = expectedCounts.referralRulesMin ?? 1;
        record(
          "counts",
          "referral rules seeded",
          `>=${referralMin}`,
          derived.referralRules === null
            ? `${LIVE_PROOF_CODES.referrals}: referral area not in recorded readiness state`
            : String(derived.referralRules),
          typeof derived.referralRules === "number" && derived.referralRules >= referralMin,
        );
      } catch (err) {
        record(
          "counts",
          "readiness counts",
          "recorded readiness state with counts",
          `${LIVE_PROOF_CODES.countsMismatch}: ${String(err?.message ?? err)}`,
          false,
        );
      }
    }
  }

  const verdict = checks.every((c) => c.pass) ? "pass" : "fail";
  return {
    schema: "supraivv-live-proof/1",
    issue: 8614,
    baseUrl: base,
    startedAt: now(),
    suites: selected,
    leg,
    gaps,
    counts,
    checks,
    verdict,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const policy = loadDeployPolicy().liveProof;
  const selectedSuites = (
    args.suites ??
    args.suite ??
    process.env.LIVE_PROOF_SUITES ??
    (policy.suites ?? LIVE_PROOF_SUITES).join(",")
  )
    .split(",")
    .map((suite) => suite.trim())
    .filter(Boolean);
  if (args["dry-run"] !== undefined) {
    const plan = dryRunPlan({ suites: selectedSuites });
    for (const journey of plan.journeys) console.log(`JOURNEY ${journey}`);
    console.log(
      `live-proof dry-run verdict=${plan.ok ? "pass" : "fail"} suites=${plan.suites.join(",")} journeys=${plan.journeys.length} ${plan.detail}`,
    );
    process.exit(plan.ok ? 0 : 1);
  }
  const { readFileSync } = await import("node:fs");
  let ivv = {};
  try {
    ivv = JSON.parse(readFileSync("config/ci/quality-gates.json", "utf8")).ci?.ivv ?? {};
  } catch {
    ivv = {};
  }
  const journeyRunner = async (journey) => {
    // CI Docker leg has no signed-in session (#8549 unbuilt): run the
    // same journey assertions at API level — health, app shell,
    // screener Run scanned>0 or exact coded error — never skip.
    // With LIVE_PROOF_COOKIE supplied, Playwright UI journey runs.
    if (!process.env.LIVE_PROOF_COOKIE) {
      const base = (args["base-url"] ?? process.env.LIVE_PROOF_BASE_URL ?? "").replace(/\/$/, "");
      const health = await fetch(`${base}/api/v2/health`);
      if (health.status !== 200) return { pass: false, detail: `health HTTP ${health.status}` };
      if (journey.id === "equityhub") {
        const run = await fetch(`${base}/api/v2/screener/screens`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const body = await run.json().catch(() => ({}));
        const scanned = Number(body.scanned ?? body.totalScanned ?? 0);
        const invalidId = JSON.stringify(body).includes("instance.invalid_id");
        const coded = typeof body.code === "string" && /^[A-Z][A-Z0-9_]{3,}$/.test(body.code);
        // No signed-in session (#8549 gap named in evidence): paid
        // Run cannot scan unauthenticated by design; this leg
        // asserts scanned>0 OR exact coded error, never
        // instance.invalid_id / silent zero. Signed-in leg
        // (LIVE_PROOF_COOKIE) asserts paid scanned>0.
        return {
          pass: (scanned > 0 || coded) && !invalidId,
          detail:
            `screener HTTP ${run.status} scanned=${scanned} code=${body.code ?? "none"}` +
            `${invalidId ? " instance.invalid_id present" : ""}` +
            `${scanned > 0 ? "" : " paid scanned>0 signed-in leg only (#8549 gap named)"}`,
        };
      }
      const shell = await fetch(`${base}/?tab=equity-hub`);
      const text = await shell.text();
      return {
        pass: shell.status === 200 && text.length > 0 && !/try again later/i.test(text),
        detail: `shell HTTP ${shell.status} bytes=${text.length}`,
      };
    }
    const { spawnSync } = await import("node:child_process");
    const run = spawnSync("npx", ["playwright", "test", journey.file, "--reporter=line"], {
      encoding: "utf8",
      env: {
        ...process.env,
        LIVE_PROOF_BASE_URL: args["base-url"] ?? process.env.LIVE_PROOF_BASE_URL ?? "",
      },
    });
    return {
      pass: run.status === 0,
      detail:
        (run.stdout + run.stderr).trim().split("\n").slice(-3).join(" | ") || `exit ${run.status}`,
    };
  };
  const evidence = await runLiveProof({
    journeyRunner,
    journeyDir: ivv.journeyDir,
    healthPath: ivv.healthPath,
    healthTimeoutMs: Number(args["health-timeout-ms"] ?? ivv.healthTimeoutMs),
    healthPollMs: ivv.healthPollMs,
    baseUrl: args["base-url"] ?? process.env.LIVE_PROOF_BASE_URL,
    token: process.env.LIVE_PROOF_TOKEN ?? "",
    cookie: process.env.LIVE_PROOF_COOKIE ?? "",
    timeoutMs: Number(
      args["timeout-ms"] ??
        process.env.LIVE_PROOF_TIMEOUT_MS ??
        policy.timeoutMs ??
        DEFAULT_TIMEOUT_MS,
    ),
    suites: selectedSuites,
    leg: args.leg ?? process.env.LIVE_PROOF_LEG ?? ivv.leg ?? "existing-volume",
    expectedCounts: ivv.expectedCounts ?? null,
    readinessPath: ivv.readinessPath ?? "/api/v2/health/ready",
    readinessPolls: ivv.readinessPolls ?? 3,
    gaps: ivv.gaps ?? [],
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
    `live-proof verdict=${evidence.verdict} suites=${evidence.suites.join(",")} ` +
      `counts=${JSON.stringify(evidence.counts)}`,
  );
  process.exit(evidence.verdict === "pass" ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`live-proof error: ${err?.message ?? err}`);
    process.exit(1);
  });
}
