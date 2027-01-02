// Generates the mirrored OrgHub dashboard contract test from the active
// executive renderer. Source/generator proof: change the renderer or this
// generator, re-run, never hand-edit generated output.
// Retires tests/metrics-governance-scorecard.test.ts (manual census -1)
// with every prior test title and assertion preserved or strengthened.
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { buildOrgDashboardHtml as buildExecutiveDashboardHtml } from "./executive-render.mjs";
import * as prettier from "prettier";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const out = path.join(
  repoRoot,
  "tests/supra/supraops/component/org-dashboard.generated.contract.small.i2.test.ts",
);
const calibrationOut = path.join(
  repoRoot,
  "tests/supra/supraops/component/calibration-dashboard.generated.contract.small.i2.test.ts",
);
const calibrationRouteOut = path.join(
  repoRoot,
  "tests/supra/supraops/component/calibration-route.generated.contract.small.i2.test.ts",
);
const calibrationTestTemplate = String.raw`
/**
 * Issue #654: buildCalibrationFromTrackRecord — the #340 track record
 * mapped to the calibration dashboard shape.
 */
import { describe, it, expect } from "vitest";
import { buildCalibrationFromTrackRecord } from "../../../../src/services/calibrationReport";

const IDEA = (over: Record<string, unknown>) => ({
  thesis: "bullish",
  structure: "bull_put_spread",
  regime: "bull",
  evaluation: { directionCorrect: true, evaluatedAt: "2026-10-05T12:00:00.000Z" },
  ...over,
});

describe("Issue #654 — buildCalibrationFromTrackRecord", () => {
  it("buckets one evaluated set four ways, with hits and hit rates", () => {
    const report = buildCalibrationFromTrackRecord([
      IDEA({}),
      IDEA({ evaluation: { directionCorrect: false, evaluatedAt: "2026-10-06T12:00:00.000Z" } }),
      IDEA({ thesis: "bearish", structure: "bear_call_spread", regime: "bear" }),
    ]);
    expect(report.totalEvaluated).toBe(3);
    expect(report.pending).toBe(0);
    expect(report.overallHitRate).toBeCloseTo(2 / 3);
    expect(report.byThesis).toEqual([
      { thesis: "bearish", evaluated: 1, hits: 1, hitRate: 1 },
      { thesis: "bullish", evaluated: 2, hits: 1, hitRate: 0.5 },
    ]);
    expect(report.byStrategy).toEqual([
      { key: "bear_call_spread", evaluated: 1, hits: 1, hitRate: 1 },
      { key: "bull_put_spread", evaluated: 2, hits: 1, hitRate: 0.5 },
    ]);
    expect(report.byRegime).toEqual([
      { key: "bear", evaluated: 1, hits: 1, hitRate: 1 },
      { key: "bull", evaluated: 2, hits: 1, hitRate: 0.5 },
    ]);
    expect(report.byMonth).toEqual([
      { key: "2026-10", evaluated: 3, hits: 2, hitRate: 2 / 3 },
    ]);
  });

  it("unscored ideas are pending, never misses, and months sort chronologically", () => {
    const report = buildCalibrationFromTrackRecord([
      IDEA({ evaluation: null }),
      IDEA({ evaluation: { directionCorrect: null, evaluatedAt: "2026-09-01T12:00:00.000Z" } }),
      IDEA({ evaluation: { directionCorrect: true, evaluatedAt: "2026-10-01T12:00:00.000Z" } }),
      IDEA({ evaluation: { directionCorrect: false, evaluatedAt: "2026-09-15T12:00:00.000Z" } }),
    ]);
    expect(report.totalEvaluated).toBe(2);
    expect(report.pending).toBe(2);
    expect(report.overallHitRate).toBe(0.5);
    expect(report.byMonth.map((m) => m.key)).toEqual(["2026-09", "2026-10"]);
    expect(report.byThesis).toEqual([
      { thesis: "bullish", evaluated: 2, hits: 1, hitRate: 0.5 },
    ]);
  });

  it("low-sample flags use the shared threshold and empty input stays honest", () => {
    const report = buildCalibrationFromTrackRecord([
      IDEA({ thesis: "rare", evaluation: { directionCorrect: true, evaluatedAt: "2026-10-01T12:00:00.000Z" } }),
    ]);
    expect(report.lowSampleThreshold).toBe(20);
    expect(report.lowSampleTheses).toEqual(["rare"]);
    const empty = buildCalibrationFromTrackRecord([]);
    expect(empty.totalEvaluated).toBe(0);
    expect(empty.pending).toBe(0);
    expect(empty.overallHitRate).toBeNull();
    expect(empty.byThesis).toEqual([]);
    expect(empty.byMonth).toEqual([]);
  });
});
`;
const calibrationRouteTestTemplate = `
/**
 * Issue #654: GET /research/track-record/calibration.
 *
 * - Returns the calibration built from the caller's track record
 *   (per thesis / strategy / regime / month), via the same
 *   x-user-login → ResearchExecutor pattern as the track-record route.
 * - No agent binding → 503 business error, same as the sibling routes.
 * - A non-matching path returns null (the orchestrator keeps routing).
 */
import { describe, it, expect, vi } from "vitest";
import {
  handleScreenerResearchRoutes,
  type ScreenerResearchRouteDeps,
} from "../../../../src/server/routes/handlers/screenerResearch";
import { DatabaseORM } from "../../../../src/orm";
import { MockSqlStorage } from "../../../../tests/mock-sql";

function routeCtx(agent: unknown) {
  const orm = new DatabaseORM(new MockSqlStorage() as any);
  const ctx = {
    getScreenerDoors: vi.fn(() => null),
    getScreenerExecutionContext: vi.fn(async () => ({ userLogin: "alice" })),
    getResearchExecutor: vi.fn(() => agent),
    runResearchAndPublish: vi.fn(async () => ({ success: true })),
    getOrm: vi.fn(() => orm),
    readSettingRaw: vi.fn(() => null),
    writeSetting: vi.fn(),
    env: {},
  } as unknown as ScreenerResearchRouteDeps;
  return ctx;
}

function call(ctx: ScreenerResearchRouteDeps, path: string) {
  return handleScreenerResearchRoutes(
    undefined,
    undefined,
    ctx,
    new Request(\`https://agent.internal\${path}\`, {
      method: "GET",
      headers: { "x-user-login": "alice" },
    }),
    new URL(\`https://agent.internal\${path}\`),
    path,
    "s1",
  );
}

const TRACK = {
  ideas: [
    {
      thesis: "bullish",
      structure: "bull_put_spread",
      regime: "bull",
      evaluation: { directionCorrect: true, evaluatedAt: "2026-10-05T12:00:00.000Z" },
    },
    {
      thesis: "bullish",
      structure: "bull_put_spread",
      regime: "bull",
      evaluation: { directionCorrect: false, evaluatedAt: "2026-10-06T12:00:00.000Z" },
    },
    {
      thesis: "bearish",
      structure: "bear_call_spread",
      regime: "bear",
      evaluation: null,
    },
  ],
};

describe("Issue #654 — calibration route", () => {
  it("returns the calibration built from the track record", async () => {
    const ctx = routeCtx({ getTrackRecord: vi.fn(async () => TRACK) });
    const res = await call(ctx, "/research/track-record/calibration");
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = (await res!.json()) as any;
    expect(body.calibration.totalEvaluated).toBe(2);
    expect(body.calibration.pending).toBe(1);
    expect(body.calibration.overallHitRate).toBe(0.5);
    expect(body.calibration.byThesis).toEqual([
      { thesis: "bullish", evaluated: 2, hits: 1, hitRate: 0.5 },
    ]);
    expect(body.calibration.byStrategy).toEqual([
      { key: "bull_put_spread", evaluated: 2, hits: 1, hitRate: 0.5 },
    ]);
  });

  it("no agent binding → 503", async () => {
    const ctx = routeCtx(null);
    const res = await call(ctx, "/research/track-record/calibration");
    expect(res!.status).toBe(503);
  });

  it("a non-owned path returns null", async () => {
    const ctx = routeCtx({ getTrackRecord: vi.fn(async () => TRACK) });
    const res = await call(ctx, "/research/track-record/calibration/extra");
    expect(res).toBeNull();
  });
});
`;
const contractHtml = buildExecutiveDashboardHtml({
  windowStart: "2026-12-01",
  windowEnd: "2026-12-31",
});
const ids = [...contractHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const hrefs = [...new Set([...contractHtml.matchAll(/href="(#[^"]+)"/g)].map((m) => m[1]))];
const headings = [...contractHtml.matchAll(/<h2[^>]*>(.*?)<\/h2>/gs)].map((m) =>
  m[1]
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim(),
);
const content = `/**
 * @generated by scripts/metrics/scorecard/generate-dashboard-test.mjs
 * from the active executive renderer in scripts/metrics/scorecard/executive-render.mjs.
 * Retires tests/metrics-governance-scorecard.test.ts; prior titles and
 * assertions preserved, dashboard/collect/workflow parity added.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  REQUIRED_CHECKS,
  SCORECARD_FRAMEWORKS,
  SCORECARD_MEASURES,
  buildExecutiveChartOptions,
  buildExecutiveDashboardModel,
  buildOrgDashboardHtml,
  buildOrgDashboardSnapshot,
  buildScorecard,
  buildScorecardHtml,
  buildScorecardIndex,
  classifyCheckRuns,
  collectDashboard,
  collectBacklog,
  collectGapInventory,
  collectRegisteredMeasures,
  escapeHtml,
  firstPassForCommits,
  hasJourney,
  medianHours,
  parseLedger,
  usesTemplate,
  validateMeasureRegistry,
} from "../../../../scripts/metrics/scorecard/governance-scorecard.mjs";

const TEMPLATE_IDS = ${JSON.stringify(ids, null, 2)};
const TEMPLATE_HEADINGS = ${JSON.stringify(headings, null, 2)};
const TEMPLATE_HREFS = ${JSON.stringify(hrefs, null, 2)};
const run = (name: string, conclusion: string, status = "completed") => ({
  name,
  conclusion,
  status,
  created_at: "2026-10-27T00:00:00Z",
  updated_at: "2026-10-27T00:00:00Z",
});
const allSuccess = () => REQUIRED_CHECKS.map((n) => run(n, "success"));

describe("classifyCheckRuns", () => {
  it("passes when every required check succeeded", () => {
    expect(classifyCheckRuns(allSuccess())).toBe("pass");
  });
  it("fails when any required check failed", () => {
    const runs = allSuccess();
    runs[1] = run(runs[1].name, "failure");
    expect(classifyCheckRuns(runs)).toBe("fail");
  });
  it("treats timed_out as a failure", () => {
    const runs = allSuccess();
    runs[0] = run(runs[0].name, "timed_out");
    expect(classifyCheckRuns(runs)).toBe("fail");
  });
  it("treats all-cancelled as cancelled-only, never a failure", () => {
    expect(classifyCheckRuns(REQUIRED_CHECKS.map((n) => run(n, "cancelled")))).toBe("cancelled-only");
  });
  it("treats a success/cancelled mix with no failure as cancelled-only (superseded attempt)", () => {
    const runs = allSuccess();
    runs[2] = run(runs[2].name, "cancelled");
    expect(classifyCheckRuns(runs)).toBe("cancelled-only");
  });
  it("is incomplete when a required check is missing or still running", () => {
    expect(classifyCheckRuns(allSuccess().slice(0, 3))).toBe("incomplete");
    const runs = allSuccess();
    runs[0] = run(runs[0].name, "success", "in_progress");
    expect(classifyCheckRuns(runs)).toBe("incomplete");
  });
  it("deduplicates by check name, latest run wins (re-run leaves cancelled + success)", () => {
    const runs = allSuccess();
    runs.push({ ...run("Policy Gate", "cancelled"), created_at: "2026-10-27T00:00:00Z", updated_at: "2026-10-27T00:00:00Z" });
    const older = { ...run("Policy Gate", "success"), created_at: "2026-10-26T00:00:00Z", updated_at: "2026-10-26T00:00:00Z" };
    expect(classifyCheckRuns([older, ...runs])).toBe("cancelled-only");
  });
});

describe("firstPassForCommits", () => {
  it("skips cancelled-only heads and takes the first decisive verdict", () => {
    expect(firstPassForCommits([
      { sha: "a", runs: REQUIRED_CHECKS.map((n) => run(n, "cancelled")) },
      { sha: "b", runs: allSuccess() },
    ])).toBe("pass");
    expect(firstPassForCommits([
      { sha: "a", runs: allSuccess() },
      { sha: "b", runs: REQUIRED_CHECKS.map((n) => run(n, "failure")) },
    ])).toBe("pass");
  });
  it("is unknown when no commit is decisive", () => {
    expect(firstPassForCommits([
      { sha: "a", runs: REQUIRED_CHECKS.map((n) => run(n, "cancelled")) },
      { sha: "b", runs: allSuccess().slice(0, 2) },
    ])).toBe("unknown");
  });
});

describe("parseLedger", () => {
  it("matches the Follow-ups ledger marker case-insensitively and handles empty bodies", () => {
    expect(parseLedger("## Follow-ups ledger\\n- item")).toBe(true);
    expect(parseLedger("follow-ups LEDGER: none")).toBe(true);
    expect(parseLedger("nothing here")).toBe(false);
    expect(parseLedger(null)).toBe(false);
  });
});

describe("buildScorecard", () => {
  it("reports counts, both rates, and lists failures and unledgered issues", () => {
    const md = buildScorecard({
      windowStart: "2026-09-27", windowEnd: "2026-10-27",
      prs: [
        { number: 1, title: "good", url: "https://example.test/1", firstPass: "pass" },
        { number: 2, title: "bad", url: "https://example.test/2", firstPass: "fail" },
        { number: 3, title: "mystery", url: "https://example.test/3", firstPass: "unknown" },
      ],
      issues: [
        { number: 10, title: "with ledger", url: "https://example.test/10", ledger: true, labels: ["bug"] },
        { number: 11, title: "no ledger", url: "https://example.test/11", ledger: false, labels: ["ent-arch"] },
      ],
      openIssues: [{ number: 20, labels: ["bug"] }], truncated: [],
    });
    expect(md).toContain("<!-- governance-scorecard -->");
    expect(md).toContain("Merged PRs: 3 (first-pass pass 1, fail 1, unknown 1)");
    expect(md).toContain("33.3% of all PRs; 50.0% of decisive PRs");
    expect(md).toContain("https://example.test/2");
    expect(md).toContain("https://example.test/3");
    expect(md).toContain("with a Follow-ups ledger: 1 (50.0%)");
    expect(md).toContain("https://example.test/11");
    expect(md).toContain("bug 1");
    expect(md).toContain("ent-arch 1");
  });
  it("renders the four COBIT perspectives and reports uncollected metrics as gaps, not zeros", () => {
    const md = buildScorecard({
      windowStart: "2026-09-27", windowEnd: "2026-10-27",
      prs: [{ number: 1, title: "good", url: "https://example.test/1", firstPass: "pass" }],
      issues: [], openIssues: [], truncated: [],
    });
    expect(md).toContain("## Financial");
    expect(md).toContain("## Customer");
    expect(md).toContain("## Internal process");
    expect(md).toContain("## Learning");
    expect(md).toContain("CI minutes in window: not recorded.");
    expect(md).toContain("Post-merge red rate: not recorded.");
    expect(md).toContain("ADRs added in window: not recorded.");
    expect(md).toContain("Template adoption: not recorded.");
    expect(md).toContain("User-journey coverage: not recorded.");
    expect(md).toContain("Paid-service costs: not recorded");
  });
  it("renders provided balanced metrics and the median time-to-merge", () => {
    const md = buildScorecard({
      windowStart: "2026-09-27", windowEnd: "2026-10-27",
      prs: [
        { number: 1, title: "a", url: "https://example.test/1", firstPass: "pass", created_at: "2026-10-01T00:00:00Z", merged_at: "2026-10-01T10:00:00Z" },
        { number: 2, title: "b", url: "https://example.test/2", firstPass: "pass", created_at: "2026-10-02T00:00:00Z", merged_at: "2026-10-03T00:00:00Z" },
      ],
      issues: [], openIssues: [], truncated: [], ciMinutes: 1234,
      postMerge: { total: 20, red: 1 }, adrCommits: 2,
      templateAdoption: { adopted: 1, total: 2 }, journeyCoverage: { withJourney: 0, total: 0 },
    });
    expect(md).toContain("CI minutes in window: 1234");
    expect(md).toContain("Post-merge red rate: 1 of 20 decisive main heads red (5.0%)");
    expect(md).toContain("ADRs added in window: 2 commits");
    expect(md).toContain("Template adoption: 1 of 2 merged PRs use the v2 template shape (50.0%)");
    expect(md).toContain("Time-to-merge: median 17 hours");
  });
});

describe("balanced helpers", () => {
  it("medianHours handles odd, even, and empty inputs", () => {
    expect(medianHours([10, 20, 30])).toBe(20);
    expect(medianHours([10, 20])).toBe(15);
    expect(medianHours([])).toBe(null);
    expect(medianHours([5])).toBe(5);
  });
  it("usesTemplate and hasJourney require their markers and sections", () => {
    expect(usesTemplate("## Agent\\n#x\\n## Linked issue\\nQunsultant/cfagent#1")).toBe(true);
    expect(usesTemplate("## Agent\\n#x")).toBe(false);
    expect(usesTemplate(null)).toBe(false);
    expect(hasJourney("## User journey\\nAs a user I want X")).toBe(true);
    expect(hasJourney("## User journey\\n")).toBe(false);
    expect(hasJourney("no journey here")).toBe(false);
  });
  it("escapeHtml escapes markup in titles and urls", () => {
    expect(escapeHtml('<script>"x"</script>')).toBe("&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
  });
});

describe("buildScorecardHtml", () => {
  it("renders perspectives as HTML and escapes malicious titles", () => {
    const input = {
      windowStart: "2026-11-28", windowEnd: "2026-12-28",
      prs: [{ number: 1, title: "<script>alert(1)</script>", url: "https://example.test/1", firstPass: "fail" }],
      issues: [], openIssues: [], truncated: [],
      dashboard: {
        asOf: "2026-12-28",
        history: [{ file: "org-dashboard-2026-12-28.html", json: "org-dashboard-2026-12-28.json", date: "2026-12-28" }],
      },
    };
    const html = buildOrgDashboardHtml(input);
    expect(buildScorecardHtml(input)).toBe(html);
    for (const id of TEMPLATE_IDS) expect(html).toContain('id="' + id + '"');
    for (const heading of TEMPLATE_HEADINGS) {
      const text = heading.replace(/^\\d+[A-Z]?\\s*/, "").replace(/^⌂\\s*/, "");
      if (text) expect(html.replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ")).toContain(text.split(" — ")[0]);
    }
    for (const anchor of TEMPLATE_HREFS) expect(html).toContain('href="' + anchor + '"');
    expect(html).toContain("OrgHub Operational Excellence Dashboard");
    expect(html).toContain('<script src="./echarts.min.js"></script>');
    expect(html).toContain("window.echarts.init");
    expect(html).toContain("accessible fallback");
    expect(html).toContain("not recorded");
    const evidenceHtml = buildOrgDashboardHtml({
      dashboard: {
        measures: [
          {
            id: "delivery.capability-attributed-prs",
            evidence: [{ capability: "SupraOps", count: 1 }],
          },
        ],
      },
    });
    expect(evidenceHtml).toContain(
      "[{&quot;capability&quot;:&quot;SupraOps&quot;,&quot;count&quot;:1}]",
    );
    expect(evidenceHtml).not.toContain("[object Object]");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("McKinsey");
    expect(html).not.toContain("BCG");
    expect(html).not.toContain("Deloitte");
    const snapshot = buildOrgDashboardSnapshot(input);
    expect(snapshot.schema).toBe("orghub-scorecard/2");
    expect(snapshot.verdict.value).toBe("not recorded");
    expect(snapshot.goalsDistance.find((measure) => measure.id === "capability.residency-conformance"))
      .toMatchObject({ target: 100, goalState: "not recorded", distance: null });
    const chartOptions = buildExecutiveChartOptions(snapshot);
    expect(Object.keys(chartOptions)).toEqual([
      "verdict",
      "goals-distance",
      "gaps",
      "per-capability",
      "capability-delivery",
      "delivery",
      "backlog",
      "framework",
      "trend",
      "provenance",
    ]);
    for (const option of Object.values(chartOptions)) expect(option.series.length).toBeGreaterThan(0);
    const indexHtml = buildScorecardIndex({
      history: input.dashboard.history,
      windowStart: input.windowStart, windowEnd: input.windowEnd,
      generatedAt: "2026-12-28T12:00:00Z",
    });
    expect(indexHtml).toContain('href="org-dashboard-2026-12-28.html"');
    expect(indexHtml).toContain('href="org-dashboard-2026-12-28.json"');
    expect(indexHtml).toContain('href="org-dashboard.html"');
    expect(indexHtml).toContain("OrgHub dashboard archive");
    expect(indexHtml).toContain("2026-11-28");
    expect(indexHtml).toContain("2026-12-28");
    const root = mkdtempSync(join(tmpdir(), "org-dashboard-"));
    for (const dir of ["docs/architecture/foundations/terminology", "docs/supra", "docs/architecture/survey", "docs/architecture/adr", "src/supra/example/doors", "src/nlq", "tests"]) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    writeFileSync(join(root, "docs/live.md"), "door NLQ D1 Workers wrangler merge window manual pin");
    writeFileSync(join(root, "docs/architecture/survey/old.md"), "door door NLQ");
    writeFileSync(join(root, "docs/architecture/adr/old.md"), "door NLQ");
    writeFileSync(join(root, "docs/architecture/foundations/terminology/README.md"), "**98 canonical terms**");
    writeFileSync(join(root, "docs/supra/suprahub.md"), [
      "Ownable capability count: 35.",
      "| OrgHub | CEO | Organization | SupraRef | — |",
      "| [OpsHub](hubs/opshub.md) | COO | Operations | SupraDoc, SupraPub | — |",
      "| TekHub | CTO | Technology | SupraOps, SupraKit | — |",
      "| [GRCHub](hubs/grchub.md) | CLO | Governance | SupraPre, SupraAud, SupraIVV | — |",
      "| SecHub | CISO | Security | SupraSec, SupraWho | — |",
    ].join("\\n"));
    writeFileSync(join(root, "src/supra/example/doors/a.ts"), "door NLQ defineDoor");
    writeFileSync(join(root, "src/nlq/b.ts"), "nlq");
    writeFileSync(join(root, "tests/a.test.ts"), "door NLQ");
    const collected = collectDashboard({
      repoRoot: root, asOf: "2026-12-28",
      openPrs: [{ number: 8027, labels: [{ name: "lane:clo-arsi" }] }, { number: 1, labels: [] }],
    });
    expect(collected.estate.docs).toBe(5);
    expect(collected.deprecated[0]).toMatchObject({ docs: 1, src: 1, tests: 1 });
    expect(collected.deprecated[1]).toMatchObject({ docs: 1, src: 2, tests: 1 });
    expect(collected.doorArtifacts).toEqual({ files: 1, directories: 1 });
    expect(collected.nlqArtifacts.files).toBe(1);
    expect(collected.nlqArtifacts.directories).toBe(1);
    expect(collected.deprecated.find((d) => d.term === "merge window")).toMatchObject({ docs: 1, src: 0, tests: 0 });
    expect(collected.deprecated.find((d) => d.term === "grandfathered").pattern).toContain("grandfather");
    expect(collected.canonicalTerms).toBe(98);
    expect(collected.openPrsFleet).toBe(2);
    expect(collected.openPrsCloNumbers).toEqual([8027]);
    expect(collected.capabilities).toContainEqual(["SupraDoc", "OpsHub", "COO — TekHub stewards runtime"]);
    expect(collected.capabilities).toContainEqual(["SupraIVV", "GRCHub", "CLO"]);
    expect(collected.capabilities).toContainEqual(["SupraWho", "SecHub", "CISO"]);
    expect(collected.capabilities).toContainEqual(["SupraRef", "OrgHub", "CEO"]);
    expect(collected.capabilities.map((c) => c[0])).toContain("SupraOps");
    expect(collected.capabilities.map((c) => c[0])).toContain("SupraKit");
    const workflow = readFileSync(join(process.cwd(), ".github/workflows/cobit-scorecard.yml"), "utf8");
    expect(workflow).toContain("scripts/metrics/scorecard/governance-scorecard.mjs");
    expect(workflow).toContain("--html-dir docs/operations/artifacts/workflow-output-archive");
    expect(workflow).toContain('branch="ci/org-dashboard-archive-');
    expect(workflow).toContain("path: docs/operations/artifacts/workflow-output-archive");
  });
});

describe("measure registry and goals", () => {
  it("validates registered measures and rejects malformed targets and duplicate IDs", () => {
    expect(validateMeasureRegistry(SCORECARD_MEASURES)).toBe(true);
    expect(() =>
      validateMeasureRegistry([SCORECARD_MEASURES[0], { ...SCORECARD_MEASURES[0] }]),
    ).toThrow(/Duplicate measure id/);
    expect(() =>
      validateMeasureRegistry([
        {
          ...SCORECARD_MEASURES[0],
          unit: "percent",
          target: 101,
          targetSource: "test source",
        },
      ]),
    ).toThrow(/between 0 and 100/);
    expect(() =>
      validateMeasureRegistry([
        { ...SCORECARD_MEASURES[0], target: 1, targetSource: null },
      ]),
    ).toThrow(/needs targetSource/);
  });

  it("keeps goals-distance and the verdict unrecorded when current readings or targets are absent", () => {
    const readings = collectRegisteredMeasures({
      asOf: "2026-12-31T00:00:00Z",
      prs: null,
      dashboard: {},
    });
    const model = buildExecutiveDashboardModel({ dashboard: { measures: readings } });
    expect(model.verdict.value).toBe("not recorded");
    expect(model.goalsDistance.every((measure) => measure.goalState === "not recorded")).toBe(true);
    expect(model.goalsDistance.find((measure) => measure.id === "delivery.merged-prs"))
      .toMatchObject({ target: null, distance: null, goalState: "not recorded" });
  });
});

describe("framework coverage", () => {
  it("counts only registered references against the full objective catalogues", () => {
    const model = buildExecutiveDashboardModel();
    const cobit = model.framework.find((row) => row.framework === "COBIT");
    const bsc = model.framework.find((row) => row.framework === "BSC");
    expect(SCORECARD_FRAMEWORKS.COBIT.references).toHaveLength(40);
    expect(cobit).toMatchObject({
      objectiveTotal: 40,
      mappedReferences: 3,
      coverage: 7.5,
    });
    expect(cobit.unclassifiedReferences).toContain("BAI");
    expect(bsc).toMatchObject({
      objectiveTotal: 4,
      mappedReferences: 4,
      coverage: 100,
    });
    expect(buildExecutiveChartOptions(model).framework.series[0].data).toEqual(
      model.framework.map((row) => row.coverage),
    );
  });
});

describe("scorecard collectors", () => {
  it("reports absent local evidence as not recorded with source reasons", () => {
    const root = mkdtempSync(join(tmpdir(), "scorecard-absent-"));
    const dashboard = collectDashboard({ repoRoot: root });
    expect(dashboard.residency).toMatchObject({
      sourceAvailable: false,
      conformance: null,
      reason: expect.stringContaining("no complete machine-readable"),
    });
    expect(dashboard.deprecation).toMatchObject({
      sourceAvailable: false,
      codeReferences: null,
    });
    expect(dashboard.generation.generatedArtifactFiles).toBe(null);
    expect(dashboard.gateway.handBuiltSurfaceFiles).toBe(null);
    expect(dashboard.gapInventory.find((gap) => gap.category === "Generation"))
      .toMatchObject({ value: null, evidence: expect.stringContaining("not recorded") });
    expect(dashboard.gapInventory.find((gap) => gap.category === "Gateway"))
      .toMatchObject({ value: null, evidence: "not recorded" });
    expect(dashboard.gapInventory.find((gap) => gap.category === "Convergence"))
      .toMatchObject({ value: null, evidence: "not recorded" });
  });

  it("collects available residency, deprecation, generation, gateway, and delivery evidence", () => {
    const root = mkdtempSync(join(tmpdir(), "scorecard-present-"));
    for (const dir of [
      "docs/supra",
      "src/supra/supraref/definitions",
      "src/supra/suprareg",
      "src/supra/supravia/gateway",
      "src/supra/example/doors",
      "scripts/generate/operations",
      "tests",
    ]) {
      mkdirSync(join(root, dir), { recursive: true });
    }
    writeFileSync(
      join(root, "docs/supra/suprahub.md"),
      [
        "Ownable capability count: 35.",
        "| OrgHub | CEO | Organization | SupraRef | — |",
      ].join("\\n"),
    );
    writeFileSync(join(root, "src/supra/supraref/index.ts"), "export const ref = true;\\n");
    writeFileSync(
      join(root, "src/supra/supraref/definitions/scorecard.json"),
      "{}\\n",
    );
    writeFileSync(
      join(root, "src/supra/suprareg/operations.generated.ts"),
      "export const generated = true;\\n",
    );
    writeFileSync(
      join(root, "src/supra/supravia/gateway/defineOperation.ts"),
      "export const gateway = true;\\n",
    );
    writeFileSync(
      join(root, "src/supra/example/doors/manual.ts"),
      "export const legacySurface = true;\\n",
    );
    writeFileSync(
      join(root, "scripts/generate/operations/generate-operations.mjs"),
      "export const generator = true;\\n",
    );
    writeFileSync(join(root, "tests/example.test.ts"), "export const test = true;\\n");
    const openPrs = [
      { number: 2, title: "SupraRef docs", body: "", created_at: "2026-12-30T00:00:00Z" },
    ];
    const mergedPrs = [
      { number: 1, title: "SupraRef capability", body: "", merged_at: "2026-12-12T00:00:00Z" },
    ];
    const dashboard = collectDashboard({
      repoRoot: root,
      openPrs,
      openIssues: [],
      mergedPrs,
      asOf: "2026-12-31",
    });
    expect(dashboard.residency.capabilities[0]).toMatchObject({
      name: "SupraRef",
      residentSourceFiles: 2,
      ownedFiles: null,
      conformance: null,
    });
    expect(dashboard.deprecation).toMatchObject({
      sourceAvailable: true,
      codeReferences: 0,
    });
    expect(dashboard.generation).toMatchObject({
      generatorPresent: true,
      cataloguePresent: true,
      generatedArtifactFiles: 1,
      definitionFiles: 1,
      coverage: null,
    });
    expect(dashboard.gateway).toMatchObject({
      gatewayPresent: true,
      cataloguePresent: true,
      handBuiltSurfaceFiles: 1,
      operationCoverage: null,
    });
    expect(dashboard.capabilityScorecard[0]).toMatchObject({
      maturity: "not recorded",
      goals: "not recorded",
      mergedPullRequests: 1,
      openPullRequests: 1,
    });
    const attributed = collectRegisteredMeasures({
      asOf: "2026-12-31T00:00:00Z",
      prs: mergedPrs,
      dashboard,
    }).find((measure) => measure.id === "delivery.capability-attributed-prs");
    expect(attributed.value).toBe(2);
  });

  it("collects backlog age, flow, and blocked records but leaves absent or incomplete sources unknown", () => {
    const backlog = collectBacklog(
      [{ number: 1, created_at: "2026-12-30T00:00:00Z", labels: ["blocked"] }],
      [{ number: 2, created_at: "2026-11-01T00:00:00Z", labels: [] }],
      "2026-12-31T00:00:00Z",
      { complete: true, inflow: 3, outflow: 2 },
    );
    expect(backlog).toMatchObject({
      openIssues: 1,
      openPullRequests: 1,
      total: 2,
      ageBands: { "0-6 days": 1, "7-30 days": 0, "31+ days": 1 },
      blocked: 1,
      inflow: 3,
      outflow: 2,
    });
    expect(collectBacklog(null, null).total).toBe(null);
    expect(collectBacklog([], [], "2026-12-31", null, false)).toMatchObject({
      total: null,
      ageBands: null,
      blocked: null,
    });
  });
});

describe("scorecard snapshot workflow contract", () => {
  it("creates born-draft lane-only snapshot PRs without auto-merge enrollment", () => {
    const workflow = readFileSync(join(process.cwd(), ".github/workflows/cobit-scorecard.yml"), "utf8");
    const createPr = workflow.match(/gh pr create[^\\n]*/)?.[0] ?? "";
    expect(createPr).toContain("--draft");
    expect(createPr).toContain("--label lane:clo-arsi");
    expect(createPr.match(/--label /g)).toHaveLength(1);
    expect(createPr).not.toContain("--label auto-merge");
    expect(workflow).toContain("no auto-merge label or enrollment");
    expect(workflow).toContain("Current duty-roster reviewer exact-head PASS before ready/enroll");
    expect(workflow).not.toContain("CEO exact-head PASS");
    expect(workflow).not.toContain("COO exact-head PASS");
    expect(workflow).not.toContain("gh pr merge --auto");
    expect(workflow).not.toContain("gh pr ready");
    expect(workflow).toContain("- [ ] PR CI green on head");
    expect(workflow).toContain("- [ ] Current duty-roster reviewer exact-head PASS");
    expect(workflow).not.toContain("- [x] PR CI green on head");
    expect(workflow).not.toContain("- [x] Current duty-roster reviewer exact-head PASS");
    expect(workflow).toContain("actions/setup-node@");
    expect(workflow).toContain("npm ci --ignore-scripts --no-audit --no-fund");
    expect(workflow.indexOf("npm ci")).toBeLessThan(workflow.indexOf("node scripts/metrics/scorecard/governance-scorecard.mjs"));
    const landAdd = workflow.split("\\n").find((line) => line.includes("git add -f")) ?? "";
    expect(landAdd).toContain("index.html");
    expect(landAdd).toContain("echarts.min.js");
    expect(landAdd).toContain("changelog_path");
    expect(workflow).toContain("Scope definition");
    expect(workflow).toContain("Scope-Capability: supraops");
    expect(workflow).toContain("Owning capability: supraops");
    expect(workflow).not.toContain("Owning capability: SupraOps");
  });
});
describe("buildScorecardIndex", () => {
  it("lists dated scorecards newest-first and links the latest", () => {
    const indexHtml = buildScorecardIndex({
      history: [
        { file: "org-dashboard-2026-11-28.html", json: "org-dashboard-2026-11-28.json", date: "2026-11-28" },
        { file: "org-dashboard-2026-12-28.html", json: "org-dashboard-2026-12-28.json", date: "2026-12-28" },
      ],
      windowStart: "2026-11-28", windowEnd: "2026-12-28",
    });
    expect(indexHtml.indexOf('href="org-dashboard-2026-12-28.html"')).toBeLessThan(indexHtml.indexOf('href="org-dashboard-2026-11-28.html"'));
    expect(indexHtml).toContain('href="org-dashboard.html"');
    expect(indexHtml).toContain('href="org-dashboard-2026-12-28.json"');
  });
});
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
  out,
  await prettier.format(content, {
    parser: "typescript",
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    printWidth: 100,
  }),
);
fs.writeFileSync(
  calibrationOut,
  await prettier.format(
    `/** @generated by scripts/metrics/scorecard/generate-dashboard-test.mjs */\n${calibrationTestTemplate}`,
    {
      parser: "typescript",
      semi: true,
      singleQuote: false,
      trailingComma: "all",
      printWidth: 100,
    },
  ),
);
fs.writeFileSync(
  calibrationRouteOut,
  await prettier.format(
    `/** @generated by scripts/metrics/scorecard/generate-dashboard-test.mjs */\n${calibrationRouteTestTemplate}`,
    {
      parser: "typescript",
      semi: true,
      singleQuote: false,
      trailingComma: "all",
      printWidth: 100,
    },
  ),
);
console.error(
  `Wrote ${path.relative(repoRoot, out)} (${ids.length} ids, ${headings.length} headings) and ${path.relative(repoRoot, calibrationOut)} and ${path.relative(repoRoot, calibrationRouteOut)}.`,
);
