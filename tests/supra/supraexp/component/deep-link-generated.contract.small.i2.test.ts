// @vitest-environment node
/**
 * Issue #7494 — deep-link action catalog codegen drift gate.
 * Retired from flat tests/deep_link_codegen_drift_7494.test.ts into
 * the mirrored generated suite (#8645, check (r) #8643), titles
 * preserved; the generator is in the gen:all/gen:check set.
 *
 * The generated catalog (src/client/deepLinks.generated.ts) is derived
 * from the registry (src/supra/supraexp/config/nav-config.json `deepLinkSurfaces`) by
 * `npm run deep-links:gen`. This test fails the build if the checked-in
 * file drifts from the generator — forgetting to regenerate is impossible
 * to ship — and pins the two schedules action ids whose absence was the
 * original drift (`create` was a live view with no registry entry).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { generateDeepLinkCatalogSource } from "../../../../scripts/generate/generate-deep-link-catalog.mjs";
import { actionHref, actionLink } from "../../../../src/client/deepLinks";
import {
  SCHEDULES_HOME_VIEWS,
  parseSchedulesDeepLink,
} from "../../../../src/client/schedulesHomeView";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const CONFIG_PATH = path.join(ROOT, "src", "supra", "supraexp", "config", "nav-config.json");
const GENERATED_PATH = path.join(ROOT, "src", "client", "deepLinks.generated.ts");

describe("deep-link action catalog codegen drift (#7494)", () => {
  it("keeps deepLinks.generated.ts synchronized with nav-config.json deepLinkSurfaces", () => {
    const navConfig = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    const expected = generateDeepLinkCatalogSource(navConfig);
    const actual = readFileSync(GENERATED_PATH, "utf8");
    expect(actual, "deep-link catalog drifted — run `npm run deep-links:gen`").toBe(expected);
  });

  it("registers the schedules action ids (create was live but unregistered before #7494)", () => {
    const generated = readFileSync(GENERATED_PATH, "utf8");
    expect(generated).toContain('"schedules:create"');
    expect(generated).toContain('"schedules:trigger-now"');
  });
});

// Retired from flat tests/action_deep_links_7494.test.ts on generated
// equivalence (#8645, check (r) #8643), titles preserved.
function schedulesSurface(): { values: string[] } {
  const navConfig = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as {
    deepLinkSurfaces: Array<{ surface: string; values: string[] }>;
  };
  const found = navConfig.deepLinkSurfaces.find((s) => s.surface === "schedules");
  if (!found) throw new Error("schedules surface missing from nav-config.json");
  return found;
}

describe("action deep links (#7494)", () => {
  it("registers exactly the live schedules views, in tab order (no unregistered live view)", () => {
    expect(schedulesSurface().values).toEqual([...SCHEDULES_HOME_VIEWS]);
  });

  it("builds the schedules action hrefs from the generated catalog", () => {
    expect(actionHref("schedules:create")).toBe(
      "?tab=schedules&view=create&action=schedules%3Acreate",
    );
    expect(actionHref("schedules:trigger-now")).toBe(
      "?tab=schedules&view=trigger-now&action=schedules%3Atrigger-now",
    );
    expect(actionHref("schedules:trigger-now", { schedule: "sched-1" })).toBe(
      "?tab=schedules&view=trigger-now&action=schedules%3Atrigger-now&schedule=sched-1",
    );
    expect(actionHref("schedules:trigger-now", { scope: "options" })).toBe(
      "?tab=schedules&view=trigger-now&action=schedules%3Atrigger-now&scope=options",
    );
  });

  it("resolves the trigger-now deep link, including schedule + scope params", () => {
    expect(
      parseSchedulesDeepLink("?tab=schedules&view=trigger-now&action=schedules%3Atrigger-now"),
    ).toEqual(
      expect.objectContaining({
        view: "trigger-now",
        scheduleId: null,
        scope: null,
        unknownView: null,
      }),
    );
    expect(
      parseSchedulesDeepLink("?tab=schedules&view=trigger-now&schedule=sched-1&scope=options"),
    ).toEqual(
      expect.objectContaining({
        view: "trigger-now",
        scheduleId: "sched-1",
        scope: "options",
      }),
    );
    expect(parseSchedulesDeepLink("?tab=schedules&view=trigger-now&scope=bogus").scope).toBeNull();
  });

  it("keeps the row and bulk trigger destinations on the same surface", () => {
    expect(actionLink("schedules:trigger-now", { schedule: "sched-1" })).toEqual({
      tab: "schedules",
      view: "trigger-now",
      params: { schedule: "sched-1" },
    });
  });
});
