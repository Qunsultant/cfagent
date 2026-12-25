import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveScheduledLogin } from "../src/agents/orchestrator/scheduleMaintenance";

describe("resolveScheduledLogin (#1965)", () => {
  it("payload login wins over a different saved login", () => {
    expect(resolveScheduledLogin("OpenAIMP", "stale-login")).toBe("OpenAIMP");
  });

  it("saved login is the fallback when the payload carries none", () => {
    expect(resolveScheduledLogin(undefined, "OpenAIMP")).toBe("OpenAIMP");
  });

  it("payload login wins when no saved context exists", () => {
    expect(resolveScheduledLogin("OpenAIMP", undefined)).toBe("OpenAIMP");
  });

  it("empty payload login falls through to the saved login", () => {
    expect(resolveScheduledLogin("", "OpenAIMP")).toBe("OpenAIMP");
  });

  it("no login anywhere resolves to undefined (callers keep the skip path)", () => {
    expect(resolveScheduledLogin(undefined, undefined)).toBeUndefined();
  });
});

describe("scheduled wrapper wiring (#1965)", () => {
  const callbacks = readFileSync(
    "src/agents/orchestrator/scheduledCallbacks.ts",
    "utf8",
  );
  const orchestrator = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
  // Issue #3121 (SupraTik phase 1, item 2) — the two orchestrator-side
  // wrappers that resolved the login moved to ScheduledAgent with the
  // dispatch; the delegates module still holds its four.
  const scheduler = readFileSync(
    "src/supra/supratik/core/callbackExecution.ts",
    "utf8",
  );

  it("every scheduled wrapper resolves login through the helper, payload first", () => {
    const helperCall =
      "resolveScheduledLogin(payload?.userLogin, savedContext?.userLogin)";
    // Four wrappers in the callbacks module, plus the research schedule
    // callback added in #6298 (#6029 (a)), which lives on
    // ScheduledAgent beside runPipelineJobSchedule since item 2 and
    // resolves the login the same way.
    expect(callbacks.split(helperCall).length - 1).toBe(4);
    expect(scheduler.split(helperCall).length - 1).toBe(2);
  });

  it("no wrapper keeps the old saved-context-first priority", () => {
    expect(callbacks).not.toContain(
      "savedContext?.userLogin || payload?.userLogin",
    );
    expect(orchestrator).not.toContain(
      "savedContext?.userLogin || payload?.userLogin",
    );
    expect(scheduler).not.toContain(
      "savedContext?.userLogin || payload?.userLogin",
    );
    expect(callbacks).not.toContain(
      "savedContext?.environment || payload?.environment",
    );
    expect(orchestrator).not.toContain(
      "savedContext?.environment || payload?.environment",
    );
    expect(scheduler).not.toContain(
      "savedContext?.environment || payload?.environment",
    );
  });
});
