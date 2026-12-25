/**
 * #7885 (B1/C-Set, under #7579) — the SupraSet `pub` family
 * and deliver-job resolver precedence.
 *
 * The family declares once on the one settings contract
 * (pipeline/quota/pub); the existing settings door reads/writes
 * it with validation by name; deliver-job resolvers read
 * SupraSet > per-job env knob > recorded default, with
 * destination defaults never invented.
 */
import { describe, expect, it } from "vitest";
import {
  PUB_DELIVER_JOB_CHANNELS,
  PUB_DELIVER_JOB_SETTING_KEYS,
  PUB_RETRY_SETTING_DEFAULTS,
  PUB_RETRY_SETTING_KEYS,
  readSupraSetSettings,
  resolveSettingFamily,
  validatePubDeliverJobSetting,
  writeSupraSetSettings,
  type SupraSetSettingsStore,
} from "@supra/set";
import {
  DELIVER_CHANNELS,
  DELIVER_JOB_DEFAULTS,
  buildDeliverJobRegistry,
} from "@supra/pub/jobs";

function memoryStore(): SupraSetSettingsStore & { rows: Map<string, string> } {
  const rows = new Map<string, string>();
  return {
    rows,
    async listSettings(scopeId) {
      const out: Record<string, string> = {};
      for (const [k, v] of rows) {
        if (k.startsWith(`${scopeId}:`)) out[k.slice(scopeId.length + 1)] = v;
      }
      return out;
    },
    async setSetting(scopeId, key, value) {
      rows.set(`${scopeId}:${key}`, value);
    },
  };
}

const JOB = "yahoo-quotes-enrich-analyze-generate-deliver";
const ENV_PREFIX =
  "DELIVER_JOB_YAHOO_QUOTES_ENRICH_ANALYZE_GENERATE_DELIVER";

describe("SupraSet pub family (#7885)", () => {
  it("declares on the one contract with recorded defaults, destinations uninvented", () => {
    const family = resolveSettingFamily("pub");
    expect(family.owner).toBe("SupraPub");
    expect(family.keys).toEqual([...PUB_RETRY_SETTING_KEYS, ...PUB_DELIVER_JOB_SETTING_KEYS]);
    expect(family.defaults).toEqual({
      ...PUB_RETRY_SETTING_DEFAULTS,
      "pub.deliverJob.cadenceMinutes": "60",
      "pub.deliverJob.staleAfterMinutes": "180",
      "pub.deliverJob.channels": "slack,email,webhook,ux",
    });
    // One channel vocabulary: the settings list is the deliver list.
    expect([...PUB_DELIVER_JOB_CHANNELS]).toEqual([...DELIVER_CHANNELS]);
    expect(DELIVER_JOB_DEFAULTS).toEqual({
      cadenceMinutes: 60,
      staleAfterMinutes: 180,
    });
  });

  it("validator refuses by name: unknown key, bad minutes, unknown channel, empty", () => {
    expect(validatePubDeliverJobSetting("pub.nope", "1")).toContain(
      "unknown pub setting",
    );
    expect(
      validatePubDeliverJobSetting("pub.deliverJob.cadenceMinutes", "0"),
    ).toContain("must be 1 or more");
    expect(
      validatePubDeliverJobSetting("pub.deliverJob.staleAfterMinutes", "1.5"),
    ).toContain("whole number");
    expect(
      validatePubDeliverJobSetting("pub.deliverJob.channels", "slack,pigeon"),
    ).toContain("unknown channel: pigeon");
    expect(validatePubDeliverJobSetting("pub.deliverJob.emailTo", "  ")).toContain(
      "must not be empty",
    );
    expect(
      validatePubDeliverJobSetting("pub.deliverJob.channels", "slack,email"),
    ).toBeNull();
    expect(
      validatePubDeliverJobSetting("pub.deliverJob.slackChannel", "#ops"),
    ).toBeNull();
  });

  it("existing settings door round-trips the pub family; refused batch writes nothing", async () => {
    const store = memoryStore();
    const before = await readSupraSetSettings(store, "global", "pub");
    expect(before.settings).toEqual({});
    expect(before.defaults["pub.deliverJob.cadenceMinutes"]).toBe("60");

    const after = await writeSupraSetSettings(store, "global", "pub", {
      "pub.deliverJob.cadenceMinutes": "30",
      "pub.deliverJob.channels": "slack,ux",
    });
    expect(after.settings["pub.deliverJob.cadenceMinutes"]).toBe("30");
    expect(after.settings["pub.deliverJob.channels"]).toBe("slack,ux");

    await expect(
      writeSupraSetSettings(store, "global", "pub", {
        "pub.deliverJob.cadenceMinutes": "0",
        "pub.deliverJob.staleAfterMinutes": "90",
      }),
    ).rejects.toThrow("pub.deliverJob.cadenceMinutes must be 1 or more");
    const reread = await readSupraSetSettings(store, "global", "pub");
    expect(reread.settings["pub.deliverJob.cadenceMinutes"]).toBe("30");
    expect(reread.settings["pub.deliverJob.staleAfterMinutes"]).toBeUndefined();
  });
});

describe("deliver-job resolver precedence (#7885)", () => {
  it("recorded defaults when neither settings nor env speak (unchanged behaviour)", () => {
    const def = buildDeliverJobRegistry({}).get(JOB);
    expect(def?.cadenceMinutes).toBe(60);
    expect(def?.staleAfterMinutes).toBe(180);
    expect(def?.channels).toEqual(["slack", "email", "webhook", "ux"]);
    expect(def?.slackChannel).toBeNull();
    expect(def?.emailTo).toBeNull();
    expect(def?.webhookUrl).toBeNull();
  });

  it("per-job env knobs still resolve when settings are absent", () => {
    const def = buildDeliverJobRegistry({
      [`${ENV_PREFIX}_CADENCE_MINUTES`]: "15",
      [`${ENV_PREFIX}_CHANNELS`]: "email",
      [`${ENV_PREFIX}_EMAIL_TO`]: "env@example.com",
    }).get(JOB);
    expect(def?.cadenceMinutes).toBe(15);
    expect(def?.channels).toEqual(["email"]);
    expect(def?.emailTo).toBe("env@example.com");
  });

  it("SupraSet pub values win over env knobs and recorded defaults", () => {
    const def = buildDeliverJobRegistry(
      {
        [`${ENV_PREFIX}_CADENCE_MINUTES`]: "15",
        [`${ENV_PREFIX}_STALE_MINUTES`]: "45",
        [`${ENV_PREFIX}_CHANNELS`]: "email",
        [`${ENV_PREFIX}_SLACK_CHANNEL`]: "#env",
        [`${ENV_PREFIX}_EMAIL_TO`]: "env@example.com",
        [`${ENV_PREFIX}_WEBHOOK_URL`]: "https://hooks.example.com/env",
      },
      {
        "pub.deliverJob.cadenceMinutes": "30",
        "pub.deliverJob.staleAfterMinutes": "90",
        "pub.deliverJob.channels": "slack,ux",
        "pub.deliverJob.slackChannel": "#ops",
        "pub.deliverJob.emailTo": "ops@example.com",
        "pub.deliverJob.webhookUrl": "https://hooks.example.com/ops",
      },
    ).get(JOB);
    expect(def?.cadenceMinutes).toBe(30);
    expect(def?.staleAfterMinutes).toBe(90);
    expect(def?.channels).toEqual(["slack", "ux"]);
    expect(def?.slackChannel).toBe("#ops");
    expect(def?.emailTo).toBe("ops@example.com");
    expect(def?.webhookUrl).toBe("https://hooks.example.com/ops");
  });

  it("invalid stored minutes fall through to env/default; unknown stored channel refuses by name", () => {
    const def = buildDeliverJobRegistry(
      { [`${ENV_PREFIX}_CADENCE_MINUTES`]: "15" },
      { "pub.deliverJob.cadenceMinutes": "0" },
    ).get(JOB);
    expect(def?.cadenceMinutes).toBe(15);
    expect(() =>
      buildDeliverJobRegistry(
        {},
        { "pub.deliverJob.channels": "slack,pigeon" },
      ),
    ).toThrow('Unknown deliver channel "pigeon"');
  });
});
