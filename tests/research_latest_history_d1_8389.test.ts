/**
 * Issue #8389 (DO4 remainder, batch) — ResearchAgent latest/history
 * cutover from DO KV (`research:latest` / `research:history` in
 * ctx.storage) to the existing D1 `research_runs` store
 * (report_json, user_login-keyed, #6892/#7530). The DO KV copy was a
 * duplicate of the D1 row persistRun already wrote; one home now.
 *
 * Also pins the bound-DO census honestly: exactly 4 classes remain
 * bound (Orchestrator/Scheduled/Research/Trading), migrations to
 * v21, no v22 claimed — removal without a live successor is fake
 * equivalence (owner 2026-12-23), #7605 alarm plane still open.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  parseResearchReportJson,
  researchInstanceUserLogin,
  researchRunSummaryFromReport,
} from "../src/agents/research-agent";

const report = {
  runId: "run-2",
  trigger: "manual",
  userLogin: "alice@example.com",
  createdAt: "2026-12-24T00:00:00.000Z",
  rulesVersion: "v9",
  ideas: [{}, {}],
  watchlist: [{}],
  rejected: [{}, {}, {}],
  summary: "two ideas",
};

describe("research latest/history D1 cutover (#8389)", () => {
  it("parses report_json string and object cells, rejects junk", () => {
    expect(parseResearchReportJson(JSON.stringify(report))?.runId).toBe("run-2");
    expect(parseResearchReportJson(report)?.runId).toBe("run-2");
    expect(parseResearchReportJson("not json")).toBeNull();
    expect(parseResearchReportJson(null)).toBeNull();
    expect(parseResearchReportJson({ nope: true })).toBeNull();
  });

  it("derives the history summary exactly as the DO KV copy did", () => {
    expect(researchRunSummaryFromReport(report as never)).toEqual({
      runId: "run-2",
      trigger: "manual",
      userLogin: "alice@example.com",
      createdAt: "2026-12-24T00:00:00.000Z",
      rulesVersion: "v9",
      ideas: 2,
      watchlist: 1,
      rejected: 3,
      summary: "two ideas",
    });
  });

  it("resolves tenant login only from research:<login> instance names", () => {
    expect(researchInstanceUserLogin("research:alice@example.com")).toBe(
      "alice@example.com",
    );
    expect(researchInstanceUserLogin("research:default")).toBeNull();
    expect(researchInstanceUserLogin("research:")).toBeNull();
    expect(researchInstanceUserLogin(undefined)).toBeNull();
    expect(researchInstanceUserLogin("run-facet-123")).toBeNull();
  });

  it("agent no longer reads/writes latest/history in DO KV", () => {
    const src = readFileSync("src/agents/research-agent.ts", "utf8");
    expect(src).not.toContain('LATEST_KEY = "research:latest"');
    expect(src).not.toContain('HISTORY_KEY = "research:history"');
    expect(src).toContain("listReportJsonValuesForUser");
  });

  it("bound DO census is exactly the 4 remainder classes, v21 latest", () => {
    const wrangler = readFileSync("wrangler.jsonc", "utf8");
    const bindings = [...wrangler.matchAll(/"name":\s*"([A-Z_]+_AGENT)",\s*"class_name":\s*"(\w+)"/g)].map(
      (m) => `${m[1]}=${m[2]}`,
    );
    expect(bindings.sort()).toEqual([
      "ORCHESTRATOR_AGENT=OrchestratorAgent",
      "RESEARCH_AGENT=ResearchAgent",
      "SCHEDULED_AGENT=ScheduledAgent",
      "TRADING_AGENT=TradingAgent",
    ]);
    expect(wrangler).toContain('"tag": "v21"');
    expect(wrangler).not.toContain('"tag": "v22"');
  });
});
