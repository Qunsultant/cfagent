// @vitest-environment node
/**
 * #6983 Phase 5 — the one mode vocabulary: the generic switch
 * mechanism (`src/config/modeSwitch.ts`).
 *
 * Pins the walk semantics every one of the 17 mode-switch
 * families now resolves through: first non-blank level wins in
 * run > session > user > runtime > env > file > builtin order;
 * an invalid winning value fails closed to the builtin with no
 * fall-through; every level blank resolves to the builtin with
 * source "builtin". The per-family suites keep pinning their own
 * answers; this suite pins the mechanism itself, so a second
 * walk cannot drift in unnoticed.
 */
import { describe, expect, it } from "vitest";
import {
  MODE_CASCADE,
  levelsForSwitch,
  levelsFromOutcome,
  normalizeSwitchString,
  resolveSwitchWalk,
  resolveSwitchWithRun,
  type ResolvedSwitch,
  type ScopeLevels,
  type ScopedModes,
} from "../src/config/modeSwitch";

const normalizeSurface = (raw: unknown) =>
  normalizeSwitchString(raw, ["mcp", "rest"]) as
    | "mcp"
    | "rest"
    | "invalid"
    | null;

describe("modeSwitch walk (#6983)", () => {
  it("walks run > session > user > runtime > env > file > builtin", () => {
    const levels: ScopeLevels = {
      run: undefined,
      session: " ",
      user: "REST",
      runtime: "mcp",
      env: "mcp",
      file: "mcp",
    };
    expect(resolveSwitchWalk(levels, normalizeSurface, "rest")).toEqual({
      mode: "rest",
      invalid: false,
      raw: "REST",
      source: "user",
    });
    expect(
      resolveSwitchWalk(
        { run: "mcp", session: "rest", user: "rest", runtime: "rest", env: "rest", file: "rest" },
        normalizeSurface,
        "rest",
      ),
    ).toEqual({ mode: "mcp", invalid: false, raw: "mcp", source: "run" });
    expect(
      resolveSwitchWalk(
        { runtime: "mcp", env: "rest", file: "rest" },
        normalizeSurface,
        "rest",
      ),
    ).toEqual({ mode: "mcp", invalid: false, raw: "mcp", source: "runtime" });
    expect(resolveSwitchWalk({ file: "mcp" }, normalizeSurface, "rest")).toEqual({
      mode: "mcp",
      invalid: false,
      raw: "mcp",
      source: "file",
    });
    expect(
      resolveSwitchWalk({ file: "mcp", env: "rest" }, normalizeSurface, "rest"),
    ).toEqual({ mode: "rest", invalid: false, raw: "rest", source: "env" });
  });

  it("all blank resolves to the builtin with source builtin", () => {
    expect(
      resolveSwitchWalk(
        { run: "  ", session: undefined, user: null, env: "" },
        normalizeSurface,
        "rest",
      ),
    ).toEqual({ mode: "rest", invalid: false, raw: undefined, source: "builtin" });
  });

  it("an invalid winning value fails closed with no fall-through", () => {
    const onInvalid: Array<[string, string | undefined]> = [];
    const resolved = resolveSwitchWalk(
      { run: undefined, session: "bogus", user: "mcp", env: "mcp" },
      normalizeSurface,
      "rest",
      (source, raw) => {
        onInvalid.push([source, raw]);
      },
    );
    expect(resolved).toEqual({
      mode: "rest",
      invalid: true,
      raw: "bogus",
      source: "session",
    });
    expect(onInvalid).toEqual([["session", "bogus"]]);
  });

  it("a non-string winning value is invalid, not blank", () => {
    expect(
      resolveSwitchWalk({ env: 42 }, normalizeSurface, "rest"),
    ).toEqual({ mode: "rest", invalid: true, raw: undefined, source: "env" });
  });

  it("the cascade is the OtelResolutionSource order", () => {
    expect([...MODE_CASCADE]).toEqual([
      "run",
      "session",
      "user",
      "runtime",
      "env",
      "file",
      "builtin",
    ]);
  });

  it("levelsForSwitch builds the level set from a scoped carrier", () => {
    const scoped: ScopedModes<{ create?: unknown; confirm?: unknown }> = {
      session: { create: "mcp" },
      user: { confirm: "rest" },
    };
    expect(levelsForSwitch(scoped, "create", undefined, "rest")).toEqual({
      run: undefined,
      session: "mcp",
      user: undefined,
      runtime: undefined,
      env: "rest",
      file: undefined,
    });
    expect(
      levelsForSwitch(scoped, "confirm", "mcp", "rest", { runtime: "rest", file: "mcp" }),
    ).toEqual({
      run: "mcp",
      session: undefined,
      user: "rest",
      runtime: "rest",
      env: "rest",
      file: "mcp",
    });
  });

  it("resolveSwitchWithRun applies a run override on a resolved base", () => {
    const base: ResolvedSwitch<"mcp" | "rest"> = {
      mode: "rest",
      invalid: false,
      raw: "rest",
      source: "env",
    };
    expect(resolveSwitchWithRun(base, undefined, normalizeSurface, "rest")).toBe(base);
    expect(resolveSwitchWithRun(base, "mcp", normalizeSurface, "rest")).toEqual({
      mode: "mcp",
      invalid: false,
      raw: "mcp",
      source: "run",
    });
    expect(resolveSwitchWithRun(base, "bogus", normalizeSurface, "rest")).toEqual({
      mode: "rest",
      invalid: true,
      raw: "bogus",
      source: "run",
    });
    expect(resolveSwitchWithRun(base, "  ", normalizeSurface, "rest")).toBe(base);
  });
});

describe("resolveSwitchWalk with a non-mode value field (OTEL/screener TField)", () => {
  const normalizeOnOff = (raw: unknown) =>
    normalizeSwitchString(raw, ["on", "off"]) as "on" | "off" | "invalid" | null;
  it("resolves into the named field and reports source", () => {
    expect(
      resolveSwitchWalk({ env: "on" }, normalizeOnOff, "off", undefined, "enabled"),
    ).toEqual({ enabled: "on", invalid: false, raw: "on", source: "env" });
    expect(
      resolveSwitchWalk({}, normalizeOnOff, "off", undefined, "enabled"),
    ).toEqual({ enabled: "off", invalid: false, raw: undefined, source: "builtin" });
    expect(
      resolveSwitchWalk({ run: "bogus" }, normalizeOnOff, "off", undefined, "enabled"),
    ).toEqual({ enabled: "off", invalid: true, raw: "bogus", source: "run" });
  });
  it("resolveSwitchWithRun keeps the section field", () => {
    const base = resolveSwitchWalk({ env: "on" }, normalizeOnOff, "off", undefined, "enabled");
    expect(resolveSwitchWithRun(base, "off", normalizeOnOff, "off", undefined, "enabled")).toEqual({
      enabled: "off",
      invalid: false,
      raw: "off",
      source: "run",
    });
    expect(resolveSwitchWithRun(base, "  ", normalizeOnOff, "off", undefined, "enabled")).toBe(base);
  });
});

describe("levelsFromOutcome (section -> levels rebuild)", () => {
  const normalizeSurface = (raw: unknown) =>
    normalizeSwitchString(raw, ["mcp", "rest"]) as "mcp" | "rest" | "invalid" | null;
  it("rebuilds the winning level so a re-walk answers identically", () => {
    const section = resolveSwitchWalk({ env: "  REST " }, normalizeSurface, "mcp");
    expect(section).toEqual({ mode: "rest", invalid: false, raw: "  REST ", source: "env" });
    expect(levelsFromOutcome(section, undefined)).toEqual({ run: undefined, env: "  REST " });
    expect(resolveSwitchWalk(levelsFromOutcome(section, "mcp"), normalizeSurface, "mcp")).toEqual({
      mode: "mcp",
      invalid: false,
      raw: "mcp",
      source: "run",
    });
    expect(resolveSwitchWalk(levelsFromOutcome(section, undefined), normalizeSurface, "mcp")).toEqual(section);
  });
  it("an invalid outcome with a string raw rebuilds invalid", () => {
    const section = resolveSwitchWalk({ run: "bogus", env: "rest" }, normalizeSurface, "mcp");
    expect(section.invalid).toBe(true);
    expect(resolveSwitchWalk(levelsFromOutcome(section, undefined), normalizeSurface, "mcp")).toEqual(section);
  });
  it("a builtin outcome rebuilds to run-only (the caller legacy governs)", () => {
    const section = resolveSwitchWalk({}, normalizeSurface, "mcp");
    expect(levelsFromOutcome(section, undefined)).toEqual({ run: undefined });
    expect(resolveSwitchWalk(levelsFromOutcome(section, undefined), normalizeSurface, "rest")).toEqual({
      mode: "rest",
      invalid: false,
      raw: undefined,
      source: "builtin",
    });
  });
  it("a non-string winning value rebuilds from the value field", () => {
    const normalizeOnOff = (raw: unknown) =>
      normalizeSwitchString(raw, ["on", "off"]) as "on" | "off" | "invalid" | null;
    const section = resolveSwitchWalk({ file: "on" }, normalizeOnOff, "off", undefined, "enabled");
    expect(levelsFromOutcome(section, undefined, "enabled")).toEqual({ run: undefined, file: "on" });
  });
});
