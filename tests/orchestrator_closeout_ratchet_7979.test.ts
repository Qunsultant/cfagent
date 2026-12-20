/**
 * Orchestrator thin close-out ratchet (Qunsultant/cfagent#7979,
 * parent Qunsultant/cfagent#7456 PR5).
 *
 * The Orchestrator owns nothing deterministic as the end state: no
 * data, logic, config, doors, tables, alarms, or storage ports, and
 * the agent file is deletable. That is NOT true yet and this pin
 * does not claim it. It pins the exact remaining DO surface as
 * ratchet ceilings (counts may only decrease; tightening to zero
 * sequences after the parallel PRs merge) and names what remains:
 *
 * - PR1 onStart evacuation + dual-write elimination (#7893)
 * - PR2 transcripts / session KV (#7977)
 * - PR3 DO-exit D1 adapters (CDO #7530)
 * - PR4 copilots out (#7466)
 * - ScheduledTasksService interior (constructor still takes
 *   getOrm + sql/blob handles from the Orchestrator)
 * - MAS / NLQ / report-port consumers (reportDispatchContext still
 *   hands ctx.storage; nlqPorts still takes ensureTables)
 * - Deprecated alarm forwarding shims executeAsyncJob /
 *   sweepStaleAsyncJobs: deletion is UNPROVEN. Qunsultant/cfagent#7506
 *   and Qunsultant/cfagent#7897 require a post-deploy inventory
 *   proving no armed alarm targets the Orchestrator on every
 *   instance; no such evidence exists yet, so the shims stay and
 *   this pin asserts their presence until that proof lands
 *   (deleting unproven is the #6566 missing-callback crash shape).
 *
 * Autopilot/trading left in this PR: the policy envelope is the
 * service src/services/autopilotPolicy.ts with env+audit deps only.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const count = (src: string, needle: string) => src.split(needle).length - 1;

describe("orchestrator close-out ratchet #7979", () => {
  const orchestrator = read("src/agents/orchestrator.ts");

  it("autopilot deterministic code is out of the agent estate", () => {
    expect(existsSync(path.join(root, "src/agents/orchestrator/autopilot.ts"))).toBe(false);
    expect(existsSync(path.join(root, "archive/src/agents/orchestrator/autopilot.deprecated.ts"))).toBe(true);
    const service = read("src/services/autopilotPolicy.ts");
    expect(service).not.toContain("deps.ensureTables");
    expect(service).not.toContain("deps.getOrm");
    expect(service).not.toContain("ctx.storage");
    expect(orchestrator).not.toContain("autopilotContext");
    expect(orchestrator).not.toContain("./orchestrator/autopilot");
  });

  it("remaining DO surface only ratchets down toward zero", () => {
    // Measured occurrences on latest main before this PR:
    // ctx.storage 34, storage.sql 21, ensureTables 24, getOrm 34,
    // createOrmPorts 5. After this PR: 34 / 21 / 22 / 32 / 5.
    // Ceilings, not targets:
    // every parallel PR that lands must lower them in its own diff.
    expect(count(orchestrator, "ctx.storage")).toBeLessThanOrEqual(34);
    expect(count(orchestrator, "storage.sql")).toBeLessThanOrEqual(21);
    expect(count(orchestrator, "ensureTables")).toBeLessThanOrEqual(22);
    expect(count(orchestrator, "getOrm")).toBeLessThanOrEqual(32);
    expect(count(orchestrator, "createOrmPorts")).toBeLessThanOrEqual(5);
  });

  it("unproven alarm shims remain until inventory proof (#7506/#7897)", () => {
    expect(orchestrator).toContain("async executeAsyncJob(");
    expect(orchestrator).toContain("async sweepStaleAsyncJobs(");
  });
});
