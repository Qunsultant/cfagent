/**
 * #7884 one job — SupraPub zero-DO pin (owner rule: no DOs at
 * all in SupraPub; D1/Flo/Tik only, no DO->D1 data migration).
 *
 * Pins:
 *  - no DO-shaped adapter/fallback remains in src/supra/suprapub
 *    (no DurableObject, idFromName, DO storage adapter, DO
 *    claims door, DO confirmation fallback, memory replay);
 *  - the deleted modules stay deleted;
 *  - replay + screening activity + confirmation stores are the
 *    D1 implementations, fail-closed when AGENT_DB is unbound.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createD1ReplayStore } from "../src/supra/suprapub/adapters/d1ReplayStore";
import { recordScreeningActivityD1 } from "../src/supra/suprapub/adapters/d1ScreeningActivity";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

const BANNED = [
  "DurableObject",
  "idFromName",
  "createDoSocialLedger",
  "DoStorageLike",
  "createDeliveryClaimsDoor",
  "createDoorDeliverySuppressor",
  "sharedMemoryReplayStore",
  "OrmReplayStore",
  "deliverSettingsChangeWebhook",
  "createSettingsChangeNotifier",
  "SettingsWebhookNamespace",
  "createSqlDeliverySuppressionStore",
  "recordScreeningActivity(",
];

describe("suprapub zero-DO (#7884)", () => {
  it("no DO-shaped code remains in the capability home", () => {
    const files = walk("src/supra/suprapub");
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const banned of BANNED) {
        expect(text.includes(banned), `${file} contains ${banned}`).toBe(false);
      }
    }
  });

  it("deleted DO modules stay deleted", () => {
    expect(existsSync("src/supra/suprapub/adapters/settingsWebhookNotify.ts")).toBe(false);
    expect(existsSync("src/supra/suprapub/doors/deliveryClaimsDoor.ts")).toBe(false);
  });

  it("replay claims fail closed without AGENT_DB (no memory fallback)", async () => {
    await expect(createD1ReplayStore({}).claim("n1", "test")).rejects.toMatchObject({
      code: "FAILURE_SETTINGS_STORE_UNAVAILABLE",
      context: { reason: expect.stringContaining("REPLAY_CLAIMS_D1_UNBOUND") },
    });
  });

  it("screening activity is a named D1 skip without AGENT_DB", async () => {
    await expect(
      recordScreeningActivityD1({}, { userLogin: "u", kind: "delivery", summary: "s" }),
    ).resolves.toBeNull();
  });
});
