// @vitest-environment node
/**
 * Issue #7895 — census pin for the ResearchExecutor onStart
 * evacuation. The research task ledger lives in D1
 * (`research_tasks` + `research_task_history`) behind the async
 * ResearchTaskLedgerStore port; recovery is the bounded sweep
 * service; ResearchExecutor defines no onStart and no live code
 * path imports the deprecated DO task store.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(process.cwd(), "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith(".ts")) out.push(p);
  }
  return out;
}

const sources = walk(SRC).map((p) => ({
  path: p.slice(SRC.length + 1),
  text: readFileSync(p, "utf8"),
}));

describe("research ledger D1 census (#7895)", () => {
  it("ResearchExecutor defines no onStart and no wake-triggered recovery", () => {
    const agent = sources.find((s) => s.path === "supra/suprares/core/researchExecutor.ts")!;
    expect(agent.text).not.toContain("onStart(");
    expect(agent.text).not.toContain("recoverInterruptedResearchTasks");
    expect(agent.text).not.toContain("sweepStaleResearchTasks");
    expect(agent.text).not.toContain("research_task_store");
  });

  it("no live source imports the deprecated DO task store", () => {
    const importers = sources.filter(
      (s) =>
        !s.path.endsWith(".deprecated.ts") &&
        /from "[^"]*doSqliteResearchTaskStore\.deprecated"/.test(s.text)
    );
    expect(importers.map((s) => s.path)).toEqual([]);
  });

  it("the deprecated DO task store exists with its superseded-by marker", () => {
    const dep = sources.find(
      (s) => s.path === "data/doSqliteResearchTaskStore.deprecated.ts"
    )!;
    expect(dep).toBeDefined();
    expect(dep.text).toContain("@deprecated");
    expect(dep.text).toContain("#7895");
  });

  it("the D1 ledger adapter and sweep service exist and are the live path", () => {
    const adapter = sources.find(
      (s) => s.path === "data/d1ResearchTaskLedgerAdapter.ts"
    )!;
    expect(adapter).toBeDefined();
    expect(adapter.text).toContain("with: { history:");
    const sweep = sources.find(
      (s) => s.path === "services/researchTaskRecoverySweep.ts"
    )!;
    expect(sweep).toBeDefined();
    expect(sweep.text).toContain("runResearchTaskRecoverySweep");
    const agent = sources.find((s) => s.path === "supra/suprares/core/researchExecutor.ts")!;
    expect(agent.text).toContain("createResearchTaskLedgerFromD1");
    const orchestrator = sources.find(
      (s) => s.path === "agents/orchestrator.ts"
    )!;
    expect(orchestrator.text).toContain("runResearchTaskRecoverySweep");
  });

  it("relations() are declared for the ledger tables (owner direction 2026-12-17)", () => {
    const schema = sources.find(
      (s) => s.path === "data/schema/wishub/suprarec.ts"
    )!;
    expect(schema.text).toContain("researchTasksRelations = relations(");
    expect(schema.text).toContain("researchTaskHistoryRelations = relations(");
    expect(schema.text).toContain('sqliteTable("research_task_history"');
  });

  it("the kit-generated migration ships both ledger tables", () => {
    const journal = JSON.parse(
      readFileSync(join(SRC, "data/migrations/meta/_journal.json"), "utf8")
    ) as { entries: Array<{ tag: string }> };
    const entry = journal.entries.find((e) => e.tag.endsWith("research_tasks_7895"));
    expect(entry).toBeDefined();
    const sql = readFileSync(
      join(SRC, `data/migrations/${entry!.tag}.sql`),
      "utf8"
    );
    expect(sql).toContain("CREATE TABLE `research_tasks`");
    expect(sql).toContain("CREATE TABLE `research_task_history`");
    expect(sql).toContain("ON DELETE cascade");
  });
});
