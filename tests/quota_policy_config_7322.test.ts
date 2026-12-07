/**
 * Issue #7322 — the user request quota policy is externalized onto
 * the SupraSet config layer: one canonical definition, one key list,
 * one validator, one resolution path settings > env > recorded
 * default, UX-manageable through the quota settings route + panel.
 * Effective limits are UNCHANGED (10/70/300); no tier mapping.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_USER_REQUEST_QUOTA,
  QUOTA_POLICY_DEFAULTS,
  QUOTA_POLICY_SETTING_KEYS,
  readUserRequestQuotaSettings,
  validateUserRequestQuotaSetting,
} from "../src/supra/supraflo/config/quotaPolicy";
import {
  checkAndChargeUserRequestQuota,
  quotaExceededDetails,
  resolveUserRequestQuota,
  UserRequestQuotaExceededError,
} from "../src/security/userRequestQuota";
import { createInMemoryUserRequestQuotaPort } from "../src/data/createUserRequestQuotaPorts";

describe("#7322 quota policy config layer", () => {
  it("defines exactly the four quota keys, once", () => {
    expect([...QUOTA_POLICY_SETTING_KEYS]).toEqual([
      "quota.enabled",
      "quota.daily",
      "quota.weekly",
      "quota.monthly",
    ]);
  });

  it("recorded defaults are unchanged: enabled, daily 10, weekly 70, monthly 300", () => {
    expect(DEFAULT_USER_REQUEST_QUOTA).toEqual({
      enabled: true,
      daily: 10,
      weekly: 70,
      monthly: 300,
    });
  });

  it("defaults record is derived from the canonical definition — never a second literal set", () => {
    expect(QUOTA_POLICY_DEFAULTS).toEqual({
      "quota.enabled": String(DEFAULT_USER_REQUEST_QUOTA.enabled ? 1 : 0),
      "quota.daily": String(DEFAULT_USER_REQUEST_QUOTA.daily),
      "quota.weekly": String(DEFAULT_USER_REQUEST_QUOTA.weekly),
      "quota.monthly": String(DEFAULT_USER_REQUEST_QUOTA.monthly),
    });
  });

  it("reader builds the settings map from a reader, skipping absent keys", () => {
    const stored = new Map([["quota.daily", "25"]]);
    const settings = readUserRequestQuotaSettings((key) => stored.get(key) ?? null);
    expect(settings).toEqual({ "quota.daily": "25" });
    expect(readUserRequestQuotaSettings(() => null)).toEqual({});
  });

  it("validator refuses unknown keys by name", () => {
    expect(validateUserRequestQuotaSetting("quota.nope", "1")).toContain("quota.nope");
    expect(validateUserRequestQuotaSetting("pipeline.daily", "1")).toContain("pipeline.daily");
  });

  it("validator refuses empty values by name", () => {
    for (const key of QUOTA_POLICY_SETTING_KEYS) {
      expect(validateUserRequestQuotaSetting(key, "")).toContain(key);
      expect(validateUserRequestQuotaSetting(key, "   ")).toContain(key);
    }
  });

  it("validator refuses non-integer, zero, and negative limits by name", () => {
    for (const key of ["quota.daily", "quota.weekly", "quota.monthly"]) {
      expect(validateUserRequestQuotaSetting(key, "0")).toContain(key);
      expect(validateUserRequestQuotaSetting(key, "-1")).toContain(key);
      expect(validateUserRequestQuotaSetting(key, "1.5")).toContain(key);
      expect(validateUserRequestQuotaSetting(key, "abc")).toContain(key);
    }
  });

  it("validator accepts any whole number >= 1 and true/false for enabled", () => {
    expect(validateUserRequestQuotaSetting("quota.daily", "1")).toBeNull();
    expect(validateUserRequestQuotaSetting("quota.daily", "10000")).toBeNull();
    expect(validateUserRequestQuotaSetting("quota.enabled", "1")).toBeNull();
    expect(validateUserRequestQuotaSetting("quota.enabled", "false")).toBeNull();
    expect(validateUserRequestQuotaSetting("quota.enabled", "maybe")).toContain("quota.enabled");
  });
});

describe("#7322 quota resolution precedence (settings > env > recorded default)", () => {
  it("no settings, no env: the recorded defaults govern (limits unchanged)", () => {
    const resolved = resolveUserRequestQuota({});
    expect(resolved).toMatchObject({ enabled: true, daily: 10, weekly: 70, monthly: 300 });
    expect(resolved.invalid).toEqual([]);
  });

  it("env beats the recorded default", () => {
    const resolved = resolveUserRequestQuota({ USER_REQUEST_QUOTA_DAILY: "5" });
    expect(resolved.daily).toBe(5);
    expect(resolved).toMatchObject({ weekly: 70, monthly: 300 });
  });

  it("settings beat env", () => {
    const resolved = resolveUserRequestQuota(
      { USER_REQUEST_QUOTA_DAILY: "5", USER_REQUEST_QUOTA_WEEKLY: "20" },
      { "quota.daily": "25" },
    );
    expect(resolved).toMatchObject({ daily: 25, weekly: 20, monthly: 300 });
  });

  it("settings beat env for enabled", () => {
    expect(
      resolveUserRequestQuota({ USER_REQUEST_QUOTA_ENABLED: "false" }, { "quota.enabled": "1" })
        .enabled,
    ).toBe(true);
    expect(
      resolveUserRequestQuota({ USER_REQUEST_QUOTA_ENABLED: "true" }, { "quota.enabled": "0" })
        .enabled,
    ).toBe(false);
  });

  it("an invalid settings value falls back (to env, then default) and is named, never 0 or unlimited", () => {
    const resolved = resolveUserRequestQuota(
      { USER_REQUEST_QUOTA_DAILY: "7" },
      { "quota.daily": "0", "quota.weekly": "abc" },
    );
    expect(resolved).toMatchObject({ daily: 7, weekly: 70, monthly: 300 });
    expect(resolved.invalid).toContain("quota.daily");
    expect(resolved.invalid).toContain("quota.weekly");
  });

  it("an unrecognized settings enabled value fails closed to enforced and is named", () => {
    const resolved = resolveUserRequestQuota({}, { "quota.enabled": "maybe" });
    expect(resolved.enabled).toBe(true);
    expect(resolved.invalid).toContain("quota.enabled");
  });

  it("missing config refuses by name: no settings, no env, no recorded default", () => {
    expect(() => resolveUserRequestQuota({}, {}, {})).toThrow("quota.daily");
    expect(() =>
      resolveUserRequestQuota({}, {}, { daily: 10, weekly: 70, monthly: 300 }),
    ).toThrow("quota.enabled");
    expect(() =>
      resolveUserRequestQuota({}, {}, { enabled: true, daily: 10, weekly: 70 }),
    ).toThrow("quota.monthly");
  });
});

describe("#7322 stored settings govern the gate", () => {
  it("a stored daily limit of 2 refuses the third run, error carrying limit 2", () => {
    const policy = resolveUserRequestQuota({}, { "quota.daily": "2" });
    expect(policy.daily).toBe(2);
    const port = createInMemoryUserRequestQuotaPort();
    const nowMs = Date.UTC(2026, 11, 7, 17, 0, 0); // Mon 2026-12-07 17:00 UTC
    const charge = (runId: string) =>
      checkAndChargeUserRequestQuota({
        port,
        policy,
        tenantId: "alice",
        userLogin: "alice",
        kind: "screen",
        runId,
        nowMs,
      });
    charge("run-1");
    charge("run-2");
    let thrown: unknown;
    try {
      charge("run-3");
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(UserRequestQuotaExceededError);
    expect(quotaExceededDetails(thrown)?.limit).toBe(2);
    expect(quotaExceededDetails(thrown)?.window).toBe("daily");
  });
});
