/**
 * Issue #3922 — the screener ND gate's stored layer, wired into
 * its production hosts (follow-on of #3741).
 *
 * #3741 gave the `screenerNdMode` entry of the one resolver a
 * stored layer (mas_settings `screener_nd_mode:<class>`, then the
 * bare key) but the gate's production hosts never supplied a
 * settings reader, so the layer was inert: every host resolved
 * env-only. This suite pins the wiring contract:
 *
 * - A host that supplies a reader resolves through the full
 *   layered entry: a stored value flips the gate with source
 *   "stored", no code change.
 * - A host whose reader finds no stored value resolves
 *   byte-identically to the env-only resolution (the production
 *   behavior until an operator writes the setting).
 * - The REST admission helpers and the workflow-start backstop
 *   take the reader as an optional carrier; without one they
 *   behave exactly as the #2530 suites pin.
 */

import { describe, expect, it } from "vitest";
import {
  resolveScreenerNdGate,
  resolveScreenerNdGateForHost,
  SCREENER_ND_AGENT_CLASS,
  SCREENER_ND_MODE_SWITCH,
  screenerNdModeSettingKey,
} from "../src/config/screenerModes";
import {
  admitScreenModeSelection,
  screenModeSelectionFromFields,
  tryStartScreenerWorkflow,
} from "../src/supra/supraflo/workflows/screenerWorkflowRoutes";
import type { WorkflowJobCommand } from "../src/supra/supraflo/ports/workflowPorts";

const ND_INTENT = "momentum names with improving earnings";

/** A settings reader over a plain record (the mas_settings shape). */
function readerFrom(values: Record<string, string>): (key: string) => string | null {
  return (key) => values[key] ?? null;
}

/* ------------------------------------------------------------------ */
/* The host gate helper: full layered resolution, source named         */
/* ------------------------------------------------------------------ */

describe("resolveScreenerNdGateForHost (#3922)", () => {
  it("a stored value flips the gate with source \"stored\" — env on, stored off refuses", async () => {
    const resolved = await resolveScreenerNdGateForHost({
      env: { SCREENER_ND_MODE: "on" },
      readSettingRaw: readerFrom({ [screenerNdModeSettingKey(SCREENER_ND_AGENT_CLASS)]: "off" }),
    });
    expect(resolved.enabled).toBe(false);
    expect(resolved.source).toBe("stored");
  });

  it("a stored value flips the gate the other way — env unset, stored on admits", async () => {
    const resolved = await resolveScreenerNdGateForHost({
      env: {},
      readSettingRaw: readerFrom({ screener_nd_mode: "on" }),
    });
    expect(resolved.enabled).toBe(true);
    expect(resolved.source).toBe("stored");
  });

  it("the class-scoped stored key wins over the bare tenant key", async () => {
    const resolved = await resolveScreenerNdGateForHost({
      env: {},
      readSettingRaw: readerFrom({
        screener_nd_mode: "on",
        [screenerNdModeSettingKey(SCREENER_ND_AGENT_CLASS)]: "off",
      }),
    });
    expect(resolved.enabled).toBe(false);
    expect(resolved.source).toBe("stored");
  });

  it("no stored value → byte-identical to the env-only resolution, across the env matrix", async () => {
    const envs: Array<Record<string, unknown>> = [
      {},
      { SCREENER_ND_MODE: "on" },
      { SCREENER_ND_MODE: "off" },
      { SCREENER_ND_MODE: "banana" },
      { SCREENER_ND_MODE: " ON " },
      { SCREENER_ND_MODE: "" },
    ];
    for (const env of envs) {
      const viaHost = await resolveScreenerNdGateForHost({ env, readSettingRaw: () => null });
      const envOnly = resolveScreenerNdGate(env[SCREENER_ND_MODE_SWITCH]);
      expect({ enabled: viaHost.enabled, invalid: viaHost.invalid, raw: viaHost.raw }).toEqual({
        enabled: envOnly.enabled,
        invalid: envOnly.invalid,
        raw: envOnly.raw,
      });
      const withoutReader = await resolveScreenerNdGateForHost({ env });
      expect({ enabled: withoutReader.enabled, invalid: withoutReader.invalid, raw: withoutReader.raw }).toEqual({
        enabled: envOnly.enabled,
        invalid: envOnly.invalid,
        raw: envOnly.raw,
      });
    }
  });

  it("a malformed stored value never enables and never blocks the env layer", async () => {
    const resolved = await resolveScreenerNdGateForHost({
      env: { SCREENER_ND_MODE: "on" },
      readSettingRaw: readerFrom({ screener_nd_mode: "banana" }),
    });
    expect(resolved.enabled).toBe(true);
    expect(resolved.source).toBe("env");
  });
});

/* #7838: mesh-door ND-reader harness retired with the door. */

describe("REST admission with a settings reader (#3922)", () => {
  it("stored off refuses an ND selection while the env flag is on", async () => {
    const sel = await screenModeSelectionFromFields(
      { SCREENER_ND_MODE: "on" },
      { screenMode: "non-deterministic", screenIntent: ND_INTENT },
      { readSettingRaw: readerFrom({ screener_nd_mode: "off" }) },
    );
    expect(sel.ok).toBe(false);
    if (!sel.ok) expect(sel.error).toMatch(/SCREENER_ND_MODE/);
  });

  it("stored on admits an ND selection while the env flag is unset", async () => {
    const sel = await screenModeSelectionFromFields(
      {},
      { screenMode: "non-deterministic", screenIntent: ND_INTENT },
      { readSettingRaw: readerFrom({ screener_nd_mode: "on" }) },
    );
    expect(sel).toEqual({ ok: true, screenMode: "non-deterministic", screenIntent: ND_INTENT });
  });

  it("admitScreenModeSelection forwards the reader and still strips the body fields", async () => {
    const body: { screenMode?: unknown; screenIntent?: unknown } = {
      screenMode: "non-deterministic",
      screenIntent: ND_INTENT,
    };
    const sel = await admitScreenModeSelection(
      { SCREENER_ND_MODE: "on" },
      "POST",
      body,
      new URLSearchParams(),
      { readSettingRaw: readerFrom({ screener_nd_mode: "off" }) },
    );
    expect(sel.ok).toBe(false);
    expect(body.screenMode).toBeUndefined();
    expect(body.screenIntent).toBeUndefined();
  });
});

function ndCommand(): WorkflowJobCommand {
  return {
    jobId: "job-3922",
    type: "run-screen",
    source: "manual",
    trigger: "manual",
    userLogin: "alice",
    role: "parent",
    tenantId: "tenant-1",
    shards: [{ shardId: "NASDAQ100", universe: "NASDAQ100" }],
    screenMode: "non-deterministic",
    screenIntent: ND_INTENT,
  } as WorkflowJobCommand;
}

describe("tryStartScreenerWorkflow backstop with a settings reader (#3922)", () => {
  it("stored off throws for an ND command even while the env flag is on", async () => {
    await expect(
      tryStartScreenerWorkflow({ SCREENER_ND_MODE: "on" } as never, ndCommand(), {
        readSettingRaw: readerFrom({ screener_nd_mode: "off" }),
      }),
    ).rejects.toThrow(/SCREENER_ND_MODE/);
  });

  it("stored on admits an ND command while the env flag is unset (port availability decides)", async () => {
    await expect(
      tryStartScreenerWorkflow({} as never, ndCommand(), {
        readSettingRaw: readerFrom({ screener_nd_mode: "on" }),
      }),
    ).resolves.toBeNull();
  });

  it("no reader → the env-only backstop, exactly as #2530 pins it", async () => {
    // Phase 3 (#6550): SCREENER_ND_MODE now resolves "on" from
    // environment.config.json (defaults.agent.screenerNdMode) when
    // the env is unset, so a bare env no longer means the gate is
    // closed. The closed-gate throw is pinned with an explicit off.
    await expect(tryStartScreenerWorkflow({ SCREENER_ND_MODE: "off" } as never, ndCommand())).rejects.toThrow(/SCREENER_ND_MODE/);
    await expect(
      tryStartScreenerWorkflow({ SCREENER_ND_MODE: "on" } as never, ndCommand()),
    ).resolves.toBeNull();
  });
});
