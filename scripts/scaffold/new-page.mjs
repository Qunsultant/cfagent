#!/usr/bin/env node
/**
 * Scaffold a new template-conforming page (UX-as-product creation-time
 * enforcement). A page created by hand must touch seven places, several
 * guarded by exact-count pins; this generator touches all of them so a
 * new page is conformant by construction and the suite stays green.
 *
 * Usage:
 *   node scripts/scaffold/new-page.mjs --id risk-limits --title "Risk limits" \
 *     --description "…" --category Execution [--issue 30xx] [--nav ...]
 *
 * What it writes:
 *   1. src/client/<Component>Panel.tsx — PageTemplate + PageSection +
 *      a Card composition (Card + CardHeader), primitives only, zero
 *      inline styles, zero hex (token ratchet + inline budgets). The
 *      card composition is what makes the stub pass the #4825 general
 *      template-conformance rule on day one (a bare section +
 *      EmptyState has no slot and no composition); the four template
 *      slots are omitted from the stub — they are added when the page
 *      gets real content.
 *   2. src/supra/supraexp/config/nav-config.json — route entry, ids kept sorted ascending
 *      (nav_config_data_2977 pin). Without --nav the route has no navEntry:
 *      it renders via TAB_CONTENT and is reachable by ?tab=<id>, but it
 *      does not consume a nav slot, icon, badge, or navOrder.
 *   3. src/client/Chat.tsx — panel import (with the other top-level panel
 *      imports) + TAB_CONTENT entry (route_content_switch_1804 pin).
 *   4. tests/ux_conformance_gates_3047.test.ts — CONFORMING_ROUTES entry and
 *      EXPECTED_TAB_CONTENT_KEYS entry (route shell conformance gate —
 *      PageTemplate carries the shell, so the entry still applies).
 *   5. tests/ux_scaffold_<id>.test.ts — pin test asserting 1–4 and 7.
 *   6. changelog.d/<issue>-<id>.md (or new-page-<id>.md) — Policy Gate
 *      fragment (first line must be `### <Section>`).
 *   7. Route→template gate (#3136): tests/ux_shell_exceptions_3047.json —
 *      `template` register entry (state `template`) and
 *      tests/template_conformance_3136.test.ts — CONFORMING_TEMPLATE_ROUTES
 *      entry. Without both, the new page fails the template gate on day
 *      one: every nav route needs a template entry, and the conforming
 *      set is exactly the registered template routes.
 *   8. With --nav additionally: navOrder = max + 1, nav-count pins bumped
 *      (nav_config_data_2977 navOrders, route_table nav entries, NAV_COUNT
 *      — all move together, cross-checked). The route count itself needs no
 *      bump: it is asserted dynamically (nav_config_data_2977 compares
 *      ROUTES against nav-config.json). Badge + icon uniqueness guarded.
 *
 * Guards (fail, do not overwrite): id already a route / gate entry /
 * TAB_CONTENT key / template register entry / CONFORMING_TEMPLATE_ROUTES
 * entry, panel or test file already exists, bad category,
 * title/description containing characters illegal in a JSX attribute
 * string (", <, >, newline). With --nav: badge collision
 * (case-insensitive), icon reuse, or an icon key missing from
 * NavigationMenu's NavIcons map all fail with instructions.
 *
 * Flags:
 *   --id <kebab-case>        (required) route id, e.g. risk-limits
 *   --title <string>         (required) PageTemplate title + nav label default
 *   --description <string>   (required) scopeNote + route description
 *   --category <cat>         (required) Execution|Intelligence|Platform|
 *                            Billing|Marketing
 *   --label <string>         nav label (default: --title)
 *   --short-label <string>   nav short label (default: --label)
 *   --badge <string>         nav badge (default: --short-label; --nav only)
 *   --badge-type <t>         pro|live|ai|mcp|new|neutral (default neutral)
 *   --icon <Key>             NavIcons key (default Docs; --nav: must be new
 *                            and present in NavigationMenu)
 *   --issue <number>         issue number for the changelog fragment name
 *   --nav                    also add a left-nav entry (see guards above)
 *   --dry-run                print planned writes without writing
 *   --root <path>            repo root (default: parent of scripts/)
 *   --help                   print usage
 *
 * Conformance references: docs/architecture/domains/UX/ux-architecture.md §20,
 * docs/operations/gitops.md §5 (issue template) and §7 (pins in the same PR).
 * This script writes files only; it does not open the PR. Run the
 * targeted tests after scaffolding:
 *   npx vitest run tests/ux_scaffold_<id>.test.ts \
 *     tests/ux_conformance_gates_3047.test.ts \
 *     tests/template_conformance_3136.test.ts \
 *     tests/route_table.test.ts \
 *     tests/nav_config_data_2977.test.ts \
 *     tests/nav_unique_icons_badges.test.ts tests/route_content_switch_1804.test.ts
 * then tsc and the full suite before opening the PR.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { run } from "./run.mjs";
run();
