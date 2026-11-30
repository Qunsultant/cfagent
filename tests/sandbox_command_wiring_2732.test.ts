import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SandboxRunCommand } from "../src/mcps/openaimp/cloudflareAgentCommands";
import { SandboxService } from "../src/services/sandboxAgent";
import type { SandboxExecutionResult } from "../src/types";

function read(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

function stubContext(env: unknown, auditLog: any[]) {
  return {
    env,
    orm: undefined,
    sessionId: "test-session",
    audit: (type: string, agent: unknown, payload: Record<string, unknown>) =>
      auditLog.push({ type, agent, payload }),
  } as any;
}

describe("run_sandbox_command wiring (#2732, #6932 zero-DO)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("source pin: SandboxRunCommand delegates to SandboxService without calling SANDBOX_AGENT DO", () => {
    const src = read("src/mcps/openaimp/cloudflareAgentCommands.ts");
    const start = src.indexOf("export class SandboxRunCommand");
    const end = src.indexOf("export class", start + 1);
    const classBody = src.slice(start, end === -1 ? undefined : end);
    expect(classBody).toContain("SandboxService");
    expect(classBody).not.toContain("SANDBOX_AGENT");
    expect(classBody).toContain("runCommand");
  });

  it("delegates directly to SandboxService.runCommand without calling SANDBOX_AGENT DO", async () => {
    const sentinel: SandboxExecutionResult = {
      executed: true,
      exitCode: 0,
      stdout: "sentinel-stdout",
      stderr: "",
      durationMs: 3,
    };
    const runSpy = vi
      .spyOn(SandboxService.prototype, "runCommand")
      .mockResolvedValue(sentinel);
    const doSpy = vi.fn();
    const auditLog: any[] = [];
    const cmd = new SandboxRunCommand();
    const result = await cmd.execute(
      { command: "echo hi", timeoutMs: 5000 },
      stubContext({ SANDBOX_AGENT: { idFromName: doSpy, get: doSpy } }, auditLog),
    );

    expect(doSpy).not.toHaveBeenCalled();
    expect(runSpy).toHaveBeenCalledWith({ command: "echo hi", timeoutMs: 5000 });
    expect(result).toBe(sentinel);
    expect(auditLog).toHaveLength(1);
    expect(auditLog[0].type).toBe("sandbox.execute");
    expect(auditLog[0].payload).toEqual({
      command: "echo hi",
      executed: true,
      exitCode: 0,
    });
  });

  it("unconfigured parity: no container backend → honest not-executed shape, same audit, no throw", async () => {
    const auditLog: any[] = [];
    const cmd = new SandboxRunCommand();
    const result = await cmd.execute(
      { command: "echo hi" },
      stubContext({}, auditLog),
    );

    expect(result.executed).toBe(false);
    expect(result.exitCode).toBeNull();
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
    expect(result.error).toContain("NOT executed");
    expect(auditLog).toHaveLength(1);
    expect(auditLog[0].type).toBe("sandbox.execute");
    expect(auditLog[0].payload.executed).toBe(false);
    expect(auditLog[0].payload.exitCode).toBeNull();
  });

  it("tool description keeps the honesty markers", () => {
    const cmd = new SandboxRunCommand();
    expect(cmd.description).toContain("SandboxService");
    expect(cmd.description).toContain("executed:false");
    expect(cmd.description).toContain("never emulated");
  });
});
