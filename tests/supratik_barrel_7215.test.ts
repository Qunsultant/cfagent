import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import * as path from "node:path";

const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "..", relativePath), "utf8");

// SupraTik barrel pin (#7215, decision 12): the capability has ONE
// importable entry — the barrel at src/supra/supratik/index.ts,
// reached as `@supra/tik` — and the three places that state the
// binding (tsconfig, vite, SupraReg) agree. The scheduling engine
// inside the capability never touches DO APIs directly (no
// ctx.storage, no env.*_AGENT, no alarm()), and the three old
// delegation functions are archived path-mirrored
// (deprecated-archive-all domain C); the two legs with named
// blockers live in core/orchestratorExecution.ts. A drift in any
// one place fails this pin.

// The public surface the barrel must keep exporting (the names the
// host consumes). Not an exhaustive list — the names that would
// silently break the host if a re-export went missing.
const BARREL_EXPORTS = [
  "createDirectScheduledCallbacksDeps",
  "executeResearchScheduleRun",
  "createResearchScheduleRunDeps",
  "researchAgentForLogin",
  "executeCopilotCycleDirect",
  "runRetentionDirect",
  "createDirectTickFetch",
  "runGoalTick",
  "postScheduleAuditEventDirect",
  "runAutopilotMonthlyEvaluationDirect",
  "executeAsyncJobOnHost",
  "isAsyncJobLocal",
  "sweepStaleAsyncJobsOnHost",
  "createFirstSeenStore",
  "createGoalFiringMarkerStore",
  "claimGoalFiring",
  "releaseGoalFiring",
  "createD1BudgetCheckPort",
  "createD1ScanRunDb",
] as const;

const DEPRECATED_DELEGATIONS = [
  "delegateScheduleExecutionToOrchestrator",
  "executeScheduleCallbackOnOrchestrator",
  "executeCopilotCycleOnOrchestrator",
] as const;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.resolve(__dirname, "..", dir), {
    withFileTypes: true,
  })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...sourceFiles(rel));
    else if (entry.name.endsWith(".ts")) out.push(rel);
  }
  return out;
}

describe("SupraTik barrel pin (#7215, decision 12)", () => {
  it("tsconfig maps @supra/tik to the barrel and nothing else", () => {
    const tsconfig = JSON.parse(read("tsconfig.json")) as {
      compilerOptions?: { paths?: Record<string, string[]>; baseUrl?: string };
    };
    expect(tsconfig.compilerOptions?.baseUrl).toBe(".");
    expect(tsconfig.compilerOptions?.paths?.["@supra/tik"]).toEqual([
      "src/supra/supratik/index.ts",
    ]);
    expect(Object.keys(tsconfig.compilerOptions?.paths ?? {})).not.toContain(
      "@supra/tik/*",
    );
  });

  it("vite maps @supra/tik to the barrel", () => {
    const vite = read("vite.config.ts");
    expect(vite).toContain('"@supra/tik"');
    expect(vite).toContain("src/supra/supratik/index.ts");
  });

  it("SupraReg records the binding (the registry is the single source of truth)", () => {
    const suprareg = read("docs/supra/suprareg.md");
    expect(suprareg).toContain("### Module bindings (decision 12)");
    expect(suprareg).toContain("`@supra/tik`");
    expect(suprareg).toContain("`src/supra/supratik/index.ts`");
    expect(suprareg).toContain("SupraTik (scheduling)");
  });

  it("the barrel re-exports the public surface the host consumes", () => {
    // The barrel re-exports whole modules (`export *`), so a name
    // need not appear in the barrel file itself: it must appear in
    // a module the barrel re-exports (or in the barrel's explicit
    // export block).
    const barrel = read("src/supra/supratik/index.ts");
    const targets = new Set<string>(["src/supra/supratik/index.ts"]);
    for (const match of barrel.matchAll(/export \* from "([^"]+)"/g)) {
      const rel = match[1].replace(/^\.\//, "");
      // A directory re-export (`./ports`) resolves to its index.
      const direct = path.normalize(path.join("src/supra/supratik", rel + ".ts"));
      const index = path.normalize(path.join("src/supra/supratik", rel, "index.ts"));
      try {
        readFileSync(path.resolve(__dirname, "..", direct));
        targets.add(direct);
      } catch {
        targets.add(index);
      }
    }
    for (const name of BARREL_EXPORTS) {
      const found = [...targets].some((target) => read(target).includes(name));
      expect(found, `barrel must export ${name}`).toBe(true);
    }
  });

  it("ScheduledAgent imports SupraTik only through the barrel alias", () => {
    const host = read("src/agents/scheduled-agent.ts");
    expect(host).toContain('from "@supra/tik"');
    expect(host).not.toMatch(/from ["']\.\.\/supra\/supratik\//);
    expect(host).not.toMatch(/from ["']\.\/supra\/supratik\//);
  });

  it("the D1 schedule ports are re-exported through the ports barrel", () => {
    expect(read("src/supra/supratik/ports/scheduleStore.ts")).toContain(
      "createD1UnifiedSchedulePorts",
    );
    expect(read("src/supra/supratik/ports/index.ts")).toContain(
      "./scheduleStore",
    );
  });

  it("the engine never calls DO APIs (core, ports, config)", () => {
    // Comments may name the forbidden surface (the port docs
    // explain what the host wires); only code is pinned.
    const stripComments = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");
    const files = [
      ...sourceFiles("src/supra/supratik/core"),
      ...sourceFiles("src/supra/supratik/ports"),
      ...sourceFiles("src/supra/supratik/config"),
    ];
    expect(files.length).toBeGreaterThan(0);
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

  it("the delegation functions are archived; only the named-blocker door stays live", () => {
    // Deprecated-archive-all (domain C): the deprecated adapter is
    // archived path-mirrored, never deleted; delegateSchedule-
    // ExecutionToOrchestrator and executeCopilotCycleOnOrchestrator
    // have no live definition anywhere in the capability, and
    // executeScheduleCallbackOnOrchestrator lives only in the
    // named-blocker door (core/orchestratorExecution.ts).
    const archived = read(
      "archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts",
    );
    const agent = read("src/agents/scheduled-agent.ts");
    for (const name of DEPRECATED_DELEGATIONS) {
      expect(agent, `${name} must not live in the agent file`).not.toContain(
        `async ${name}(`,
      );
      expect(archived, `${name} must survive in the archive`).toContain(name);
    }
    const liveFiles = [
      ...sourceFiles("src/supra/supratik/core"),
      ...sourceFiles("src/supra/supratik/doors"),
      ...sourceFiles("src/supra/supratik/adapters"),
      ...sourceFiles("src/supra/supratik/ports"),
      ...sourceFiles("src/supra/supratik/config"),
    ];
    const strip = (src: string) =>
      src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//"))
        .join("\n");
    for (const file of liveFiles) {
      const src = strip(read(file));
      expect(src, `${file} must not define delegateScheduleExecutionToOrchestrator`).not.toContain(
        "delegateScheduleExecutionToOrchestrator",
      );
      expect(src, `${file} must not define executeCopilotCycleOnOrchestrator`).not.toContain(
        "executeCopilotCycleOnOrchestrator",
      );
      if (file !== "src/supra/supratik/core/orchestratorExecution.ts") {
        expect(src, `${file} must not define executeScheduleCallbackOnOrchestrator`).not.toContain(
          "function executeScheduleCallbackOnOrchestrator",
        );
      }
    }
    const door = read("src/supra/supratik/core/orchestratorExecution.ts");
    expect(door).toContain("export async function executeScheduleCallbackOnOrchestrator");
    expect(door).toContain("export function createOrchestratorLegacyFetch");
  });
});

