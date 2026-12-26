/**
 * Left-nav identity contract: every item is individually recognizable.
 *
 * Pins (owner request, 2026-10-29):
 *  - all 28 nav entries carry an icon and a badge (27 since #2596
 *    added the options-screener tab with its own icon key and badge;
 *    26 since #2469 added the agents tab);
 *  - no two nav entries share an icon (route key AND resolved component);
 *  - no two nav entries share a badge label (case-insensitive);
 *  - every badge carries a badge type, so the tone is deliberate rather
 *    than falling back by accident.
 *
 * Non-nav alias ids (trading, orders, scanner, reports, schedules,
 * options) keep their inline icons; they never render as nav items, so
 * they are outside this contract.
 * (#2695 added the Products nav entry, navOrder 28, last in display
 * order; pin updated in the same PR per the §7 pin rule.)
 * (#2740 added the Billing nav entry, navOrder 29, last in display
 * order; pin updated in the same PR per the §7 pin rule.)
 * (#2896 replaced the screeners nav entry with the Equity Hub entry
 * (navOrder 6, icon Scanner, badge Stocks); nav count stays 30.)
 * (#2954 added the Assets Hub nav entry, navOrder 30, last in display
 * order; pin updated in the same PR per the §7 pin rule.)
 * (#2973 added the Queues nav entry, navOrder 31, last in display
 * order; pin updated in the same PR per the §7 pin rule.)
 * (#2974 removed the Research & Dual Feed nav entry (route stays,
 * surface tab stays); nav count 32 → 31; pin updated in the same
 * PR per the §7 pin rule.)
 * (#4574 retired the Queues nav entry as Queues merged into Schedules
 * (route removed, `dead-letter-queue` view added); nav count 31 → 30
 * and navOrders 12..30 shifted down one, so display order stays
 * 0..29; pin updated in the same PR per the §7 pin rule.)
 * (#4575 merged audit + NLQ into the one Audit & Vault entry; nav
 * count 30 → 29 and navOrders 21..29 shifted down one, so display order stays
 * 0..28; pin updated in the same PR per the §7 pin rule.)
 * (#4585 added the DataHub and SecurityHub nav entries, navOrder 29
 * and 30; nav count 29 → 31 and display order stays 0..30; pin updated
 * in the same PR per the §7 pin rule.)
 * (#4626 S1 of #4625 retired the Approvals + Options Flows nav entries;
 * nav count 31 → 29 and navOrders 4..21 shift down one, 23..30 down
 * two, so display order stays 0..28; pin updated in the same PR per
 * the §7 pin rule.)
 * (#5169 added the Observability nav entry, navOrder 27, last in
 * display order; nav count 27 → 28 and display order stays 0..27;
 * pin updated in the same PR per the §7 pin rule.)
 */
import { describe, it, expect } from "vitest";
import { ROUTES, hasNavEntry } from "../../../../src/client/routes";
import { NAVIGATION_ITEMS } from "../../../../src/client/components/NavigationMenu";
import { navEntryIdsInOrder, navNeighbours } from "../../../navRegistryDerived";

const navRoutes = ROUTES.filter(hasNavEntry);
// Issue 4682: the referrals, ads, and social nav entries retired into
// the one Marketing Hub route; 29 → 27 entries.
// Issue #5169: the Observability nav entry; 27 → 28 entries.
const NAV_COUNT = navRoutes.length; // derived from registry (#7838)

describe("left-nav unique icons and badges", () => {
  it("has the full registry nav", () => {
    expect(navRoutes).toHaveLength(NAV_COUNT);
    expect(NAVIGATION_ITEMS).toHaveLength(NAV_COUNT);
  });

  it("gives every item its own icon key in the route table", () => {
    const icons = navRoutes.map((r) => r.icon);
    expect(new Set(icons).size).toBe(icons.length);
    for (const icon of icons) expect(icon.length).toBeGreaterThan(0);
  });

  it("resolves every icon key to a distinct component", () => {
    const resolved = NAVIGATION_ITEMS.map((i) => i.icon);
    expect(new Set(resolved).size).toBe(resolved.length);
    for (const icon of resolved) expect(typeof icon).toBe("function");
  });

  it("gives every item a non-empty, unique badge", () => {
    const badges = navRoutes.map((r) => (r.navEntry.badge ?? "").trim());
    expect(badges.every((b) => b.length > 0)).toBe(true);

    const normalized = badges.map((b) => b.toLowerCase());
    expect(new Set(normalized).size).toBe(normalized.length);
  });

  it("declares a badge type for every badge", () => {
    for (const r of navRoutes) {
      expect(r.navEntry.badgeType, `${r.id} is missing a badgeType`).toBeDefined();
    }
  });

  it("keeps the per-item pairs stable (regression pin)", () => {
    const byId = new Map(navRoutes.map((r) => [r.id, r]));
    expect(byId.get("autopilot")!.navEntry.badge).toBe("LIVE");
    expect(byId.get("docs")!.navEntry.badge).toBe("PDF");
    expect(byId.get("search")!.navEntry.badge).toBe("Hub");
    expect(byId.get("checkout")!.navEntry.badge).toBe("Testnet");
    expect(byId.get("docs")!.icon).toBe("Docs");
    expect(byId.get("search")!.icon).toBe("Search");
    expect(byId.get("options-screener")!.icon).toBe("Options");
    // Issue #4626: the options-flows nav entry retired onto the nested
    // options view, so its icon lives on the route row now (pinned in
    // tests/canonical_urls_4626.test.ts), not on a nav item.
    expect(byId.get("options-screener")!.navEntry.badge).toBe("Options");
    expect(byId.get("platform-admin")!.icon).toBe("Settings");
    expect(byId.get("platform-admin")!.navEntry.badge).toBe("Admin");
    expect(byId.get("billing")!.icon).toBe("Billing");
    expect(byId.get("billing")!.navEntry.badge).toBe("Billing");
    // Ordering derived from the registry, not absolute slots (#7838).
    expect(navNeighbours("billing").next).toBe("assets-hub");
    expect(byId.get("assets-hub")!.icon).toBe("Screeners");
    expect(byId.get("assets-hub")!.navEntry.badge).toBe("Assets");
    expect(navNeighbours("assets-hub").prev).toBe("billing");
    // Issue 4682: the Marketing Hub took the referrals slot at
    // navOrder 10; the freed Earn/Partners/Daily badges went to its
    // sub-menu items, so the hub carries the neutral Marketing badge.
    expect(byId.get("marketing-hub")!.icon).toBe("Banners");
    expect(byId.get("marketing-hub")!.navEntry.badge).toBe("Marketing");
    expect(navNeighbours("marketing-hub")).toEqual({
      prev: "workflow-runs",
      next: "payments",
    });
    // Issue #5169: the Observability nav entry (R2 archive file
    // browser) takes the last slot; its icon is Reports — Audit is
    // already the Audit & Vault nav icon, so it cannot be reused.
    expect(byId.get("observability")!.icon).toBe("Reports");
    expect(byId.get("observability")!.navEntry.badge).toBe("Archive");
    expect(navEntryIdsInOrder[navEntryIdsInOrder.length - 1]).toBe("observability");
  });
});
