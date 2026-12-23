import { describe, expect, it } from "vitest";
import {
  AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
  AGENT_SCHEDULE_LOOP_SETTINGS_KEY,
} from "../src/supra/supratik/config/agentScheduleLoopSettings";
import {
  resolveAgentConfig,
  resolveAgentConfigAsync,
} from "../src/services/agentConfigResolver";

describe("agentic-loop owner settings", () => {
  it("resolves configured bounds and kill-switch state from the stored layer", async () => {
    const raw = JSON.stringify({
      enabled: true,
      maxTurns: 4,
      maxDurationMs: 30_000,
      maxModelTokens: 2_000,
    });
    // Issue #7481 — the entry is D1-backed, so it resolves through
    // the async resolver; the sync resolver fails the stored layer
    // closed by name for D1 entries (never a DO read).
    const result = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      { className: "ScheduledAgent" },
      {
        readSettingRawAsync: (key) =>
          Promise.resolve(key === AGENT_SCHEDULE_LOOP_SETTINGS_KEY ? raw : null),
      },
    );
    expect(result.value).toEqual({
      enabled: true,
      maxTurns: 4,
      maxDurationMs: 30_000,
      maxModelTokens: 2_000,
    });
    expect(result.issues).toEqual([]);
  });

  it("fails closed when settings are absent or malformed", async () => {
    const identity = { className: "ScheduledAgent" };
    const absent = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      {
        readSettingRawAsync: () => Promise.resolve(null),
      },
    );
    const malformed = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      {
        readSettingRawAsync: (key) =>
          Promise.resolve(
            key === AGENT_SCHEDULE_LOOP_SETTINGS_KEY
              ? JSON.stringify({
                  enabled: true,
                  maxTurns: 0,
                  maxDurationMs: 30_000,
                  maxModelTokens: 2_000,
                })
              : null,
          ),
      },
    );
    expect(absent.value).toBeNull();
    expect(malformed.value).toBeNull();
    expect(malformed.issues).not.toHaveLength(0);
  });

  it("sync resolution names the D1 stored layer as unavailable (never a DO read)", () => {
    const raw = JSON.stringify({
      enabled: true,
      maxTurns: 4,
      maxDurationMs: 30_000,
      maxModelTokens: 2_000,
    });
    const result = resolveAgentConfig(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      { className: "ScheduledAgent" },
      {
        readSettingRaw: (key) =>
          key === AGENT_SCHEDULE_LOOP_SETTINGS_KEY ? raw : null,
      },
    );
    expect(result.value).toBeNull();
    expect(result.issues.join(" ")).toContain("resolveAgentConfigAsync");
  });
});
