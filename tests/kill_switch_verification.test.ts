/**
 * Issue #756 (P2-4.3) — autonomous-adaptation kill switch, verified
 * end-to-end.
 *
 * #232's promise: "Ceos can halt autonomous adaptation instantly."
 * These pins hold it three ways:
 *
 *  1. ENUMERATION. Every production file that applies adaptations
 *     (imports `applyAdaptation`) must also consult the kill switch
 *     (imports `isAdaptationHalted`) — a future adaptation path cannot
 *     silently skip the check. Callers of the weight job are
 *     enumerated by exact file set: a new entry point fails this pin
 *     until it is declared here.
 *  2. DRILL (production-shaped: async D1 env over AGENT_DB, the
 *     #7530 DO-exit shape every production caller uses). Baseline
 *     run adapts → the operator sets `adaptation.killSwitch` →
 *     forced and scheduled runs apply ZERO adaptations and write
 *     ZERO audit rows → a simulated restart (fresh env over the
 *     same durable D1) is STILL halted (no auto-resume) → only an
 *     explicit operator unset resumes adaptation.
 *  3. SWITCH SEMANTICS. Unset/other values do not halt; on/1/true
 *     halt; a settings-read failure halts (fail-closed, logged).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { MockD1Database } from "./mock-d1";
import { isAdaptationHalted, ADAPTATION_KILL_SWITCH_KEY, listAdaptationAudit } from "../src/services/adaptationAudit";
import { runWeightsV2Adjustment, getStrategyWeightsV2 } from "../src/services/strategyWeightsV2";
import { assertWritableSettingKey, writeManagedSetting, writeLoginSetting } from "@supra/set";
import type { WeightsV2Slice } from "../src/services/strategyWeightsV2";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith(".ts")) out.push(p);
  }
  return out;
}

const prodFiles = walk(SRC).map((p) => ({
  rel: path.relative(SRC, p).split(path.sep).join("/"),
  text: readFileSync(p, "utf8"),
}));

describe("entry-point enumeration (#756)", () => {
  it("every production file importing applyAdaptation also imports isAdaptationHalted", () => {
    const appliers = prodFiles.filter((f) => /import\s*\{[^}]*\bapplyAdaptation\b[^}]*\}\s*from/.test(f.text));
    expect(appliers.length).toBeGreaterThan(0);
    for (const f of appliers) {
      expect(f.text, `${f.rel} applies adaptations without consulting the kill switch`).toMatch(
        /import\s*\{[^}]*\bisAdaptationHalted\b[^}]*\}\s*from/
      );
    }
  });

  it("weight-job callers are exactly the enumerated delegating surfaces", () => {
    // Consolidation #1257 retirement: the v1 job is deleted, so the
    // v2 job is the only weight job. The route delegates to it, it
    // self-checks the switch (halted result), and the scheduled tick
    // calls it directly. A new caller must be added here deliberately,
    // with its halt story, or this pin fails.
    // #6503 — second caller: src/services/scheduledScreeningSteps.ts
    // (new file, the scheduled-screening tick extracted into the
    // unified scheduler) runs the v2 adjustment over the screened
    // ideas. Halt story: the callee self-checks — runWeightsV2Adjustment
    // returns { halted: true, applied: [] } when isAdaptationHalted —
    // and the tick records wres.halted in steps.weightsV2, applying
    // nothing while halted.
    const v2Callers = prodFiles
      .filter((f) => f.rel !== "services/strategyWeightsV2.ts")
      .filter((f) => /\brunWeightsV2Adjustment\b/.test(f.text))
      .map((f) => f.rel)
      .sort();
    expect(v2Callers).toEqual([
      "server/routes/handlers/screenerResearch.ts",
      "services/scheduledScreeningSteps.ts",
    ]);
    // The entry dispatches the route over HTTP; it names the path, not
    // the function. Slice 8 of #2902 moves the scheduled tick from
    // server.ts to src/server/routes/queue.ts, so the entry surface is
    // both files. Issue #3121 S5 moves the tick dispatch itself out
    // of queue.ts into the named entry point module
    // (src/services/consolidatedCronEntries.ts), so the surface is
    // now all three files — the halt story is unchanged: the route
    // self-checks the switch, and the entry point only dispatches
    // over HTTP, never applying weights itself. Issue #4234 moves the
    // tick's six POSTs out of the entry point module into the shared
    // rider list (src/services/tickRiders.ts), so the surface gains a
    // fourth file; the halt story is unchanged again.
    const entry = prodFiles
      .filter(
        (f) =>
          f.rel === "server.ts" ||
          f.rel === "server/routes/queue.ts" ||
          f.rel === "services/consolidatedCronEntries.ts" ||
          f.rel === "services/tickRiders.ts",
      )
      .map((f) => f.text)
      .join("\n");
    expect(entry).toContain("/adaptation/weights/run");
  });

  it("no production code writes the kill-switch key (resume is operator-only)", () => {
    for (const f of prodFiles) {
      expect(f.text, `${f.rel} writes the kill-switch key`).not.toMatch(
        new RegExp(`writeSetting\\(\\s*["']${ADAPTATION_KILL_SWITCH_KEY}`)
      );
      expect(f.text, `${f.rel} clears the kill-switch key`).not.toMatch(
        new RegExp(`DELETE FROM mas_settings[^;]*${ADAPTATION_KILL_SWITCH_KEY}`)
      );
    }
  });

  it("generic SupraSet settings port refuses the kill-switch key (#7577)", async () => {
    expect(() => assertWritableSettingKey(ADAPTATION_KILL_SWITCH_KEY)).toThrow(
      /settings_key_forbidden|generic settings door/,
    );
    const rows = new Map<string, string>();
    const port = {
      get: async (key: string) => rows.get(key) ?? null,
      set: async (key: string, value: string) => { rows.set(key, value); },
      has: async (key: string) => rows.has(key),
      delete: async (key: string) => rows.delete(key),
    };
    await expect(writeManagedSetting(port, ADAPTATION_KILL_SWITCH_KEY, "off")).rejects.toThrow(/settings_key_forbidden|generic settings door/);
    await expect(writeLoginSetting(port, "alice", ADAPTATION_KILL_SWITCH_KEY, "off")).rejects.toThrow(/settings_key_forbidden|generic settings door/);
    expect(rows.size).toBe(0);
  });

  it("nothing writes mas_strategy_weights outside the weights service", () => {
    // Deliberately declared weights service (#1096 Phase 5, #1257
    // retirement): the v2 service only (strategyWeightsV2.ts —
    // regime-conditioned, versioned records in
    // mas_strategy_weights_v2 / mas_strategy_weight_versions). The v1
    // service was deleted by the retirement PR. The v2 service's halt
    // story: it applies only through applyAdaptation and consults
    // isAdaptationHalted before applying (pinned by the
    // applyAdaptation enumeration above and phase5_rsi_loop.test.ts).
    // Any OTHER writer of a mas_strategy_weights* table fails here.
    // §7 pin update (#2357, #1976 step 4b — disclosed): the v2
    // service's store moved behind the strategy weights port; the
    // port's DO adapter (data/doSqliteStrategyWeightsAdapter.ts)
    // is now the writer of record, reached only through the
    // service's apply paths. The pin's intent is unchanged — the
    // weights family is the only writer — with the seam at the
    // port, per the 3a ads-suite precedent.
    const weightsServices = new Set([
      "services/strategyWeightsV2.ts",
      "data/doSqliteStrategyWeightsAdapter.ts",
      // #7530 DO-exit: D1 successor writer behind the same port;
      // DO adapter retires under #7531 once consumers move.
      "supra/suprares/adapters/d1StrategyWeightsAdapter.ts",
      // #7530 DO-exit: challenger promotion transitions write the
      // weights legs inside the one guarded D1 batch (audit rows in
      // the same batch). Halt story: promote/resolve/rollback each
      // check isHalted() (fail-closed mas_settings read) before
      // composing the batch and refuse while halted — asserted
      // below so the declaration cannot outlive the guard.
      "supra/suprares/core/challengerPromotionD1.ts",
    ]);
    const writers = prodFiles
      .filter((f) => !weightsServices.has(f.rel))
      .filter((f) => /INSERT[^;]*mas_strategy_weights/i.test(f.text))
      .map((f) => f.rel);
    expect(writers).toEqual([]);
    const promotion = prodFiles.find(
      (f) => f.rel === "supra/suprares/core/challengerPromotionD1.ts",
    );
    expect(promotion).toBeDefined();
    // promote + resolve + rollback: every transition refuses halted.
    expect(promotion!.text.match(/await this\.isHalted\(\)/g)).toHaveLength(3);
  });
});

function slices(): WeightsV2Slice[] {
  // Two slices over the same regime baseline (0.5): Momentum proposes
  // up, MeanReversion proposes down. Fresh evidence (age 0) so no
  // decay applies — the drill pins halt/resume, not decay.
  const at = NOW.toISOString();
  return [
    { strategy: "Momentum", regime: "bull", published: 40, evaluated: 40, unpriced: 0, winRateAfterCost: 0.75, avgPnlAfterCost: 10, avgRAfterCost: 1.0, latestEvaluatedAt: at },
    { strategy: "MeanReversion", regime: "bull", published: 40, evaluated: 40, unpriced: 0, winRateAfterCost: 0.25, avgPnlAfterCost: -10, avgRAfterCost: -0.5, latestEvaluatedAt: at },
  ];
}

function setKillSwitch(env: any, value: string) {
  // Operator action through the D1 settings store (DELETE+INSERT
  // into mas_settings, the row isAdaptationHalted reads).
  const db = env.AGENT_DB.sqlite;
  db.prepare(`DELETE FROM mas_settings WHERE key = ?`).run(ADAPTATION_KILL_SWITCH_KEY);
  db.prepare(`INSERT INTO mas_settings (key, value, updated_at) VALUES (?, ?, ?)`).run(
    ADAPTATION_KILL_SWITCH_KEY,
    value,
    new Date().toISOString(),
  );
}

function newEnv(): any {
  return { AGENT_DB: new MockD1Database() };
}

const NOW = new Date("2026-10-21T12:00:00.000Z");

let errSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errSpy.mockRestore();
});

describe("halt / resume drill (#756, v2 job)", () => {
  it("halt stops every run mode, survives a restart, and only an explicit unset resumes", async () => {
    const env: any = newEnv();

    // Baseline: adaptation works.
    const base = await runWeightsV2Adjustment(env, slices(), { now: NOW });
    expect(base.adjusted).toHaveLength(2);
    expect((await getStrategyWeightsV2(env))["Momentum|bull"]).toBeCloseTo(1.1);
    const auditAfterBase = (await listAdaptationAudit(env)).length;
    expect(auditAfterBase).toBe(2);

    // Operator halts.
    setKillSwitch(env, "on");
    expect(await isAdaptationHalted(env)).toBe(true);

    // Runs while halted apply nothing and audit nothing.
    const haltedRun = await runWeightsV2Adjustment(env, slices(), { now: NOW });
    expect(haltedRun.halted).toBe(true);
    expect(haltedRun.adjusted).toHaveLength(0);
    const haltedRun2 = await runWeightsV2Adjustment(env, slices(), { now: NOW });
    expect(haltedRun2.halted).toBe(true);
    expect((await listAdaptationAudit(env)).length).toBe(auditAfterBase);
    expect((await getStrategyWeightsV2(env))["Momentum|bull"]).toBeCloseTo(1.1);

    // Simulated restart: a fresh env over the same durable D1 is
    // still halted — no auto-resume.
    const envAfterRestart: any = { AGENT_DB: env.AGENT_DB };
    expect(await isAdaptationHalted(envAfterRestart)).toBe(true);
    const afterRestart = await runWeightsV2Adjustment(envAfterRestart, slices(), { now: NOW });
    expect(afterRestart.halted).toBe(true);
    expect(afterRestart.adjusted).toHaveLength(0);

    // Explicit operator resume: adaptation flows again.
    setKillSwitch(env, "off");
    expect(await isAdaptationHalted(envAfterRestart)).toBe(false);
    const resumed = await runWeightsV2Adjustment(envAfterRestart, slices(), { now: NOW });
    expect(resumed.halted).toBeFalsy();
    expect(resumed.adjusted.length).toBeGreaterThan(0);
  });

  it("switch semantics: unset does not halt; on/1/true halt; off does not", async () => {
    const env: any = newEnv();
    expect(await isAdaptationHalted(env)).toBe(false);
    for (const v of ["on", "1", "true", "ON", " True "]) {
      setKillSwitch(env, v);
      expect(await isAdaptationHalted(env), `value ${JSON.stringify(v)} should halt`).toBe(true);
    }
    for (const v of ["off", "0", "false", ""]) {
      setKillSwitch(env, v);
      expect(await isAdaptationHalted(env), `value ${JSON.stringify(v)} should not halt`).toBe(
        false,
      );
    }
  });

  it("a settings-read failure halts (fail-closed) and is logged", async () => {
    const brokenEnv: any = {
      AGENT_DB: {
        prepare() {
          throw new Error("store unavailable");
        },
      },
    };
    // #3515 S3: the kill-switch read failure now travels as a structured
    // adaptation.kill_switch_read_failed event (level error) on the
    // console-info JSON fallback, not a console.error line.
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    expect(await isAdaptationHalted(brokenEnv)).toBe(true);
    // Unbound AGENT_DB likewise fails closed (#7530).
    expect(await isAdaptationHalted({} as any)).toBe(true);
    const events: Array<{ operation: string; level: string; fields: Record<string, unknown> }> = [];
    for (const call of infoSpy.mock.calls) {
      try {
        const parsed = JSON.parse(String(call[0])) as {
          operation?: unknown;
          level?: unknown;
          fields?: unknown;
        };
        if (parsed && typeof parsed.operation === "string") {
          events.push({
            operation: parsed.operation,
            level: typeof parsed.level === "string" ? parsed.level : "",
            fields:
              parsed.fields && typeof parsed.fields === "object"
                ? (parsed.fields as Record<string, unknown>)
                : {},
          });
        }
      } catch {
        // Non-JSON console.info lines are not structured events.
      }
    }
    const failed = events.find((e) => e.operation === "adaptation.kill_switch_read_failed");
    expect(failed).toBeDefined();
    expect(failed?.level).toBe("error");
    expect(String(failed?.fields.error ?? "")).toContain("store unavailable");
    expect(String(failed?.fields.message ?? "")).toContain("Kill-switch read failed");
    infoSpy.mockRestore();
  });
});
