import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import * as path from "node:path";

const root = path.resolve(__dirname, "../../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

// #8628 residual Orchestrator derefs: named files carry no
// ORCHESTRATOR_AGENT deref; retired modules are archived, not live.
const NAMED = [
  "src/mcps/openaimp/researchJobCommands.ts",
  "src/trading/email/agent.ts",
  "src/config/envBindings.ts",
  "src/supra/supratik/core/dispatchScheduleCallback.ts",
  "src/supra/supratik/adapters/workerHost.ts",
  "src/supra/supratik/ports/host.ts",
  "src/supra/supratik/core/goalExecution.ts",
  "src/supra/suprasec/ports/envPort.ts",
  "src/supra/suprasec/adapters/envAdapter.ts",
] as const;

describe("#8628 residual Orchestrator derefs", () => {
  it("named files carry zero ORCHESTRATOR_AGENT derefs", () => {
    for (const file of NAMED) {
      expect(read(file), file).not.toContain("ORCHESTRATOR_AGENT");
    }
  });

  it("migration handler and delegation adapter are archived only", () => {
    expect(existsSync(path.join(root, "src/server/routes/handlers/orchestratorMigration.ts"))).toBe(false);
    expect(existsSync(path.join(root, "src/supra/supratik/adapters/orchestratorDelegation.ts"))).toBe(false);
    expect(read("archive/src/server/routes/handlers/orchestratorMigration.deprecated.ts")).toContain("@deprecated superseded-by:");
    expect(read("archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts")).toContain("executeScheduleCallbackDirect");
  });

  it("dispatch is Worker-direct and async-job refusal is named", () => {
    const dispatch = read("src/supra/supratik/core/dispatchScheduleCallback.ts");
    expect(dispatch).toContain("executeScheduleCallbackDirect");
    expect(dispatch).not.toContain("actorGateway");
    expect(read("src/supra/supratik/core/callbackExecution.ts")).toContain("FAILURE_ASYNC_JOB_NOT_ON_HOST");
  });

  it("email ingress is Worker-terminated over D1", () => {
    const email = read("src/trading/email/agent.ts");
    expect(email).toContain("INBOUND_EMAIL_SESSION_KEY");
    expect(email).not.toContain("actorGateway");
    expect(read("src/agents/registry.ts")).toContain("session key inbound-email");
  });
});
