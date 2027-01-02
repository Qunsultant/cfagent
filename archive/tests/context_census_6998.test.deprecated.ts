// @deprecated superseded-by: tests/supra/supraops/component/supraone-proof.generated.contract.small.i2.test.ts
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// #6998 slice 1 — census/classification pin.
// Census method: distinct `*Context` type declarations (interface/type/class) in src/.
// Baseline recorded 2026-12-04 on main b65fdd1: 43 declarations; #5781 adds PlatformStepContext (platform mirror).
// #1024 P2 adds 2 (total 45): ApiAuthContext (the one Hono adapter's
// per-request auth carrier — the `Variables.auth` shape) and
// ContractAppContext (Hono's `Context` for the contract app, the
// HuntAppContext precedent) — both recorded here with the #6528 census.
// #7603 adds 1 (total 46): GoalExecutionContext (the per-goal firing
// context the extracted portable goal-tick engine hands its operation
// port) — recorded here with the #6528 census.
// Classification: execution carriers (data about the execution) vs dependency
// bundles/other (capabilities handed to code). Later slices migrate bundles to
// composition roots and carriers onto the one ExecutionContext; this pin fails
// CI when a new bespoke *Context declaration appears outside the baseline.
const BASELINE: string[] = [
  "AgentAspectContext",
  "AgentScheduleToolContext",
  "ApiAuthContext",
  "AspectContext",
  "ChainExecutionContext",
  "ContractAppContext",
  "ContractScreenContext",
  "DataRunContext",
  "DurableFiberContext",
  "ExecutionAccountContext",
  "ExecutionContext",
  "FeatureEvaluationContext",
  "GateContext",
  "GoalExecutionContext", // #7603: per-goal firing context for the portable goal-tick engine operation port
  "HuntAppContext",
  "JobContext",
  "JobStepContext",
  "KernelGateContext",
  "McpToolContext",
  "ObligationEvaluationContext",
  "ObservabilityAspectContext",
  "OfferContext",
  "OmnichannelContext",
  "OpenaimpMcpHandlerContext",
  "OptionsRunAlertContext",
  "ParamDerivationContext",
  "PipelineStageContext",
  "PlatformContext",
  "PlatformStepContext", // #5781: mirror of the platform WorkflowStepContext (attempt/step/config), not a bespoke execution carrier
  "RankingContext",
  "ResolvedRunContext",
  "RunBrokerContext",
  "RunContext",
  "ScreenerExecutionContext",
  "ShardChainContext",
  "StageChainPlanContext",
  "StrategyContext",
  "StructuredLogContext",
  "TenantProviderContext",
  "ThinkScheduledTaskContext",
  "TraceContext",
  "TradeOrderContext",
  "TradingServiceContext",
  "TransactionContext",
  "TurnContext",
  "UniversalEnvContext",
  "ValidatedExecutionAccountContext",
];
const CARRIERS = new Set([
  "ChainExecutionContext",
  "ExecutionContext",
  "JobStepContext",
  "PipelineStageContext",
  "RunContext",
  "ScreenerExecutionContext",
  "UniversalEnvContext",
]);

function census(): string[] {
  const found = new Set<string>();
  const scan = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) scan(p);
      else if (e.name.endsWith(".ts")) {
        const text = readFileSync(p, "utf8");
        for (const m of text.matchAll(
          /\b(?:export\s+)?(?:interface|type|class)\s+([A-Z]\w*Context)\b/g,
        ))
          found.add(m[1]);
      }
    }
  };
  scan("src");
  return [...found].sort();
}

describe("Context census (#6998 slice 1)", () => {
  it("no new bespoke *Context declarations beyond the baseline", () => {
    const extra = census().filter((n) => !BASELINE.includes(n));
    expect(extra, `new *Context declarations: ${extra.join(", ")}`).toEqual([]);
  });

  it("carriers stay the named execution carriers", () => {
    const carriers = census().filter((n) => CARRIERS.has(n));
    expect(carriers.sort()).toEqual([...CARRIERS].sort());
  });
});
