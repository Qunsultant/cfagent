// @vitest-environment node
/**
 * Issue #7494 — every primary action gets its own deep link.
 *
 * Pins the mechanism, not the prose: the registry's schedules surface
 * lists exactly the live views (in tab order), the generated action ids
 * build the schedules URLs, and the trigger-now deep link parses with
 * its schedule + scope params. A view that exists in code but is missing
 * from the registry fails here — the `create` drift this issue fixes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { actionHref, actionLink } from "../src/client/deepLinks";
import {
  SCHEDULES_HOME_VIEWS,
  parseSchedulesDeepLink,
} from "../src/client/schedulesHomeView";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = path.join(ROOT, "src", "supra", "supraexp", "config", "nav-config.json");

function schedulesSurface(): { values: string[] } {
  const navConfig = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as {
    deepLinkSurfaces: Array<{ surface: string; values: string[] }>;
  };
  const found = navConfig.deepLinkSurfaces.find(
    (s) => s.surface === "schedules",
  );
  if (!found) throw new Error("schedules surface missing from nav-config.json");
  return found;
}

describe("action deep links (#7494)", () => {
  it("registers exactly the live schedules views, in tab order (no unregistered live view)", () => {
    expect(schedulesSurface().values).toEqual([...SCHEDULES_HOME_VIEWS]);
  });

  it("builds the schedules action hrefs from the generated catalog", () => {
    expect(actionHref("schedules:create")).toBe("?tab=schedules&view=create");
    expect(actionHref("schedules:trigger-now")).toBe(
      "?tab=schedules&view=trigger-now",
    );
    expect(
      actionHref("schedules:trigger-now", { schedule: "sched-1" }),
    ).toBe("?tab=schedules&view=trigger-now&schedule=sched-1");
    expect(actionHref("schedules:trigger-now", { scope: "options" })).toBe(
      "?tab=schedules&view=trigger-now&scope=options",
    );
  });

  it("resolves the trigger-now deep link, including schedule + scope params", () => {
    expect(
      parseSchedulesDeepLink("?tab=schedules&view=trigger-now"),
    ).toEqual(
      expect.objectContaining({
        view: "trigger-now",
        scheduleId: null,
        scope: null,
        unknownView: null,
      }),
    );
    expect(
      parseSchedulesDeepLink(
        "?tab=schedules&view=trigger-now&schedule=sched-1&scope=options",
      ),
    ).toEqual(
      expect.objectContaining({
        view: "trigger-now",
        scheduleId: "sched-1",
        scope: "options",
      }),
    );
    expect(
      parseSchedulesDeepLink("?tab=schedules&view=trigger-now&scope=bogus")
        .scope,
    ).toBeNull();
  });

  it("keeps the row and bulk trigger destinations on the same surface", () => {
    expect(
      actionLink("schedules:trigger-now", { schedule: "sched-1" }),
    ).toEqual({
      tab: "schedules",
      view: "trigger-now",
      params: { schedule: "sched-1" },
    });
  });
});
