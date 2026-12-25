/**
 * Issue #4924 — workflow-side port conformance.
 *
 * The six workflow classes extend the PortThinkWorkflow port base
 * (src/supra/supraflo/adapters/portThinkWorkflow.ts), never the platform host
 * directly — the workflow-side mirror of the PortThink discipline on
 * the agent side. Since the SupraFlo host decoupling the port base
 * extends plain WorkflowEntrypoint from "cloudflare:workers" and NO
 * src/ module imports "@cloudflare/think/workflows": a new workflow
 * class extends the port instead of importing a host base.
 *
 * Source-evidence style (repo precedent: tests/agent-conformance):
 * the workflow module graph pulls `cloudflare:` imports the node
 * loader cannot resolve, so the suite pins the adoption evidence
 * itself — the import sites, the base classes, and the preserved
 * generic arguments — while the runtime `instanceof` chain is
 * pinned by tests/goal_screen_thinkworkflow_e2e and
 * tests/trading_trade_workflow.
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

const PORT_MODULE = "src/supra/supraflo/adapters/portThinkWorkflow.ts";
const WORKFLOW_CLASSES: Array<{ className: string; file: string; params: string }> = [
  {
    className: "TradingTradeWorkflow",
    file: "src/agents/trading-trade-workflow.ts",
    params: "TradeApprovalParams",
  },
  {
    className: "JobPipelineWorkflow",
    file: "src/supra/supraflo/adapters/jobPipelineWorkflow.ts",
    params: "JobPipelineWorkflowPayload",
  },
  {
    className: "PaymentWorkflow",
    file: "src/supra/supraflo/adapters/paymentWorkflow.ts",
    params: "PaymentWorkflowEventParams",
  },
  {
    className: "CrossDomainSagaWorkflow",
    file: "src/supra/supraflo/adapters/sagaWorkflow.ts",
    params: "SagaParams",
  },
  // Issue #6798 (slice A3) — the sixth workflow class: discrete scheduled
  // jobs execute here. The port base is unchanged; the count moves five → six.
  {
    className: "DiscreteJobWorkflow",
    file: "src/supra/supraflo/adapters/discreteJobWorkflow.ts",
    params: "DiscreteJobWorkflowPayload",
  },
];

describe("Workflow-side port (issue #4924)", () => {
  it("no src/ module imports @cloudflare/think/workflows (plain WorkflowEntrypoint host)", () => {
    const importers = listTsFiles(path.join(ROOT, "src"))
      .filter((f) => read(path.relative(ROOT, f)).includes('from "@cloudflare/think/workflows"'))
      .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"))
      .sort();
    expect(importers).toEqual([]);
    // The port module is the sole WorkflowEntrypoint import site.
    const hostImporters = listTsFiles(path.join(ROOT, "src"))
      .filter((f) => /import\s*\{[^}]*\bWorkflowEntrypoint\b[^}]*\}\s*from\s*"cloudflare:workers"/.test(read(path.relative(ROOT, f))))
      .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"))
      .sort();
    expect(hostImporters).toEqual([PORT_MODULE]);
  });

  it("all six workflow classes extend the port base", () => {
    const found = new Map<string, string>();
    for (const f of listTsFiles(path.join(ROOT, "src"))) {
      const src = fs.readFileSync(f, "utf8");
      for (const m of src.matchAll(/export\s+class\s+(\w+)\s+extends\s+PortThinkWorkflow\b/g)) {
        found.set(m[1], path.relative(ROOT, f).replace(/\\/g, "/"));
      }
    }
    expect([...found.keys()].sort()).toEqual(WORKFLOW_CLASSES.map((c) => c.className).sort());
    for (const c of WORKFLOW_CLASSES) {
      expect(found.get(c.className)).toBe(c.file);
    }
  });

  it("each class preserves its generic type arguments", () => {
    for (const c of WORKFLOW_CLASSES) {
      const src = read(c.file);
      const start = src.indexOf("extends PortThinkWorkflow<");
      expect(start, `${c.className} extends clause`).toBeGreaterThan(-1);
      const end = src.indexOf("> {", start);
      expect(end, `${c.className} extends clause terminator`).toBeGreaterThan(-1);
      const clause = src.slice(start, end);
      expect(clause).toContain("any");
      expect(clause).toContain(c.params);
      expect(clause).toContain("DefaultProgress");
      expect(clause).toContain("Env");
    }
  });

  it("the port base extends WorkflowEntrypoint and no class in src/ extends ThinkWorkflow", () => {
    const portSrc = read(PORT_MODULE);
    expect(portSrc).toMatch(/export\s+class\s+PortThinkWorkflow[\s\S]*?extends\s+WorkflowEntrypoint</);
    const direct = listTsFiles(path.join(ROOT, "src"))
      .filter((f) =>
        /export\s+class\s+\w+\s+extends\s+(ThinkWorkflow|WorkflowEntrypoint)\b/.test(
          fs.readFileSync(f, "utf8"),
        ) && path.relative(ROOT, f).replace(/\\/g, "/") !== PORT_MODULE,
      )
      .map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
    expect(direct).toEqual([]);
  });
});
