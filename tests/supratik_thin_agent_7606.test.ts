import { readFileSync, readdirSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadSynthesizedRecords,
  saveSynthesizedRecords,
} from "../src/data/createSynthesizedSourcePorts";

/**
 * Issue #7606 (one-PR thin-agent extraction) + #7617.
 *
 * The agent file is a thin Think wrapper delegating to the
 * SupraTik capability folders; it owns nothing deterministic.
 * This pin keeps it that way: a few dozen lines, barrel-only
 * import, no method bodies, no DO storage, no scheduler arming,
 * and every extracted surface present in its folder home.
 * Synthesized records are D1-authoritative (#7617), fail-closed
 * with no DO KV fallback.
 */
const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "..", relativePath), "utf8");

const ALARM_CALLBACKS = [
  "onCron",
  "runPipelineJobSchedule",
  "runResearchSchedule",
  "retention",
  "runWorkflowStage",
  "autoRenewETradeTokens",
  "autonomousMarketScreen",
  "autonomousGoalScreen",
  "autonomousOptionsAnalysis",
  "autonomousStrategyDiscovery",
  "collectIvHistory",
  "expireStaleOrderDraft",
  "sendScheduledReminder",
  "executeAsyncJob",
  "sweepStaleAsyncJobs",
  "sweepStaleLedgerTasks",
] as const;

describe("SupraTik thin agent (#7606)", () => {
  it("the agent file is a few lines and carries no behaviour", () => {
    const host = read("src/agents/scheduled-agent.ts");
    expect(host.split("\n").length).toBeLessThan(80);
    expect(host).toContain("export class ScheduledAgent extends PortThink {}");
    expect(host).toContain('from "@supra/tik"');
    expect(host).not.toMatch(/from ["']\.\.\/supra\/supratik\//);
    // No deterministic surface left in the agent file.
    expect(host).not.toContain("ctx.storage");
    expect(host).not.toContain("scheduleEvery");
    expect(host).not.toContain("async onCron");
    expect(host).not.toContain("async onStart");
    expect(host).not.toContain("async onRequest");
  });

  it("every extracted surface lives in its SupraTik folder home", () => {
    const homes: Record<string, string> = {
      "src/supra/supratik/core/callbackExecution.ts": "runPipelineJobSchedule",
      "src/supra/supratik/core/approvals.ts": "approvePendingGoalApproval",
      "src/supra/supratik/core/agenticLoop.ts": "runBoundedAgenticLoop",
      "src/supra/supratik/doors/pipeline.ts": "runPipelineJob",
      "src/supra/supratik/core/synthesized.ts": "fireSynthesizedSchedule",
      "src/supra/supratik/core/goalExecution.ts": "onCron",
      "src/supra/supratik/core/serviceTriggers.ts": "runServiceTriggers",
      "src/supra/supratik/doors/a2a.ts": "handleA2A",
      "src/supra/supratik/doors/nlq.ts": "nlqPortsContext",
      "src/supra/supratik/core/asyncJobsHost.ts": "asyncJobsContext",
      "src/supra/supratik/doors/request.ts": "onRequest",
      "src/supra/supratik/core/settings.ts": "getOrm",
      "src/supra/supratik/doors/screener.ts": "getScreenerDoors",
      "src/supra/supratik/adapters/budget.ts": "budgetCheckPort",
      "src/supra/supratik/config/host.ts": "ScheduledAgentCronOpts",
      "src/supra/supratik/ports/host.ts": "ScheduledAgentHostPort",
      "src/supra/supratik/adapters/doHost.ts": "installScheduledAgentDelegates",
      "src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts":
        "delegateScheduleExecutionToOrchestrator",
    };
    for (const [file, needle] of Object.entries(homes)) {
      expect(read(file), `${file} must carry ${needle}`).toContain(needle);
    }
  });

  it("alarm callback names are contract and stay on the surface", () => {
    const surface = read("src/supra/supratik/ports/host.ts");
    const doHost = read("src/supra/supratik/adapters/doHost.ts");
    for (const name of ALARM_CALLBACKS) {
      expect(surface, `${name} must stay on the service surface`).toContain(
        `${name}(`,
      );
    }
    expect(doHost).toContain("SCHEDULED_AGENT_SERVICE_METHODS");
  });

  it("core/ports/config touch no DO storage, agent binding, or alarm", () => {
    const stripComments = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");
    const walk = (dir: string): string[] =>
      readdirSync(path.resolve(__dirname, "..", dir), {
        withFileTypes: true,
      }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(`${dir}/${entry.name}`)
          : entry.name.endsWith(".ts")
            ? [`${dir}/${entry.name}`]
            : [],
      );
    const files = [
      ...walk("src/supra/supratik/core"),
      ...walk("src/supra/supratik/ports"),
      ...walk("src/supra/supratik/config"),
    ];
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const src = stripComments(read(file));
      expect(src, `${file} must not touch ctx.storage`).not.toContain(
        "ctx.storage",
      );
      expect(src, `${file} must not name an *_AGENT binding`).not.toMatch(
        /env\.[A-Z]+_AGENT\b/,
      );
      expect(src, `${file} must not arm an alarm`).not.toMatch(
        /\balarm\s*\(/,
      );
    }
  });
});

describe("synthesized records D1 home (#7617)", () => {
  it("fails closed when AGENT_DB is unbound (no DO KV fallback)", async () => {
    await expect(loadSynthesizedRecords({}, "tenant")).rejects.toThrow(
      /Synthesized records are unavailable/,
    );
    await expect(
      saveSynthesizedRecords(
        {},
        { tenantId: "t", workspaceId: "t", records: [], nowMs: 0 },
      ),
    ).rejects.toThrow(/Synthesized records are unavailable/);
  });

  it("the synthesized service no longer reads or writes the DO KV key", () => {
    const service = read("src/supra/supratik/core/synthesized.ts");
    expect(service).not.toContain("SYNTHESIZED_SCHEDULES_KEY");
    expect(service).toContain("loadSynthesizedRecords");
    expect(service).toContain("saveSynthesizedRecords");
    const host = read("src/agents/scheduled-agent.ts");
    expect(host).not.toContain("loadSynthesizedRecords");
  });
});
