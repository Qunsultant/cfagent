// @vitest-environment node
/**
 * Issue #8614 — automated Docker live proof harness.
 * Generated surfaces only: counts are read from the running system,
 * advertised catalogue is compared with MCP protocol listing, and a
 * missing credential fails closed instead of skipping.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs harness, no type declarations
import {
  formatFailureIssue,
  runLiveProof,
} from "../../../../scripts/ci/deploy/live-proof.mjs";

function fakeFetch(catalogTools: string[], callableTools: string[]) {
  return async (url: string, init: { method?: string; body?: string } = {}) => {
    const path = new URL(url).pathname;
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    if (path === "/") return new Response("<html>app</html>", { status: 200 });
    if (path === "/api/v2/docs")
      return new Response("<html>scalar</html>", { status: 200 });
    if (path === "/api/v2/openapi.json") {
      return json({
        paths: { "/api/v2/mcp/catalog": { get: {} } },
        components: { securitySchemes: { cookieAuth: {}, bearerAuth: {} } },
      });
    }
    if (path === "/api/v2/mcp/catalog") {
      return json({
        tools: catalogTools.map((name) => ({ name })),
        resources: [{ uri: "supra://one" }],
        prompts: [{ name: "prompt-one" }],
      });
    }
    if (path === "/mcp/v2") {
      const method = JSON.parse(init.body ?? "{}").method;
      if (method === "tools/list")
        return json({
          result: { tools: callableTools.map((name) => ({ name })) },
        });
      if (method === "resources/list")
        return json({ result: { resources: [{ uri: "supra://one" }] } });
      if (method === "prompts/list")
        return json({ result: { prompts: [{ name: "prompt-one" }] } });
    }
    return json({ error: "not found" }, 404);
  };
}

describe("IVV live proof harness (#8614)", () => {
  it("passes when advertised catalogue equals callable MCP listing", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a", "b"], ["b", "a"]),
      token: "test-token",
      suites: ["api", "mcp", "ux"],
    });
    expect(evidence.verdict).toBe("pass");
    expect(evidence.counts).toMatchObject({
      tools: 2,
      callableTools: 2,
      resources: 1,
      prompts: 1,
    });
    expect(evidence.checks.every((c: { pass: boolean }) => c.pass)).toBe(true);
  });

  it("fails named when catalogue advertises an uncallable tool, and formats the failure issue", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a", "ghost"], ["a"]),
      token: "test-token",
      suites: ["api", "mcp", "ux"],
    });
    expect(evidence.verdict).toBe("fail");
    const issue = formatFailureIssue(evidence);
    expect(issue).toContain("catalogue advertised == callable");
    expect(issue).toContain("close only on a passing verdict");
  });

  it("runs only the selected suite and records the selection (#8744)", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a"], ["a"]),
      token: "test-token",
      suites: ["mcp"],
    });
    expect(evidence.verdict).toBe("pass");
    expect(evidence.suites).toEqual(["mcp"]);
    expect(evidence.checks.length).toBeGreaterThan(0);
    expect(
      evidence.checks.every((c: { suite: string }) => c.suite === "mcp"),
    ).toBe(true);
  });

  it("fails closed on unknown or empty suite selection (#8744)", async () => {
    for (const suites of [["nope"], []]) {
      const evidence = await runLiveProof({
        baseUrl: "http://localhost:8787",
        fetchImpl: fakeFetch(["a"], ["a"]),
        token: "test-token",
        suites,
      });
      expect(evidence.verdict).toBe("fail");
      expect(evidence.checks).toHaveLength(1);
      expect(evidence.checks[0]).toMatchObject({
        suite: "selection",
        pass: false,
      });
    }
  });

  it("fails closed without a credential instead of skipping the catalogue", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: fakeFetch(["a"], ["a"]),
      suites: ["api", "mcp", "ux"],
    });
    expect(evidence.verdict).toBe("fail");
    expect(evidence.checks.at(-1)).toMatchObject({
      pass: false,
      actual: "no credential supplied",
    });
  });
});

// Generated-equivalence successor: flat manual test retired into
// this mirrored generated suite, titles preserved (#8643 check (r)).
const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "../../../..", relativePath), "utf8");

const gitops = read("docs/agents/gitops.md") + read("docs/supra/supraops.md");
const issueTemplates = [
  ".github/ISSUE_TEMPLATE/task.md",
  ".github/ISSUE_TEMPLATE/task.yml",
  ".github/ISSUE_TEMPLATE/bug_report.md",
  ".github/ISSUE_TEMPLATE/enterprise_architecture.md",
].map(read);
const prTemplates = [
  ".github/pull_request_template.md",
  ".github/PULL_REQUEST_TEMPLATE/docs.md",
  ".github/PULL_REQUEST_TEMPLATE/hotfix.md",
].map(read);

// The two live task templates (task.yml is the form, task.md the markdown
// template) carry the runtime filing sections; gitops §5 keeps them in sync.
const liveTaskTemplates = [
  ".github/ISSUE_TEMPLATE/task.md",
  ".github/ISSUE_TEMPLATE/task.yml",
].map(read);

// The five runtime filing sections (#7065): each must appear verbatim in
// gitops and in both live task templates.
const runtimeFilingSections = [
  "SupraStack capabilities used at runtime",
  "SupraStack capabilities NOT used at runtime",
  "Workflows changed",
  "default R2 always",
  "Live-verification plan",
];

const titleGrammar =
  "[SupraHub: <SupraStack capability>][Product: <product>][Feature: <feature>] <Build|Optimize|Retire>";

describe("gitops SupraHub title governance (#7017)", () => {
  it("states the title grammar and body mirror in gitops", () => {
    expect(gitops).toContain(titleGrammar);
    expect(gitops).toContain("SupraHub capability:");
    expect(gitops).toContain("Product:");
    expect(gitops).toContain("Feature:");
    expect(gitops).toContain("Verb:");
    expect(gitops).toContain("docs/supra/supralab.md");
    expect(gitops).toContain("SupraReg");
  });

  it("requires use-case, user-journey, and capability verbs", () => {
    expect(gitops).toContain("Use-case:");
    expect(gitops).toContain("User-journey:");
    expect(gitops).toContain(
      "SupraStack capabilities for this use-case and user-journey",
    );
    expect(gitops).toContain("built/optimized/retired");
  });

  it("requires systematic, systemic, platform-wide, full-stack delivery with no loose ends", () => {
    expect(gitops).toContain(
      "systematic, systemic, platform-wide, full-stack, and with no loose ends",
    );
    expect(gitops).toContain(
      "defined and implemented once and only once and reused without duplication",
    );
    expect(gitops).toContain("Surface checklist");
    expect(gitops).toContain("Systemic check");
    expect(gitops).toContain("Loose-ends register");
    expect(gitops).toContain("Full-stack proof");
  });

  it("blocks §15 PASS while loose ends lack filed sub-issues", () => {
    expect(gitops).toContain(
      "§15 cannot be posted as PASS while any out-of-scope item lacks a filed sub-issue link",
    );
    expect(gitops).toContain("Use-case and user-journey capability actuals");
    expect(gitops).toContain("Loose-ends register actuals");
  });

  it("requires non-cloud-browser live verification where a live surface exists", () => {
    expect(gitops).toContain("non-cloud browser");
    expect(gitops).toContain("expected-versus-actual counts");
    expect(gitops).toContain(
      "cloud-browser or unit-only verification does not satisfy",
    );
  });

  it("keeps every issue template synchronized with the required fields", () => {
    for (const template of issueTemplates) {
      expect(template).toContain(titleGrammar);
      expect(template).toContain("SupraHub capability:");
      expect(template).toContain("Product:");
      expect(template).toContain("Feature:");
      expect(template).toContain("Verb:");
      expect(template).toContain("Use-case:");
      expect(template).toContain("User-journey:");
      expect(template).toContain(
        "SupraStack capabilities for this use-case and user-journey",
      );
      expect(template).toContain("Surface checklist");
      expect(template).toContain("Systemic check");
      expect(template).toContain("Loose-ends register");
      expect(template).toContain(
        "Use-case and user-journey capability actuals",
      );
    }
  });

  it("keeps every PR template synchronized with the required fields", () => {
    for (const template of prTemplates) {
      expect(template).toContain("SupraHub capability:");
      expect(template).toContain("Product:");
      expect(template).toContain("Feature:");
      expect(template).toContain("Verb:");
      expect(template).toContain("Use-case:");
      expect(template).toContain("User-journey:");
      expect(template).toContain("Surface checklist");
      expect(template).toContain("Systemic check");
      expect(template).toContain("Loose-ends register");
      expect(template).toContain("non-cloud browser");
    }
  });

  it("requires the five runtime filing answers in gitops (#7065)", () => {
    for (const section of runtimeFilingSections) {
      expect(gitops).toContain(section);
    }
    expect(gitops).toContain("performed autonomously");
    expect(gitops).toContain("non-cloud browser by default");
  });

  it("keeps the live task templates synchronized on the five runtime filing sections (#7065)", () => {
    for (const template of liveTaskTemplates) {
      for (const section of runtimeFilingSections) {
        expect(template).toContain(section);
      }
      expect(template).toContain("performed autonomously");
    }
  });

  it("requires SupraHub conformance to suprahub.md (#7111)", () => {
    expect(gitops).toContain("docs/supra/suprahub.md");
    expect(gitops).toContain("SupraHub conformance");
    expect(gitops).toContain(
      "Every change MUST conform to `docs/supra/suprahub.md`",
    );
    expect(gitops).toContain("no existing implementation is duplicated");
    expect(gitops).toContain("tests/suprahub_conformance_7111.test.ts");
  });

  it("keeps the live task templates synchronized on the SupraHub conformance field (#7111)", () => {
    for (const template of liveTaskTemplates) {
      expect(template).toContain("SupraHub conformance");
      expect(template).toContain("Owning hub");
      expect(template).toContain("No existing implementation duplicated");
    }
  });
});

// Generated-equivalence successor: flat tests/preflight_gate_7748.test.ts
// retired into this mirrored generated suite, titles preserved (#8744).
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error plain .mjs CI script, no types
import {
  staleBaseVerdict,
  formatPinImpact,
} from "../../../../scripts/ci/preflight.mjs";
// @ts-expect-error plain .mjs CI script, no types
import { pinImpact } from "../../../../scripts/ci/selection/affected-tests.mjs";

describe("stale-base check", () => {
  it("current base passes, stale base fails, --allow-stale overrides", () => {
    expect(staleBaseVerdict(0).ok).toBe(true);
    expect(staleBaseVerdict(3).ok).toBe(false);
    expect(staleBaseVerdict(3).reason).toContain("rebase");
    expect(staleBaseVerdict(3, true).ok).toBe(true);
  });
});

describe("pin impact preview", () => {
  const root = mkdtempSync(join(tmpdir(), "preflight-7748-"));
  mkdirSync(join(root, "config"), { recursive: true });
  writeFileSync(
    join(root, "config/pin-registry.json"),
    JSON.stringify({
      entries: [
        {
          test: "tests/a_pin.test.ts",
          triggers: ["src/security", "docs/supra/supraway.md"],
        },
        { test: "tests/b_census.test.ts", triggers: ["src/client"] },
      ],
    }),
  );
  it("maps changed paths to triggered pin suites with matched triggers", () => {
    const hits = pinImpact(
      ["src/security/auth.ts", "docs/supra/supraway.md"],
      root,
    );
    expect(hits).toEqual([
      {
        test: "tests/a_pin.test.ts",
        triggers: ["src/security", "docs/supra/supraway.md"],
      },
    ]);
    expect(formatPinImpact(hits)).toContain("tests/a_pin.test.ts");
  });
  it("no trigger, no impact", () => {
    expect(pinImpact(["src/other.ts"], root)).toEqual([]);
    expect(formatPinImpact([])).toContain("no pin/census suite");
  });
});

describe("P0 counts proof (#9061)", () => {
  const expectedCounts = {
    legacyTables: 0,
    journal: 1,
    seedAreas: 18,
    definitions: 53,
    providers: 9,
    routes: 5,
    foreignKeyViolations: 0,
    startupRunCount: 1,
    referralRulesMin: 1,
  };
  const readiness = (overrides: Record<string, unknown> = {}) => ({
    ok: true,
    state: "ready",
    recordedAtIso: "2026-12-28T00:00:00.000Z",
    appliedMigrations: [1, 2, 3],
    definitionsTotal: 53,
    stages: [
      { stage: "migration", durationMs: 1, counts: { foreignKeyViolations: 0 } },
      { stage: "seeding", durationMs: 1, counts: { definitions: 53 } },
    ],
    areas: [
      { name: "providers", table: "agent_data_providers", expected: 9, after: 9 },
      {
        name: "capabilityRoutes",
        table: "agent_data_provider_routes",
        expected: 5,
        after: 5,
      },
      { name: "referralRules", table: "referral_rules", expected: 1, after: 1 },
      ...Array.from({ length: 15 }, (_, i) => ({
        name: `area-${i}`,
        table: `area_${i}`,
        expected: 1,
        after: 1,
      })),
    ],
    ...overrides,
  });
  const countsFetch = (body: unknown) => async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  it("passes counts leg with expected-vs-actual, leg and gaps in evidence", async () => {
    const evidence = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: countsFetch(readiness()),
      suites: ["counts"],
      leg: "wipe-volume",
      expectedCounts,
      gaps: [{ id: "signed-in-ci-session", issue: 8549 }],
    });
    expect(evidence.verdict).toBe("pass");
    expect(evidence.leg).toBe("wipe-volume");
    expect(evidence.gaps).toEqual([{ id: "signed-in-ci-session", issue: 8549 }]);
    expect(evidence.counts).toMatchObject({
      legacyTables: 0,
      journal: 1,
      seedAreas: 18,
      definitions: 53,
      providers: 9,
      routes: 5,
      foreignKeyViolations: 0,
      startupRunCount: 1,
      referralRules: 1,
    });
  });

  it("fails by name on count mismatch and on unrecorded FK count", async () => {
    const mismatch = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: countsFetch(readiness({ definitionsTotal: 52 })),
      suites: ["counts"],
      expectedCounts,
    });
    expect(mismatch.verdict).toBe("fail");
    expect(
      mismatch.checks.find((c: { name: string }) => c.name === "count definitions"),
    ).toMatchObject({ expected: "53", actual: "52", pass: false });

    const unrecorded = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: countsFetch(
        readiness({
          stages: [
            { stage: "migration", durationMs: 1, counts: {} },
            { stage: "seeding", durationMs: 1, counts: { definitions: 53 } },
          ],
        }),
      ),
      suites: ["counts"],
      expectedCounts,
    });
    expect(unrecorded.verdict).toBe("fail");
    expect(JSON.stringify(unrecorded.checks)).toContain(
      "LIVE_PROOF_COUNTS_NOT_RECORDED",
    );
  });

  it("fails closed without configured expected counts or with invalid leg", async () => {
    const noConfig = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: countsFetch(readiness()),
      suites: ["counts"],
    });
    expect(noConfig.verdict).toBe("fail");
    expect(JSON.stringify(noConfig.checks)).toContain("expectedCounts");
    const badLeg = await runLiveProof({
      baseUrl: "http://localhost:8787",
      fetchImpl: countsFetch(readiness()),
      suites: ["counts"],
      leg: "sideways",
      expectedCounts,
    });
    expect(badLeg.verdict).toBe("fail");
    expect(JSON.stringify(badLeg.checks)).toContain("LIVE_PROOF_LEG_INVALID");
  });
});
