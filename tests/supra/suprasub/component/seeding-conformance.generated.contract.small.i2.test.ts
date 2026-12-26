/**
 * Generated mirrored suite (#7827 seeding conformance, check (r)):
 * seeding assertion derived from the generated seed index, plus
 * flat manual test tests/ux_docs_billing_3049.test.ts retired into this home
 * title-preserved on generated equivalence.
 */
import { describe, expect, it } from "vitest";
import { existsSync as existsSync7827, readFileSync } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import { join } from "node:path";

/**
 * UX uniformity, epic #3046 slice #3049 — Docs + Billing shell migration.
 *
 * Pins the chrome mapping (not just PageShell presence, which the #3047
 * gate already asserts): the panels' old headings become the shell
 * title, their scope/description text survives verbatim, and the Docs
 * page keeps its scroll-owning outer div — .ui-page-frame must stay
 * the panel root because it is the flex item of .tab-viewport (see the
 * contract comment in primitives.css); a shell-outer wrap would
 * size to content and let .tab-viewport clip the tail with no
 * scrollbar. Source-scan pin, same scanner discipline as #3047.
 */

const HERE = join(__dirname, "../../../..");
const DOCS = readFileSync(join(HERE, "src/client/DocsAndReportsPanel.tsx"), "utf8");
const BILLING = readFileSync(join(HERE, "src/client/BillingServicingPanel.tsx"), "utf8");
const REGISTER = JSON.parse(
  readFileSync(join(HERE, "tests/ux_shell_exceptions_3047.json"), "utf8"),
) as { routes: Record<string, unknown> };

describe("Docs + Billing shell migration (#3049)", () => {
  it("Docs renders inside a PageTemplate titled Docs & Reports", () => {
    expect(DOCS).toContain("<PageTemplate");
    expect(DOCS).not.toContain("<PageShell");
    expect(DOCS).toContain('title="Docs & Reports"');
    expect(DOCS).toContain("Every document set produced by a screener-workflow run");
  });

  it("Docs keeps its scroll-owning outer div and its toolbar, drops its own header", () => {
    expect(DOCS).toContain('<div className="ui-page-frame">');
    expect(DOCS).toContain('<Flex gap="3" align="center">');
    expect(DOCS).toContain("Refresh");
    expect(DOCS).not.toContain("docs-header");
    expect(DOCS).not.toContain('<h2 className="docs-title">');
  });

  it("Billing renders inside a PageShell with its servicing description intact", () => {
    expect(BILLING).toContain("<PageShell");
    expect(BILLING).toContain('title="Billing"');
    expect(BILLING).toContain("Your subscription, receipts, plans, and referral-credit balance");
  });

  it("docs and billing are no longer migration entries in the exceptions register", () => {
    expect(REGISTER.routes["docs"]).toBeUndefined();
    expect(REGISTER.routes["billing"]).toBeUndefined();
  });
});

describe("suprasub seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprasub");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});
