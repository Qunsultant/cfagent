import { describe, it, expect } from "vitest";
import {
  NAVIGATION_ITEMS,
  isTabActive,
  DEFAULT_VISIBLE_NAV_TABS,
} from "../../../../src/client/components/NavigationMenu";
import { existsSync as existsSync7827 } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";

/**
 * Shell derivation contract (#1804 S1, issue #1808): NAVIGATION_ITEMS,
 * isTabActive, and the visibility defaults all derive from the route
 * table, reproducing the historical nav exactly — same 30 items (26
 * historical + options-screener from #2596), same
 * display order, same active-state groups.
 * (#2120 slice 1 added the Search nav entry, navOrder 23, last in
 * display order; pin updated in the same PR per the §7 pin rule.)
 * (#2137 rebuild added the Checkout nav entry, navOrder 24, last in
 * display order; pin updated in the same PR per the §7 pin rule.)
 * (#2469, Agent Mesh S20/G9, added the Agents nav entry, navOrder 25,
 * last in display order; pin updated in the same PR per the §7 pin
 * rule.)
 * (#2695, Platform Phase 4, added the Products nav entry, navOrder 28,
 * last in display order; pin updated in the same PR per the §7 pin
 * rule.)
 * (#2698 regrouped the display order on main; this pin follows the
 * regrouped order with products appended at navOrder 28.)
 * (#2740, Platform Phase 6, added the Billing nav entry, navOrder 29,
 * last in display order; pin updated in the same PR per the §7 pin
 * rule.)
 * (#2954 added the Assets Hub nav entry, navOrder 30, last in display
 * order; pin updated in the same PR per the pin rule.)
 * (#2896 replaced the screeners nav entry with the Equity Hub entry at
 * the same navOrder 6 slot; pin updated in the same PR per the pin rule.)
 * (#2974 moved Workflows + Records NLQ into Platform, removed the
 * Research & Dual Feed nav entry, and reordered queues/nlq into the
 * final Platform order; pin updated in the same PR per the pin rule.)
 * (#4574 retired the Queues tab into the Schedules home
 * (dead-letter-queue view) and closed the navOrder gap; pin updated
 * in the same PR per the pin rule.)
 * (#4575 merged audit + NLQ into the one Audit & Vault entry; nav
 * count 30 -> 29 and navOrders 21..29 shift down one, so display
 * order stays 0..28; pin updated in the same PR per the pin rule.)
 * (#4585 added the DataHub and SecurityHub nav entries, navOrder 29
 * and 30, last in display order; pin updated in the same PR per the
 * pin rule.)
 * (#4626 S1 of #4625 retired the Approvals + Options Flows nav entries
 * onto their canonical homes (order approvals sub-tab, options nested
 * view); nav count 31 -> 29 and navOrders 4..21 shift down one,
 * 23..30 down two, so display order stays 0..28; pin updated in the
 * same PR per the pin rule.)
 */

const EXPECTED_ORDER = [
  "autopilot",
  "order",
  "portfolio",
  "voice",
  "omnichannel",
  "equity-hub",
  "stock-screener-v2",
  "options-screener",
  "chat",
  "search",
  "workflow-runs",
  // Issue 4682: the referrals, ads, and social nav entries retired
  // into the one Marketing Hub route at navOrder 10.
  "marketing-hub",
  "payments",
  "revenue",
  "ledger",
  "checkout",
  "platform-admin",
  "agents",
  "audit-vault",
  "workflows",
  "endpoints",
  "docs",
  "payment-assurance",
  "product-hub",
  "billing",
  "assets-hub",
  "data-hub",
  "security-hub",
  // Issue #5169: the Observability nav entry (navOrder 27, last).
  "observability",
];

describe("nav derivation", () => {
  it("derives the nav items in display order", () => {
    expect(NAVIGATION_ITEMS.map((i) => i.id)).toEqual(EXPECTED_ORDER);
  });

  it("every derived item carries label, shortLabel, category, icon, description", () => {
    for (const item of NAVIGATION_ITEMS) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.shortLabel.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
      expect([
        "Execution",
        "Intelligence",
        "Playbooks",
        "Platform",
        "Billing",
        "Marketing",
      ]).toContain(item.category);
      expect(typeof item.icon).toBe("function");
    }
  });

  it("spot-checks historical nav labels", () => {
    const byId = new Map(NAVIGATION_ITEMS.map((i) => [i.id, i]));
    expect(byId.get("autopilot")!.label).toBe("Autopilot Control");
    expect(byId.get("order")!.label).toBe("Fast Order Ticket");
    expect(byId.get("equity-hub")!.label).toBe("Equity Hub");
    expect(byId.get("stock-screener-v2")!.label).toBe("Stock Screener v2");
    expect(byId.get("assets-hub")!.label).toBe("Assets Hub");
    expect(byId.get("marketing-hub")!.label).toBe("Marketing Hub");
    expect(byId.get("docs")!.label).toBe("Docs & Reports");
  });

  it("active states follow nav groups, not hand-coded cases", () => {
    expect(isTabActive("autopilot", "autopilot")).toBe(true);
    expect(isTabActive("autopilot", "trading")).toBe(true);
    expect(isTabActive("order", "orders")).toBe(true);
    expect(isTabActive("options-screener", "scanner")).toBe(true);
    expect(isTabActive("options-screener", "options")).toBe(true);
    expect(isTabActive("options-screener", "options-screener")).toBe(true);
    expect(isTabActive("platform-admin", "platform-admin")).toBe(true);
    expect(isTabActive("workflow-runs", "reports")).toBe(true);
    // Issue #2957: schedules is its own nav group (was platform-admin
    // via the #2709 follow-up).
    expect(isTabActive("schedules", "schedules")).toBe(true);
    expect(isTabActive("platform-admin", "schedules")).toBe(false);
    expect(isTabActive("portfolio", "portfolio")).toBe(true);
    expect(isTabActive("portfolio", "ledger")).toBe(false);
    expect(isTabActive("screeners", "marketing-hub")).toBe(false);
  });

  it("visibility defaults come from the table", () => {
    expect(Object.keys(DEFAULT_VISIBLE_NAV_TABS).sort()).toEqual([...EXPECTED_ORDER].sort());
  });
});

describe("supraexp seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "supraexp");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});
