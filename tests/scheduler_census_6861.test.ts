/**
 * Issue #6861 slice 1 — the scheduler-census gate.
 *
 * The register (`src/supra/supratik/core/schedulerCensus.ts`) is the
 * one enforced list of scheduler/trigger/alarm sites and the seven
 * trigger types. This test re-measures the tree on every run and
 * holds it against that baseline: a new site outside SupraTik fails
 * here until it is dispositioned in the register, in the same PR.
 *
 * Hermeticity: the scans read FILES only — never env, never the
 * network, never git — so CI's environment cannot move them. The
 * register itself is excluded from its own scans (it is data plus
 * assertions; it names the files, it schedules nothing), the same
 * exclusion the alarm-surface pin gives its register.
 *
 * The SDK-schedule scan is the C3 measure, verbatim: the same
 * pattern over the same tree. The C3 pin
 * (`tests/consolidation_c3_creation_paths.test.ts`) stays the count
 * authority for that surface, and this test cross-checks the two
 * tables, so a new arming site must be enumerated in both.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SCHEDULER_CENSUS,
  TRIGGER_TYPE_IDS,
  TRIGGER_TYPE_REGISTER,
  assertSchedulerCensus,
  type SchedulerCensusEntry,
  type SchedulerSiteKind,
  type TriggerTypeEntry,
} from "../src/supra/supratik/core/schedulerCensus";

/** The register itself: data plus assertions, schedules nothing. */
const CENSUS_MODULE = "src/supra/supratik/core/schedulerCensus.ts";

/** Timer and manual-trigger scans cover server-side src only: client timers are UI refresh/debounce/polling and client trigger calls are thin wrappers over the censused server routes. */
const CLIENT_DIR = "src/client";

function walkSrc(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name).replace(/\\/g, "/");
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path);
    }
  };
  walk("src");
  return out.sort();
}

function countLines(files: string[], pattern: RegExp): Map<string, number> {
  const counts = new Map<string, number>();
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const n = text.split("\n").filter((line) => pattern.test(line)).length;
    if (n > 0) counts.set(file, n);
  }
  return counts;
}

function registeredByKind(kind: SchedulerSiteKind): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of SCHEDULER_CENSUS) {
    if (entry.kind === kind) map.set(entry.file, entry.count);
  }
  return map;
}

function registeredFiles(kind: SchedulerSiteKind): Set<string> {
  return new Set(
    SCHEDULER_CENSUS.filter((entry) => entry.kind === kind).map((entry) => entry.file),
  );
}

/** The diff between a measurement and the register, as readable lines. Empty means they agree. */
function diffCountMaps(
  scanned: Map<string, number>,
  registered: Map<string, number>,
  kind: string,
): string[] {
  const diffs: string[] = [];
  for (const [file, n] of scanned) {
    if (!registered.has(file)) {
      diffs.push(`${kind}: new site ${file} (${n} line${n === 1 ? "" : "s"}) is not dispositioned in the census`);
    } else if (registered.get(file) !== n) {
      diffs.push(`${kind}: ${file} count moved (register ${registered.get(file)}, measured ${n}) — update the census in the same PR`);
    }
  }
  for (const file of registered.keys()) {
    if (!scanned.has(file)) {
      diffs.push(`${kind}: registered site ${file} is gone from the tree — remove it from the census in the same PR`);
    }
  }
  return diffs.sort();
}

function diffFileSets(scanned: Set<string>, registered: Set<string>, kind: string): string[] {
  const diffs: string[] = [];
  for (const file of scanned) {
    if (!registered.has(file)) diffs.push(`${kind}: new file ${file} is not dispositioned in the census`);
  }
  for (const file of registered) {
    if (!scanned.has(file)) diffs.push(`${kind}: registered file ${file} is gone from the tree — remove it from the census in the same PR`);
  }
  return diffs.sort();
}

/** The SDK-schedule measure, verbatim from the C3 pin: every line that calls the SDK schedule surface. */
const SDK_PATTERN = /\.(schedule|scheduleEvery)\s*\(/;
/** In-process timer measure: every line that arms a timer. */
const TIMER_PATTERN = /\b(setInterval|setTimeout)\s*\(/;
/** Workflow-dispatch measure: every line that starts or restarts a managed workflow instance. */
const WORKFLOW_PATTERN = /startManagedWorkflowInstance\(|restartManagedWorkflowInstance\(/;
/** Manual-trigger measure: every line that triggers a goal or a unified schedule. */
const TRIGGER_PATTERN = /triggerGoal\(|triggerUnifiedSchedule\(/;
/** Queue-dispatch markers: any file that touches the queue dispatch surface. */
const QUEUE_MARKERS = [
  "handleQueueBatch(",
  "cfQueueMessagingAdapter",
  "createJobPipelineMessaging",
  "jobPipelineEventsConsumer",
  "createScreenerEventsWorkHandler",
  "createJobPipelineEventsHandler",
  "JOB_PIPELINE_EVENTS",
  ".queue.send(",
];

/** The live Worker cron list from wrangler.jsonc (commented-out crons stripped — they are not live). */
function liveWorkerCrons(): string[] {
  const raw = readFileSync("wrangler.jsonc", "utf8");
  const live = raw
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  const triggers = live.slice(live.indexOf('"triggers"'));
  const block = triggers.slice(0, triggers.indexOf("}"));
  const field = String.raw`(?:\*\/\d+|\*|\d+)`;
  const cron = new RegExp(`"(${field}(?:\\s+${field}){4})"`, "g");
  return [...block.matchAll(cron)].map((match) => match[1]).sort();
}

/** The C3 pin's arming table, parsed from its test file. */
function c3ArmingSites(): Map<string, number> {
  const text = readFileSync("tests/consolidation_c3_creation_paths.test.ts", "utf8");
  const sites = new Map<string, number>();
  for (const match of text.matchAll(/"src\/([^"]+)":\s*\{\s*count:\s*(\d+)/g)) {
    sites.set(`src/${match[1]}`, Number(match[2]));
  }
  return sites;
}

describe("scheduler census gate (#6861 slice 1)", () => {
  it("the register's own invariants hold", () => {
    expect(() => assertSchedulerCensus()).not.toThrow();
    for (const entry of SCHEDULER_CENSUS) {
      expect(() => readFileSync(entry.file, "utf8")).not.toThrow();
    }
    for (const type of TRIGGER_TYPE_REGISTER) {
      for (const file of type.evidence) {
        expect(() => readFileSync(file, "utf8")).not.toThrow();
      }
    }
  });

  it("is total over src for the SDK schedule surface: every arming line is dispositioned", () => {
    const files = walkSrc().filter((file) => file !== CENSUS_MODULE);
    const scanned = countLines(files, SDK_PATTERN);
    expect(scanned.size).toBeGreaterThan(0);
    expect(diffCountMaps(scanned, registeredByKind("sdk-schedule"), "sdk-schedule")).toEqual([]);
  });

  it("agrees with the C3 creation-path pin: one arming table, not two", () => {
    const c3 = c3ArmingSites();
    expect(c3.size).toBeGreaterThan(0);
    expect(diffCountMaps(c3, registeredByKind("sdk-schedule"), "sdk-schedule (C3)")).toEqual([]);
  });

  it("is total for the Worker cron list: every live cron is dispositioned", () => {
    const scanned = liveWorkerCrons();
    // TEMPORARY owner-directed 2026-12-17 (#7882): all Worker crons
    // commented out in wrangler.jsonc. Census dispositions stay
    // registered for re-enable; restore exact equality on re-enable.
    expect(scanned).toEqual([]);
    const registered = SCHEDULER_CENSUS.filter((entry) => entry.kind === "worker-cron")
      .map((entry) => entry.expression as string)
      .sort();
    expect(registered).toEqual(["*/30 * * * *", "0 * * * *"]);
  });

  it("is total over src for queue dispatch: every file on the queue surface is dispositioned", () => {
    const files = walkSrc().filter((file) => file !== CENSUS_MODULE);
    const scanned = new Set<string>();
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (QUEUE_MARKERS.some((marker) => text.includes(marker))) scanned.add(file);
    }
    expect(scanned.size).toBeGreaterThan(0);
    expect(diffFileSets(scanned, registeredFiles("queue-dispatch"), "queue-dispatch")).toEqual([]);
  });

  it("is total over src for workflow dispatch: every start/restart line is dispositioned", () => {
    const files = walkSrc().filter((file) => file !== CENSUS_MODULE);
    const scanned = countLines(files, WORKFLOW_PATTERN);
    expect(scanned.size).toBeGreaterThan(0);
    expect(diffCountMaps(scanned, registeredByKind("workflow-dispatch"), "workflow-dispatch")).toEqual([]);
  });

  it("is total over server-side src for in-process timers: every timer line is dispositioned", () => {
    const files = walkSrc().filter(
      (file) => file !== CENSUS_MODULE && !file.startsWith(`${CLIENT_DIR}/`),
    );
    const scanned = countLines(files, TIMER_PATTERN);
    expect(scanned.size).toBeGreaterThan(0);
    expect(diffCountMaps(scanned, registeredByKind("timer"), "timer")).toEqual([]);
  });

  it("is total over server-side src for manual triggers: every trigger line is dispositioned", () => {
    const files = walkSrc().filter(
      (file) => file !== CENSUS_MODULE && !file.startsWith(`${CLIENT_DIR}/`),
    );
    const scanned = countLines(files, TRIGGER_PATTERN);
    expect(scanned.size).toBeGreaterThan(0);
    expect(diffCountMaps(scanned, registeredByKind("manual-trigger"), "manual-trigger")).toEqual([]);
  });

  it("inventories exactly the seven trigger types, each dispositioned with evidence", () => {
    expect(TRIGGER_TYPE_REGISTER).toHaveLength(7);
    expect([...TRIGGER_TYPE_REGISTER.map((type) => type.id)].sort()).toEqual([...TRIGGER_TYPE_IDS].sort());
    for (const type of TRIGGER_TYPE_REGISTER) {
      expect(["supratik-path", "declared-consumer", "removed"]).toContain(type.status);
      expect(type.evidence.length).toBeGreaterThan(0);
      expect(type.note.trim().length).toBeGreaterThan(0);
      for (const file of type.evidence) {
        expect(existsSync(file), `trigger type ${type.id} evidences missing file ${file}`).toBe(true);
      }
    }
  });

  it("refuses a register with no entries, a duplicate site, or an undocumented site", () => {
    const entry: SchedulerCensusEntry = {
      file: "src/a.ts",
      kind: "timer",
      count: 1,
      disposition: "declared-consumer",
      what: "a timer",
      supratikPath: "a consumer",
    };
    expect(() => assertSchedulerCensus([])).toThrow(/empty/i);
    expect(() =>
      assertSchedulerCensus([{ ...entry, what: " " }]),
    ).toThrow(/description/i);
    expect(() =>
      assertSchedulerCensus([{ ...entry, supratikPath: "" }]),
    ).toThrow(/SupraTik path/i);
    expect(() =>
      assertSchedulerCensus([entry, { ...entry, what: "a second timer" }]),
    ).toThrow(/duplicate/i);
    expect(() =>
      assertSchedulerCensus([{ ...entry, count: 0 }]),
    ).toThrow(/count/i);
    expect(() =>
      assertSchedulerCensus([{ ...entry, disposition: "unknown" as never }]),
    ).toThrow(/disposition/i);
    expect(() =>
      assertSchedulerCensus([entry], []),
    ).toThrow(/seven/i);
    expect(() =>
      assertSchedulerCensus(
        [entry],
        [{ id: "eighth" as never, status: "removed", evidence: ["src/a.ts"], note: "n" }],
      ),
    ).toThrow(/seven/i);
    const noEvidence: TriggerTypeEntry = {
      id: "timers",
      status: "declared-consumer",
      evidence: [],
      note: "n",
    };
    expect(() =>
      assertSchedulerCensus(
        [entry],
        TRIGGER_TYPE_REGISTER.map((type) => (type.id === "timers" ? noEvidence : type)),
      ),
    ).toThrow(/evidence/i);
  });

  it("goes red on a new site: the diff reports a missing, extra, or moved count", () => {
    const scanned = new Map([["src/a.ts", 1], ["src/b.ts", 2]]);
    const registered = new Map([["src/a.ts", 1], ["src/b.ts", 2]]);
    expect(diffCountMaps(scanned, registered, "timer")).toEqual([]);
    // A new site the register never saw.
    expect(
      diffCountMaps(new Map([...scanned, ["src/c.ts", 1]]), registered, "timer"),
    ).toEqual(["timer: new site src/c.ts (1 line) is not dispositioned in the census"]);
    // A registered site that vanished from the tree.
    expect(
      diffCountMaps(new Map([["src/a.ts", 1]]), registered, "timer"),
    ).toEqual(["timer: registered site src/b.ts is gone from the tree — remove it from the census in the same PR"]);
    // A site whose count moved.
    expect(
      diffCountMaps(new Map([["src/a.ts", 1], ["src/b.ts", 3]]), registered, "timer"),
    ).toEqual(["timer: src/b.ts count moved (register 2, measured 3) — update the census in the same PR"]);
    expect(
      diffFileSets(new Set(["src/a.ts", "src/c.ts"]), new Set(["src/a.ts"]), "queue-dispatch"),
    ).toEqual(["queue-dispatch: new file src/c.ts is not dispositioned in the census"]);
  });
});
