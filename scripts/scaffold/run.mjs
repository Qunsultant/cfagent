// Scaffold run (#8758 slice 5): extracted from new-page.mjs.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CATEGORIES = ["Execution", "Intelligence", "Platform", "Billing", "Marketing"];
const BADGE_TYPES = ["pro", "live", "ai", "mcp", "new", "neutral"];

import {
  fail,
  parseArgs,
  toComponent,
  insertBeforeClosing,
  bumpCount,
  insertSortedId,
  insertTemplateEntry,
  insertConformingRoute,
} from "./edits.mjs";
export function run(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(
      "Usage: node scripts/scaffold/new-page.mjs --id <kebab> --title <t> --description <d> --category <c> [--issue N] [--nav] [--dry-run]",
    );
    process.exit(0);
  }

  const root = args.root ? path.resolve(args.root) : path.resolve(HERE, "..", "..");
  const id = args.id;
  const title = args.title;
  const description = args.description;
  const category = args.category;
  if (!id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))
    fail("--id must be kebab-case (e.g. risk-limits)");
  if (!title) fail("--title is required");
  if (!description) fail("--description is required");
  if (!CATEGORIES.includes(category)) fail(`--category must be one of ${CATEGORIES.join("|")}`);
  if (/["<>\n\r]/.test(title) || /["<>\n\r]/.test(description)) {
    fail('title/description must not contain ", <, >, or newlines (JSX attribute strings)');
  }
  const label = args.label ?? title;
  const shortLabel = args.shortLabel ?? label;
  const badgeType = args.badgeType ?? "neutral";
  if (!BADGE_TYPES.includes(badgeType))
    fail(`--badge-type must be one of ${BADGE_TYPES.join("|")}`);
  const icon = args.icon ?? "Docs";
  if (!/^[A-Za-z]+$/.test(icon)) fail("--icon must be letters only (a NavIcons key)");
  const component = toComponent(id);
  const panelRel = `src/client/${component}.tsx`;
  const panelPath = path.join(root, panelRel);
  const navPath = path.join(root, "src/supra/supraexp/config/nav-config.json");
  const chatPath = path.join(root, "src/client/Chat.tsx");
  const gatePath = path.join(root, "tests/ux_conformance_gates_3047.test.ts");
  const navDataPath = path.join(root, "tests/nav_config_data_2977.test.ts");
  const navBadgesPath = path.join(root, "tests/nav_unique_icons_badges.test.ts");
  const routeTablePath = path.join(root, "tests/route_table.test.ts");
  const registerPath = path.join(root, "tests/ux_shell_exceptions_3047.json");
  const templatePinPath = path.join(root, "tests/template_conformance_3136.test.ts");
  const pinRel = `tests/ux_scaffold_${id}.test.ts`;
  const pinPath = path.join(root, pinRel);
  const fragmentName = args.issue ? `${args.issue}-${id}.md` : `new-page-${id}.md`;
  const fragmentRel = `changelog.d/${fragmentName}`;
  const fragmentPath = path.join(root, fragmentRel);

  // ---- read + guards -------------------------------------------------------
  const navRaw = readFileSync(navPath, "utf8");
  const nav = JSON.parse(navRaw);
  const routes = nav.routes;
  if (routes.some((r) => r.id === id)) fail(`route id "${id}" already exists in nav-config.json`);
  const chatSrc = readFileSync(chatPath, "utf8");
  const chatLinesPre = chatSrc.split("\n");
  const hasTabKey = chatLinesPre.some((l) => {
    const t = l.trim();
    return (
      t === `"${id}": (` ||
      t === `${id}: (` ||
      t.startsWith(`"${id}": (`) ||
      t.startsWith(`${id}: (`)
    );
  });
  if (hasTabKey) fail(`TAB_CONTENT already has "${id}"`);
  if (!chatSrc.includes("const TAB_CONTENT")) fail("TAB_CONTENT anchor not found in Chat.tsx");
  const gateSrc = readFileSync(gatePath, "utf8");
  if (gateSrc.includes(`"${id}":`)) fail(`conformance gate already mentions "${id}"`);
  if (!existsSync(registerPath))
    fail("template register not found: tests/ux_shell_exceptions_3047.json");
  if (!existsSync(templatePinPath))
    fail("template pin not found: tests/template_conformance_3136.test.ts");
  const registerRaw = readFileSync(registerPath, "utf8");
  const register = JSON.parse(registerRaw);
  if (register.template && register.template[id]) fail(`template register already has "${id}"`);
  const templatePinSrc = readFileSync(templatePinPath, "utf8");
  const conformingRe = /const CONFORMING_TEMPLATE_ROUTES = \[([^\]]*)\];/;
  const conformingMatch = templatePinSrc.match(conformingRe);
  if (!conformingMatch)
    fail("CONFORMING_TEMPLATE_ROUTES anchor not found in tests/template_conformance_3136.test.ts");
  if (
    conformingMatch[1]
      .split(",")
      .map((s) => s.trim().replace(/^"|"$/g, ""))
      .includes(id)
  ) {
    fail(`CONFORMING_TEMPLATE_ROUTES already has "${id}"`);
  }
  if (existsSync(panelPath)) fail(`panel file already exists: ${panelRel}`);
  if (existsSync(pinPath)) fail(`pin test already exists: ${pinRel}`);
  if (existsSync(fragmentPath)) fail(`fragment already exists: ${fragmentRel}`);
  const navDataSrc = readFileSync(navDataPath, "utf8");
  const navBadgesSrc = args.nav ? readFileSync(navBadgesPath, "utf8") : "";

  let navEntry = null;
  if (args.nav) {
    const badge = args.badge ?? shortLabel;
    const navRoutes = routes.filter((r) => r.navEntry);
    const badges = navRoutes.map((r) => (r.navEntry.badge ?? "").toLowerCase());
    if (!badge.trim()) fail("--badge must be non-empty");
    if (badges.includes(badge.toLowerCase()))
      fail(
        `badge "${badge}" is already used by a nav entry (badges must be unique, case-insensitive)`,
      );
    const icons = navRoutes.map((r) => r.icon);
    if (icons.includes(icon))
      fail(`icon "${icon}" is already used by a nav entry (icons must be unique)`);
    const menuSrc = readFileSync(
      path.join(root, "src/client/components/NavigationMenu.tsx"),
      "utf8",
    );
    const menuLines = menuSrc.split("\n");
    const hasIcon = menuLines.some((l) => l.trim().startsWith(`${icon}:`));
    if (!hasIcon) {
      fail(
        `icon key "${icon}" not found in NavigationMenu's NavIcons map — add the icon component there first, then re-run with --nav`,
      );
    }
    const maxOrder = Math.max(...navRoutes.map((r) => r.navEntry.navOrder));
    navEntry = {
      label,
      shortLabel,
      navOrder: maxOrder + 1,
      defaultVisible: true,
      badge,
      badgeType,
    };
  }

  // ---- build new contents --------------------------------------------------
  const route = { id, navGroup: id, crumb: title, category, icon, description };
  if (navEntry) route.navEntry = navEntry;
  const nextRoutes = [...routes, route].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const nextNav = { ...nav, routes: nextRoutes };
  // The data file is pure ASCII: non-ASCII characters are \uXXXX escapes.
  // Re-escape after stringify so the rewrite touches only the added route.
  const nextNavRaw =
    JSON.stringify(nextNav, null, 2).replace(
      /[\u0080-\uFFFF]/g,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
    ) + "\n";

  const panel = `import { Card, CardHeader, EmptyState, PageSection, PageTemplate } from "./components/ui";

/**
 * ${component} — scaffolded page (scripts/scaffold/new-page.mjs).
 * TODO: replace the Overview section with the page's real content.
 */
export function ${component}() {
  return (
    <PageTemplate title="${title}" scopeNote="${description}">
      <PageSection>
        <Card>
          <CardHeader
            title="Overview"
            subtitle="Scaffolded page — replace this card with the page's real content."
          />
          <EmptyState
            title="Under construction"
            description="This page was scaffolded; its content is not implemented yet."
          />
        </Card>
      </PageSection>
    </PageTemplate>
  );
}
`;

  const chatLines = chatSrc.split("\n");
  // Import: with the other top-level panel imports (Chat.tsx imports are
  // grouped, not sorted — the panel block is the PascalCase ./*.tsx lines).
  const panelImportRe = /^import .* from "\.\/[A-Z][A-Za-z]*";$/;
  let at = -1;
  chatLines.forEach((l, i) => {
    if (panelImportRe.test(l)) at = i + 1;
  });
  if (at === -1) {
    const anyLocal = chatLines
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => /^import .* from "\.\//.test(l));
    at = anyLocal.length ? anyLocal[anyLocal.length - 1].i + 1 : 0;
  }
  chatLines.splice(at, 0, `import { ${component} } from "./${component}";`);
  // TAB_CONTENT entry, right after the record opens. The key MUST be quoted:
  // a kebab-case id is not a valid bare identifier (`scaffold-probe: (` is
  // parsed as `scaffold - probe:` and breaks tsc).
  const tabOpen = chatLines.findIndex((l) => l.includes("const TAB_CONTENT"));
  if (tabOpen === -1) fail("TAB_CONTENT anchor not found");
  chatLines.splice(
    tabOpen + 1,
    0,
    `    "${id}": (`,
    `      <ErrorBoundary label="${label}">`,
    `        <${component} />`,
    `      </ErrorBoundary>`,
    `    ),`,
  );
  const nextChat = chatLines.join("\n");

  const gateLines = gateSrc.split("\n");
  insertBeforeClosing(
    gateLines,
    /const CONFORMING_ROUTES/,
    "};",
    [`  "${id}": "${panelRel}",`],
    "CONFORMING_ROUTES",
  );
  insertBeforeClosing(
    gateLines,
    /const EXPECTED_TAB_CONTENT_KEYS/,
    "];",
    [`  "${id}",`],
    "EXPECTED_TAB_CONTENT_KEYS",
  );
  const nextGate = gateLines.join("\n");

  // Route→template gate (#3136): the new route needs a `template`
  // register entry (state `template`, no wave — the well-formedness pin
  // forbids a wave on template-state entries) and a
  // CONFORMING_TEMPLATE_ROUTES entry, or the template gate fails on
  // day one. The register file is minified single-line JSON, so the
  // entry is inserted by brace matching (see insertTemplateEntry) and
  // every other byte is preserved.
  const templateEntry = {
    state: "template",
    file: panelRel,
    reason: "Scaffolded by scripts/scaffold/new-page.mjs; renders PageTemplate.",
  };
  const nextRegisterRaw = insertTemplateEntry(
    registerRaw,
    `"${id}":${JSON.stringify(templateEntry)}`,
  );
  const nextTemplatePin = insertConformingRoute(templatePinSrc, id);

  const pin = `import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const HERE = join(__dirname, "..");
function src(p: string): string {
  return readFileSync(join(HERE, p), "utf8");
}

describe("scaffolded page ${id}", () => {
  it("has a nav-config route wired to TAB_CONTENT and the conformance gates", () => {
    const nav = JSON.parse(src("src/supra/supraexp/config/nav-config.json")) as {
      routes: { id: string }[];
    };
    expect(nav.routes.map((r) => r.id)).toContain("${id}");
    const chat = src("src/client/Chat.tsx");
    expect(chat).toContain('    "${id}": (');
    expect(chat).toContain("<${component} />");
    const gate = src("tests/ux_conformance_gates_3047.test.ts");
    expect(gate).toContain("\\"${id}\\": \\"${panelRel}\\"");
    expect(gate).toContain("\\"${id}\\",");
    const panel = src("${panelRel}");
    expect(panel.split("<PageTemplate").length - 1).toBe(1);
    expect(panel).toContain('<PageTemplate title="${title}"');
    expect(panel).toContain('scopeNote="${description}"');
    expect(panel).not.toContain("<PageShell");
    // Issue #4825: the stub carries a card composition (Card +
    // CardHeader), so a scaffolded page passes the general
    // template-conformance rule on day one.
    expect(panel).toContain("<CardHeader");
    const register = JSON.parse(src("tests/ux_shell_exceptions_3047.json")) as {
      template: Record<string, { state: string }>;
    };
    expect(register.template["${id}"]?.state).toBe("template");
    const templatePin = src("tests/template_conformance_3136.test.ts");
    expect(templatePin).toContain('"${id}"');
  });
});
`;

  const fragment = `### Added
- New ${title} page (${id}): scaffolded template-conforming page wired into navigation and the conformance gates. Content implementation follows in its own issue.
`;

  // EXPECTED_IDS (route_table.test.ts) lists every route id: any scaffolded
  // route joins it, in sorted order, with or without --nav.
  let nextRouteTable = insertSortedId(readFileSync(routeTablePath, "utf8"), id);

  // Nav-count pins (only with --nav): the route count itself needs no bump —
  // it is asserted dynamically (ROUTES vs nav-config.json in
  // nav_config_data_2977). The three nav-count pins must move together.
  let nextNavData = navDataSrc;
  let nextNavBadges = navBadgesSrc;
  if (args.nav) {
    const orders = bumpCount(
      nextNavData,
      /expect\(orders\)\.toHaveLength\((\d+)\)/,
      "navOrders count",
    );
    nextNavData = orders.updated;
    const arr = bumpCount(nextNavData, /Array\.from\(\{\s*length:\s*(\d+) \}/, "navOrders array");
    nextNavData = arr.updated;
    if (orders.to !== null && arr.to !== null && orders.to !== arr.to)
      fail("navOrders count/array mismatch in nav_config_data_2977.test.ts");
    const navCount = bumpCount(nextNavBadges, /const NAV_COUNT = (\d+);/, "NAV_COUNT");
    nextNavBadges = navCount.updated;
    if (navCount.to !== null && orders.to !== null && navCount.to !== orders.to)
      fail("NAV_COUNT does not match navOrders count");
    const rtNav = bumpCount(
      nextRouteTable,
      /expect\(nav\)\.toHaveLength\((\d+)\)/,
      "route_table nav count",
    );
    nextRouteTable = rtNav.updated;
    const rtArr = bumpCount(
      nextRouteTable,
      /Array\.from\(\{\s*length:\s*(\d+) \}/,
      "route_table navOrders array",
    );
    nextRouteTable = rtArr.updated;
    if (
      (rtNav.to !== null && orders.to !== null && rtNav.to !== orders.to) ||
      (rtArr.to !== null && orders.to !== null && rtArr.to !== orders.to)
    )
      fail("route_table nav count does not match navOrders count");
  }

  const writes = [
    { file: panelRel, note: "new panel (PageTemplate + Overview section)" },
    {
      file: "src/supra/supraexp/config/nav-config.json",
      note: `route "${id}"${args.nav ? " with navEntry" : " (no navEntry — reachable by ?tab=" + id + ")"}`,
    },
    { file: "src/client/Chat.tsx", note: "import + TAB_CONTENT entry" },
    {
      file: "tests/ux_conformance_gates_3047.test.ts",
      note: "CONFORMING_ROUTES + EXPECTED_TAB_CONTENT_KEYS",
    },
    {
      file: "tests/ux_shell_exceptions_3047.json",
      note: 'template register entry (state "template")',
    },
    { file: "tests/template_conformance_3136.test.ts", note: "CONFORMING_TEMPLATE_ROUTES entry" },
    { file: pinRel, note: "new pin test" },
    { file: fragmentRel, note: "new changelog fragment" },
    {
      file: "tests/route_table.test.ts",
      note: "EXPECTED_IDS entry" + (args.nav ? " + nav entries pin bumped" : ""),
    },
  ];
  if (args.nav) {
    writes.push({ file: "tests/nav_config_data_2977.test.ts", note: "navOrders pins bumped" });
    writes.push({ file: "tests/nav_unique_icons_badges.test.ts", note: "NAV_COUNT bumped" });
  }

  if (args.dryRun) {
    console.log("new-page dry run — no files written:");
    for (const w of writes) console.log(`  ${w.file} — ${w.note}`);
    process.exit(0);
  }
  // Write through a helper: the changelog.d / tests parents always exist in
  // the repo, but a --root used by tests may not have them yet.
  function write(file, content) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  write(panelPath, panel);
  write(navPath, nextNavRaw);
  write(chatPath, nextChat);
  write(gatePath, nextGate);
  write(registerPath, nextRegisterRaw);
  write(templatePinPath, nextTemplatePin);
  write(pinPath, pin);
  write(fragmentPath, fragment);
  write(routeTablePath, nextRouteTable);
  if (args.nav) {
    write(navDataPath, nextNavData);
    write(navBadgesPath, nextNavBadges);
  }
  console.log(`new-page: scaffolded "${id}" (${component})`);
  for (const w of writes) console.log(`  wrote ${w.file}`);
  console.log(
    "Next: run the targeted tests (see script header), then tsc and the full suite before opening the PR.",
  );
}
