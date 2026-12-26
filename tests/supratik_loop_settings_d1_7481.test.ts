// @vitest-environment node
/**
 * Issue #7481 (#6861) — the agentic-loop settings live in D1:
 *  - `agent_schedule_loop_settings` (migration 0005), one row per
 *    login, via the D1 adapter — the per-login OrchestratorAgent DO
 *    `mas_settings` key is never read or written for this entry.
 *  - Async resolution/write through the ONE resolver
 *    (`resolveAgentConfigAsync` / `writeAgentConfigValueAsync`),
 *    reusing the entry's `parseStored` / `parseWriteValue`, so the
 *    D1 home cannot drift the value domain or the fail-closed
 *    behavior (absent/malformed → null; `enabled: false` is the
 *    owner kill switch; no code defaults).
 *  - The D1 table starts empty (NO-COPY): pre-cutover DO rows are
 *    not copied; owners re-enter via the config door.
 */
import { describe, it, expect } from "vitest";
import { MockD1Database } from "./mock-d1";
import {
  createD1AgentScheduleLoopSettingsAdapter,
  type D1AgentScheduleLoopSettingsAdapter,
} from "../src/supra/supratik/adapters/d1AgentScheduleLoopSettingsAdapter";
import {
  AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
  AGENT_SCHEDULE_LOOP_SETTINGS_KEY,
} from "../src/supra/supratik/config/agentScheduleLoopSettings";
import {
  getAgentConfigEntry,
  resolveAgentConfigAsync,
  writeAgentConfigValueAsync,
  AGENT_CONFIG_INVALID_VALUE,
  AGENT_CONFIG_WRITE_UNAVAILABLE,
} from "../src/services/agentConfigResolver";

const mockDb = () => new MockD1Database() as unknown as D1Database;

const validRaw = JSON.stringify({
  enabled: true,
  maxTurns: 4,
  maxDurationMs: 30_000,
  maxModelTokens: 2_000,
});

const identity = { className: "ScheduledAgent" };

function asyncDeps(adapter: D1AgentScheduleLoopSettingsAdapter, login: string) {
  return {
    readSettingRaw: () => null,
    readSettingRawAsync: () => adapter.getRaw(login),
    writeSettingAsync: (_key: string, value: string) =>
      adapter.setRaw(login, value),
  };
}

describe("loop-settings D1 home (#7481)", () => {
  it("entry is D1-backed", () => {
    expect(
      getAgentConfigEntry(AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY)?.storedBackend,
    ).toBe("d1");
  });

  it("fresh D1 starts empty (NO-COPY: nothing is seeded)", async () => {
    const adapter = createD1AgentScheduleLoopSettingsAdapter({ d1: mockDb() });
    expect(await adapter.getRaw("OpenAIMP")).toBeNull();
  });

  it("adapter round-trips the raw JSON per login, last write wins", async () => {
    const adapter = createD1AgentScheduleLoopSettingsAdapter({ d1: mockDb() });
    await adapter.setRaw("OpenAIMP", validRaw);
    expect(await adapter.getRaw("OpenAIMP")).toBe(validRaw);
    // A second login is isolated.
    expect(await adapter.getRaw("other-login")).toBeNull();
    // A later write replaces the value.
    const disabled = JSON.stringify({
      enabled: false,
      maxTurns: 2,
      maxDurationMs: 10_000,
      maxModelTokens: 500,
    });
    await adapter.setRaw("OpenAIMP", disabled);
    expect(await adapter.getRaw("OpenAIMP")).toBe(disabled);
  });

  it("async resolution reads the stored value from D1 (source stored)", async () => {
    const adapter = createD1AgentScheduleLoopSettingsAdapter({ d1: mockDb() });
    await adapter.setRaw("OpenAIMP", validRaw);
    const result = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      { ...asyncDeps(adapter, "OpenAIMP"), env: null },
    );
    expect(result.value).toEqual({
      enabled: true,
      maxTurns: 4,
      maxDurationMs: 30_000,
      maxModelTokens: 2_000,
    });
    expect(result.source).toBe("stored");
    expect(result.issues).toEqual([]);
  });

  it("async resolution fails closed when settings are absent or malformed", async () => {
    const adapter = createD1AgentScheduleLoopSettingsAdapter({ d1: mockDb() });
    const absent = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      { ...asyncDeps(adapter, "OpenAIMP"), env: null },
    );
    expect(absent.value).toBeNull();
    expect(absent.issues).toEqual([]);

    await adapter.setRaw(
      "OpenAIMP",
      JSON.stringify({
        enabled: true,
        maxTurns: 0,
        maxDurationMs: 30_000,
        maxModelTokens: 2_000,
      }),
    );
    const malformed = await resolveAgentConfigAsync(
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      { ...asyncDeps(adapter, "OpenAIMP"), env: null },
    );
    expect(malformed.value).toBeNull();
    expect(malformed.issues).not.toHaveLength(0);
  });

  it("async write door round-trips through D1 and refuses invalid values", async () => {
    const adapter = createD1AgentScheduleLoopSettingsAdapter({ d1: mockDb() });
    const written = await writeAgentConfigValueAsync(
      {
        ...asyncDeps(adapter, "OpenAIMP"),
        env: null,
        actor: "OpenAIMP",
      },
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      validRaw,
    );
    expect(written.ok).toBe(true);
    if (written.ok) {
      expect(written.key).toBe(AGENT_SCHEDULE_LOOP_SETTINGS_KEY);
      expect(written.resolution.value).toEqual({
        enabled: true,
        maxTurns: 4,
        maxDurationMs: 30_000,
        maxModelTokens: 2_000,
      });
    }
    expect(await adapter.getRaw("OpenAIMP")).toBe(validRaw);

    const refused = await writeAgentConfigValueAsync(
      {
        ...asyncDeps(adapter, "OpenAIMP"),
        env: null,
        actor: "OpenAIMP",
      },
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      JSON.stringify({ enabled: true, maxTurns: 0 }),
    );
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toBe(AGENT_CONFIG_INVALID_VALUE);
    // The refused write stored nothing new.
    expect(await adapter.getRaw("OpenAIMP")).toBe(validRaw);
  });

  it("async write refuses when no D1 writer is offered (fail closed, no DO fall-back)", async () => {
    const refused = await writeAgentConfigValueAsync(
      {
        readSettingRaw: () => null,
        env: null,
        actor: "OpenAIMP",
      },
      AGENT_SCHEDULE_LOOP_SETTINGS_ENTRY,
      identity,
      validRaw,
    );
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toBe(AGENT_CONFIG_WRITE_UNAVAILABLE);
  });

  it("D1 factory fails closed when AGENT_DB is unbound", () => {
    expect(() =>
      createD1AgentScheduleLoopSettingsAdapter({ d1: undefined }),
    ).toThrow(/AGENT_DB is not bound/);
  });
});
