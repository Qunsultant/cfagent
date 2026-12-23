/** @vitest-environment jsdom */
/**
 * Issue #4561 — Schedules navigation consolidation (navigation-only).
 *
 * Background Tasks becomes a fifth Schedules view; the goals/runs links
 * leave the platform-admin sub-menu; Schedules gains a left-nav sub-menu
 * and `schedules:*` deep links. No data consolidation, no view
 * consolidation: the queue view and Background Tasks stay separate tabs,
 * Workflow Runs and Free Runs stay where they are, and the
 * `legacySchedulesRedirect` shims keep working.
 * (Issue #4574, later: the Queues-page async-jobs copy this header once
 * said stays is removed as covered by Background Tasks, and the
 * dead-letter queue becomes the sixth view — the pins below now assert
 * six.)
 * (Issue #4260, later: the scheduling-channel flags become the seventh
 * view — the pins below now assert seven.)
 * (Issue #7494, later: the trigger-now view becomes the ninth home view
 * and the surface def registers all nine — the pins below now assert
 * nine for the home/surface vocabulary; the nav sub-menu keeps seven.)
 *
 * Pins:
 * - 4561-P01 the home resolves exactly eight views (#7523 runs ledger in Workflows), Flags last.
 *   (#7320 S2: the create view joins the home, second after list;
 *   #7494: the trigger-now view joins third — the seven browse views
 *   below stay the nav vocabulary.)
 * - 4561-P02 the Schedules left-nav item carries one sub-menu entry per
 *   view, each with a label, description, and a resolvable icon.
 * - 4561-P03 every Schedules view resolves through the deep-link catalog
 *   to `?tab=schedules&view=<view>` — no view falls back to autopilot.
 * - 4561-P04 the schedules surface lists the eight values and the home
 *   mounts a TabPanel for each (#7494: the surface def carries all nine
 *   home views — create and trigger-now are registered alongside the
 *   seven browse views).
 *   mounts a TabPanel for each.
 * - 4561-P05 background-tasks / scheduled-goals / jobs are gone from the
 *   platform-admin sub-menu, the config items, the deep-link overrides,
 *   and the platform-admin surface values.
 * - 4561-P06 the retired platform-admin addresses still redirect to the
 *   home (the redirect is what makes the removal safe).
 * - 4561-P07 the home renders the Background Tasks tab and mounts the
 *   async-jobs panel on it.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// The home's panels fetch on mount; the navigation is under test, not them.
vi.mock("../src/client/AsyncJobsPanel", () => ({
  AsyncJobsPanel: () => <div data-testid="async-jobs-panel">async jobs</div>,
}));

import { SchedulesHome } from "../src/client/SchedulesHome";
import { ToastProvider } from "../src/client/components/ui/Toast";
import {
  SCHEDULES_HOME_VIEWS,
  SCHEDULES_HOME_VIEW_LABELS,
  legacySchedulesRedirect,
} from "../src/client/schedulesHomeView";
import {
  DEFAULT_LEFT_NAV_CONFIG,
  findNavItemConfig,
} from "../src/client/navConfig";
import { NAV_ICON_MAP } from "../src/client/components/NavigationMenu";
import {
  DEEP_LINK_OVERRIDES,
  SURFACE_TAB_DEFS,
  deepLinkForNavNode,
  deepLinkHrefForNavNode,
} from "../src/client/deepLinks";
import {
  platformAdminItems,
  PLATFORM_ADMIN_NAV_ITEMS,
} from "../src/client/platformAdminConfig";
import { navConfigData } from "@supra/exp";

const here = join(process.cwd());
function read(rel: string): string {
  return readFileSync(join(here, rel), "utf8").replace(/\r\n/g, "\n");
}

const SEVEN_VIEWS = ["list", "runs", "goals", "queue", "background-tasks", "dead-letter-queue", "flags"] as const;
const SEVEN_LABELS = ["Schedules", "Run ledger", "Goal schedules", "Queue", "Background Tasks", "Dead-letter queue", "Flags"];

// Issue #7320 S2: the create view joins the home, second after list —
// Issue #7494: the trigger-now view joins third — the nine home views
// and their tab labels. The nav sub-menu keeps the seven browse views
// (SEVEN_* above); creation and triggering are reached from the list's
// buttons, not nav entries.
const NINE_VIEWS = ["list", "create", "trigger-now", "goals", "queue", "background-tasks", "dead-letter-queue", "flags"] as const; // #7523: runs ledger moved to Workflows (one ledger); eight home views
const NINE_LABELS = ["Schedules", "New schedule", "Trigger now", "Goal schedules", "Queue", "Background Tasks", "Dead-letter queue", "Flags"];

describe("4561-P01 the home resolves exactly eight views (#7523 runs ledger in Workflows) (#4561)", () => {
  it("SCHEDULES_HOME_VIEWS lists the eight views, Flags last", () => {
    expect([...SCHEDULES_HOME_VIEWS]).toEqual([...NINE_VIEWS]);
    expect(NINE_VIEWS.map((v) => SCHEDULES_HOME_VIEW_LABELS[v])).toEqual(NINE_LABELS);
  });
});

describe("4561-P02 Schedules carries one sub-menu entry per view (#4561)", () => {
  it("the Schedules item has seven sub-items with labels, descriptions, and icons", () => {
    const platform = DEFAULT_LEFT_NAV_CONFIG.sections.find((s) => s.id === "section-platform");
    expect(platform).toBeDefined();
    const item = platform!.items.find((i) => i.id === "schedules");
    expect(item).toBeDefined();
    expect(item!.subItems).toHaveLength(7);
    for (const [index, view] of SEVEN_VIEWS.entries()) {
      const sub = item!.subItems![index];
      expect(sub.id).toBe(view);
      expect(sub.label).toBe(SEVEN_LABELS[index]);
      expect(sub.description).toBeTruthy();
      expect(sub.description!.length).toBeGreaterThan(0);
      expect(sub.icon).toBeTruthy();
      expect(NAV_ICON_MAP[sub.icon!]).toBeDefined();
    }
    // The sub-menu entries are the views, not nav ids of their own.
    expect(findNavItemConfig(DEFAULT_LEFT_NAV_CONFIG, "schedules")).toBeDefined();
  });
});

describe("4561-P03 every Schedules view resolves through the catalog (#4561)", () => {
  it("each view deep-links to ?tab=schedules&view=<view>", () => {
    for (const view of SEVEN_VIEWS) {
      // #7523: the runs ledger lives in Workflows; its nav entry
      // deep-links there, every other view stays in Schedules.
      const expected = view === "runs" ? { tab: "workflow-runs" } : { tab: "schedules", view };
      expect(deepLinkForNavNode("schedules", view)).toEqual(expected);
      expect(deepLinkHrefForNavNode("schedules", view)).toBe(
        view === "runs" ? "?tab=workflow-runs" : `?tab=schedules&view=${view}`,
      );
      // #7320 S1: the link lives on the sub-menu item's registry `url`;
      // the override table now holds orphans only.
      expect(DEEP_LINK_OVERRIDES[`schedules:${view}`]).toBeUndefined();
    }
  });
});

describe("4561-P04 the schedules surface lists the eight values (#4561)", () => {
  it("the surface def carries all eight values and the home mounts a TabPanel for each", () => {
    const surface = SURFACE_TAB_DEFS.find((d) => d.surface === "schedules");
    expect(surface).toBeDefined();
    expect(surface!.page).toBe("schedules");
    expect(surface!.param).toBe("view");
    expect([...surface!.values]).toEqual([...NINE_VIEWS]);
    const home = read("src/client/SchedulesHome.tsx");
    for (const view of NINE_VIEWS) {
      expect(home).toContain(`tabId="${view}"`);
      expect(home).toContain(`deepLink.view === "${view}"`);
    }
    expect(home).toContain("AsyncJobsPanel");
  });
});

describe("4561-P05 the three ids are gone from Platform Admin (#4561)", () => {
  it("config items, nav items, and the sub-menu no longer carry them", () => {
    const ids = platformAdminItems().map((item) => item.id);
    expect(ids).not.toContain("background-tasks");
    expect(ids).not.toContain("scheduled-goals");
    expect(ids).not.toContain("jobs");
    // 15 → 13 in #4575: free-runs and products left Platform Admin for the
    // product hub, which already owned both views.
    // 13 → 7 in #4585: data-providers, data-lifecycle, downloads,
    // iaaa-admin, users, and admin-access moved to the DataHub and
    // SecurityHub hubs.
    // 7 → 8 in #6151 S4: nav-config (Nav & Menu Access) joins.
    // 8 → 9 in #7858: SupraPub Delivery joins after Channels.
    expect(ids).toHaveLength(9);
    const navIds = PLATFORM_ADMIN_NAV_ITEMS.map((item) => item.id);
    expect(navIds).not.toContain("platform-admin:background-tasks");
    expect(navIds).not.toContain("platform-admin:scheduled-goals");
    expect(navIds).not.toContain("platform-admin:jobs");
    const subMenu = (navConfigData.subMenus as Record<string, { id: string }[]>)["platform-admin"];
    const subIds = subMenu.map((item) => item.id);
    expect(subIds).not.toContain("platform-admin:background-tasks");
    expect(subIds).not.toContain("platform-admin:scheduled-goals");
    // 9 → 5 in #4585: the JSON sub-menu was always a partial mirror of the
    // derived sections; the six moved sections had four entries here
    // (data-providers, iaaa-admin, users, downloads) and all four left.
    // 5 → 8 in #7320 S1: the migration completed the mirror — the nav
    // renders 8 sections, so the sub-menu now carries all 8 (channels,
    // engine-tuning, nav-config join the 5).
    // 8 → 9 in #7858: SupraPub Delivery joins the mirror.
    expect(subIds).toHaveLength(9);
  });

  it("the deep-link overrides are deleted and the platform-admin surface drops background-tasks", () => {
    expect(DEEP_LINK_OVERRIDES["platform-admin:scheduled-goals"]).toBeUndefined();
    expect(DEEP_LINK_OVERRIDES["platform-admin:jobs"]).toBeUndefined();
    const platformAdmin = SURFACE_TAB_DEFS.find((d) => d.surface === "platform-admin");
    expect(platformAdmin).toBeDefined();
    expect(platformAdmin!.values).not.toContain("background-tasks");
    expect(platformAdmin!.values).not.toContain("scheduled-goals");
    expect(platformAdmin!.values).not.toContain("jobs");
  });
});

describe("4561-P06 the retired addresses still redirect to the home (#4561)", () => {
  it("legacySchedulesRedirect maps all three retired platform-admin addresses", () => {
    expect(legacySchedulesRedirect("?tab=platform-admin&view=scheduled-goals")).toEqual({
      tab: "schedules",
      view: "goals",
    });
    // #7523: jobs/runs ledger converged into Workflows.
    expect(legacySchedulesRedirect("?tab=platform-admin&view=jobs")).toEqual({
      tab: "workflow-runs",
    });
    expect(
      legacySchedulesRedirect("?tab=platform-admin&view=iaaa-admin&iaaaTab=queue"),
    ).toEqual({ tab: "schedules", view: "queue" });
    expect(legacySchedulesRedirect("?tab=schedules&view=background-tasks")).toBeNull();
  });
});

describe("4561-P07 the home renders the Background Tasks tab (#4561)", () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  async function render(node: React.ReactNode) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(node);
    });
  }

  async function settle(times = 4) {
    for (let i = 0; i < times; i++) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  }

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(async () => {
    await act(async () => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    vi.unstubAllGlobals();
  });

  it("the Background Tasks tab mounts the async-jobs panel", async () => {
    window.history.pushState(null, "", "/?tab=schedules&view=background-tasks");
    await render(
      <ToastProvider>
        <SchedulesHome />
      </ToastProvider>,
    );
    await settle();
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')).map(
      (t) => t.textContent ?? "",
    );
    expect(tabs).toEqual(NINE_LABELS);
    expect(container.querySelector('[data-testid="async-jobs-panel"]')).toBeTruthy();
    expect(container.textContent).toContain("Background Tasks");
    expect(container.textContent).toContain("Async jobs & execution queue");
  });

  it("the default list view still renders all eight tabs", async () => {
    window.history.pushState(null, "", "/?tab=schedules");
    await render(
      <ToastProvider>
        <SchedulesHome />
      </ToastProvider>,
    );
    await settle();
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')).map(
      (t) => t.textContent ?? "",
    );
    expect(tabs).toEqual(NINE_LABELS);
  });
});
