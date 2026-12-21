/**
 * Issue #7893 — mechanical pin: nothing deterministic in agent
 * onStart. Mars 2026-12-17: "get rid of this on start activity
 * we don't want anything in on start. at all."
 *
 * The Orchestrator's nine wake legs evacuated to service
 * triggers (SupraFlo stored-schedule sweep, SupraTik config
 * reconcile, authenticated maintenance path, gated legacy legs
 * default OFF pending #7897). This pin fails if a deterministic
 * leg returns to any agent lifecycle, or if DO CREATE TABLE
 * appears in agent code.
 *
 * Allowlist (filed evacuations, named — never silent):
 * - research-agent.ts — #7895 (CDO owner).
 * - scheduled-agent.ts — #7894 (COO/TekHub owner); the class
 *   body carries no onStart, its delegates live in SupraTik.
 * Removing an allowlist entry is part of that issue's PR; adding
 * one requires a filed evacuation issue named here.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEGACY_ONSTART_LEGS_ENABLED,
  LEGACY_ONSTART_LEGS_ENV_VAR,
  LEGACY_ONSTART_LEGS_SETTING_KEY,
  legacyOnStartLegsSource,
  parseLegacyOnStartLegsEnabled,
  resolveLegacyOnStartLegsEnabled,
} from "../src/config/legacyOnStartLegs";

const AGENTS_DIR = path.join(process.cwd(), "src", "agents");

const ONSTART_ALLOWLIST: Record<string, string> = {
  "research-agent.ts": "#7895",
  "scheduled-agent.ts": "#7894",
};

/** Strip block + line comments so only executable text remains. */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Extract every onStart method body (brace-matched) from source. */
function onStartBodies(source: string): string[] {
  const bodies: string[] = [];
  const decl = /(?:override\s+)?async\s+onStart\s*\([^)]*\)[^{]*\{/g;
  let match: RegExpExecArray | null;
  while ((match = decl.exec(source)) !== null) {
    let depth = 1;
    let i = decl.lastIndex;
    while (i < source.length && depth > 0) {
      if (source[i] === "{") depth++;
      else if (source[i] === "}") depth--;
      i++;
    }
    bodies.push(source.slice(decl.lastIndex, i - 1));
  }
  return bodies;
}

describe("agent onStart is empty (#7893)", () => {
  const files = readdirSync(AGENTS_DIR).filter((f) => f.endsWith(".ts"));

  it("orchestrator onStart exists and is a no-op", () => {
    const source = readFileSync(path.join(AGENTS_DIR, "orchestrator.ts"), "utf8");
    const bodies = onStartBodies(source);
    expect(bodies).toHaveLength(1);
    expect(stripComments(bodies[0]).trim()).toBe("");
    for (const leg of [
      "ensureTables",
      "retireAsyncJobAlarmsOnStart",
      "recoverQueuedAsyncJobs",
      "recoverStaleRunningAsyncJobs",
      "migrateLegacyScreenSchedules",
      "sweepStaleAsyncJobs",
      "retireSystemScheduleAlarms",
      "liftLegacyChatMessages",
      "ensureFrameworkQueueIndexes",
      "reconcileCopilotScheduledTasks",
      "pruneSupersededDeclaredTaskAlarms",
    ]) {
      expect(bodies[0], leg).not.toContain(leg);
    }
  });

  it("every non-allowlisted agent onStart is a no-op", () => {
    for (const file of files) {
      if (file in ONSTART_ALLOWLIST) continue;
      const source = readFileSync(path.join(AGENTS_DIR, file), "utf8");
      for (const body of onStartBodies(source)) {
        expect(stripComments(body).trim(), file).toBe("");
      }
    }
  });

  it("allowlist names only the filed evacuations #7894/#7895", () => {
    expect(Object.values(ONSTART_ALLOWLIST).sort()).toEqual(["#7894", "#7895"]);
  });

  it("no DO CREATE TABLE in agent code", () => {
    for (const file of files) {
      const source = readFileSync(path.join(AGENTS_DIR, file), "utf8");
      expect(source, file).not.toMatch(/CREATE\s+TABLE/i);
    }
  });
});

describe("legacy onStart legs gate (#7893, removal #7897)", () => {
  it("defaults OFF with nothing configured", () => {
    expect(DEFAULT_LEGACY_ONSTART_LEGS_ENABLED).toBe(false);
    expect(resolveLegacyOnStartLegsEnabled({})).toBe(false);
    expect(legacyOnStartLegsSource({})).toBe("default");
  });

  it("managed setting beats env carrier beats default", () => {
    expect(
      resolveLegacyOnStartLegsEnabled({ managed: "true", env: "false" }),
    ).toBe(true);
    expect(
      resolveLegacyOnStartLegsEnabled({ managed: "false", env: "true" }),
    ).toBe(false);
    expect(resolveLegacyOnStartLegsEnabled({ env: "true" })).toBe(true);
    expect(legacyOnStartLegsSource({ managed: "true", env: "true" })).toBe(
      "managed",
    );
    expect(legacyOnStartLegsSource({ env: "true" })).toBe("env");
  });

  it("invalid values fall through, never enable by accident", () => {
    expect(parseLegacyOnStartLegsEnabled("yes")).toBeUndefined();
    expect(parseLegacyOnStartLegsEnabled(1)).toBeUndefined();
    expect(
      resolveLegacyOnStartLegsEnabled({ managed: "yes", env: "1" }),
    ).toBe(false);
  });

  it("names are externalized, not hardcoded at call sites", () => {
    expect(LEGACY_ONSTART_LEGS_SETTING_KEY).toBe(
      "orchestrator.legacyOnStartLegsEnabled",
    );
    expect(LEGACY_ONSTART_LEGS_ENV_VAR).toBe(
      "ORCHESTRATOR_LEGACY_ONSTART_LEGS_ENABLED",
    );
  });
});
