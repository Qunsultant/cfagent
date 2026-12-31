#!/usr/bin/env node
/**
 * Generates the typed deep-link action catalog in
 * src/client/deepLinks.generated.ts from the registry
 * (src/supra/supraexp/config/nav-config.json `deepLinkSurfaces`, issue #7494).
 *
 * Usage:
 *   node scripts/generate/generate-deep-link-catalog.mjs          # regenerate deepLinks.generated.ts
 *   node scripts/generate/generate-deep-link-catalog.mjs --check  # exit 1 if it is stale
 *
 * The catalog is generated, not hand-written: nav-config.json is the one
 * source of truth for which views/actions have a URL. Never hand-edit the
 * generated file; edit the registry and re-run this script. The drift test
 * tests/supra/supraexp/component/deep-link-generated.contract.small.i2.test.ts fails the build if the
 * checked-in file drifts from the generator.
 *
 * Action id shape: `surface:value` when the surface's param is the
 * canonical `view` (the common case: `schedules:trigger-now`), else
 * `surface:param:value` so a distinct-param surface can never collide
 * with a `view` surface (`schedules-goals:section:add`). Surfaces with
 * no fixed page (host-dependent, e.g. modals) have no addressable id
 * and are omitted; they are listed in the generated header so the
 * omission is visible, not silent.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { generatedOutputMatches } from "../../src/supra/suprakit/generators/generated-output-compare.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const configPath = path.join(root, "src", "supra", "supraexp", "config", "nav-config.json");
const outPath = path.join(root, "src", "client", "deepLinks.generated.ts");
const check = process.argv.includes("--check");

/**
 * Pure: nav-config JSON in, generated TypeScript source out. Exported so
 * the drift test can import this module and compare without shelling out.
 */
export function generateDeepLinkCatalogSource(navConfig) {
  const surfaces = navConfig?.deepLinkSurfaces ?? [];
  const entries = [];
  const omitted = [];
  for (const def of surfaces) {
    const surface = def?.surface;
    const page = def?.page ?? null;
    const pageView = def?.pageView ?? null;
    const param = def?.param;
    const values = def?.values ?? [];
    if (typeof surface !== "string" || typeof param !== "string") continue;
    if (page === null) {
      omitted.push(surface);
      continue;
    }
    for (const value of values) {
      if (typeof value !== "string") continue;
      const id = param === "view" ? `${surface}:${value}` : `${surface}:${param}:${value}`;
      entries.push({ id, surface, page, pageView, param, value });
    }
  }
  entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  omitted.sort();

  const lines = [];
  lines.push("/**");
  lines.push(" * GENERATED — do not hand-edit. Regenerate with `npm run deep-links:gen`");
  lines.push(" * (scripts/generate/generate-deep-link-catalog.mjs, issue #7494). Source of truth:");
  lines.push(" * src/supra/supraexp/config/nav-config.json `deepLinkSurfaces`. The drift test");
  lines.push(
    " * tests/supra/supraexp/component/deep-link-generated.contract.small.i2.test.ts fails the build if this",
  );
  lines.push(" * file is stale.");
  if (omitted.length > 0) {
    lines.push(" *");
    lines.push(
      ` * Surfaces without a fixed page (not addressable, omitted): ${omitted.join(", ")}.`,
    );
  }
  lines.push(" */");
  lines.push("");
  lines.push("export interface DeepLinkActionTarget {");
  lines.push("  surface: string;");
  lines.push("  page: string;");
  lines.push("  pageView?: string;");
  lines.push("  param: string;");
  lines.push("  value: string;");
  lines.push("}");
  lines.push("");
  lines.push("export const DEEP_LINK_ACTIONS = {");
  for (const e of entries) {
    const target = { surface: e.surface, page: e.page, param: e.param, value: e.value };
    if (e.pageView) target.pageView = e.pageView;
    // JSON.stringify keeps key order stable: surface, page, pageView?, param, value.
    const ordered = {};
    ordered.surface = target.surface;
    ordered.page = target.page;
    if (target.pageView) ordered.pageView = target.pageView;
    ordered.param = target.param;
    ordered.value = target.value;
    lines.push(`  ${JSON.stringify(e.id)}: ${JSON.stringify(ordered)},`);
  }
  lines.push("} as const;");
  lines.push("");
  lines.push("export type DeepLinkActionId = keyof typeof DEEP_LINK_ACTIONS;");
  // Platform-wide generated nav URLs: one definition (nav-config.json routes/
  // subMenus/platformAdminSections/syntheticNavItems/deepLinks) generates every
  // menu/sub-menu/tab/sub-tab address. Canonical href carries nav=<key> so
  // destination aliases are named, never duplicate canonical URLs.
  const nav = new Map();
  const add = (key, base) => {
    if (nav.has(key)) throw new Error(`UNIQUE_URL_DUPLICATE_KEY ${key}`);
    const sep = base.includes("?") ? "&" : "?";
    const href = base.startsWith("/") ? base : `${base}${sep}nav=${encodeURIComponent(key)}`;
    nav.set(key, { key, base, href });
  };
  for (const r of navConfig?.routes ?? []) if (r.id) add(r.id, r.url ?? `?tab=${r.id}`);
  for (const [parent, items] of Object.entries(navConfig?.subMenus ?? {}))
    for (const i of items ?? [])
      if (i.id) add(`${parent}:${i.id}`, i.url ?? `?tab=${parent}&view=${i.id}`);
  for (const sec of navConfig?.platformAdminSections ?? [])
    for (const i of sec.items ?? [])
      if (i.id) add(`platform-admin:${i.id}`, i.url ?? `?tab=platform-admin&view=${i.id}`);
  for (const i of navConfig?.syntheticNavItems ?? [])
    if (i.id && !nav.has(i.id)) add(i.id, i.url ?? `?tab=${i.id}`);
  for (const [key, v] of Object.entries(navConfig?.deepLinks ?? {})) {
    if (nav.has(key)) continue;
    const base =
      v.href ??
      `?tab=${v.tab}${v.view ? `&view=${v.view}` : ""}${Object.entries(v.params ?? {})
        .map(([k, val]) => `&${k}=${encodeURIComponent(val)}`)
        .join("")}`;
    add(key, base);
  }
  const navEntries = [...nav.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  const seen = new Map();
  for (const e of navEntries) {
    if (seen.has(e.href)) throw new Error(`UNIQUE_URL_DUPLICATE_CANONICAL ${e.href}`);
    seen.set(e.href, e.key);
  }
  const byBase = new Map();
  for (const e of navEntries) {
    if (!byBase.has(e.base)) byBase.set(e.base, []);
    byBase.get(e.base).push(e.key);
  }
  const aliases = [...byBase.entries()]
    .filter(([, k]) => k.length > 1)
    .map(([base, keys]) => ({ base, keys }))
    .sort((a, b) => (a.base < b.base ? -1 : 1));
  lines.push("");
  lines.push("export const GENERATED_NAV_URLS = {");
  for (const e of navEntries) lines.push(`  ${JSON.stringify(e.key)}: ${JSON.stringify(e.href)},`);
  lines.push("} as const;");
  lines.push("export type GeneratedNavKey = keyof typeof GENERATED_NAV_URLS;");
  lines.push(`export const GENERATED_NAV_ALIASES = ${JSON.stringify(aliases)} as const;`);
  lines.push(`export const GENERATED_ACTION_URLS = {`);
  for (const e of entries) {
    const base = `?tab=${e.page}${e.pageView ? `&view=${e.pageView}` : ""}&${e.param}=${encodeURIComponent(e.value)}`;
    lines.push(
      `  ${JSON.stringify(e.id)}: ${JSON.stringify(`${base}&action=${encodeURIComponent(e.id)}`)},`,
    );
  }
  lines.push("} as const;");
  lines.push("");
  return lines.join("\n");
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const navConfig = JSON.parse(readFileSync(configPath, "utf8"));
  const source = generateDeepLinkCatalogSource(navConfig);
  if (check) {
    const current = readFileSync(outPath, "utf8");
    if (!generatedOutputMatches(current, source)) {
      console.error(
        "src/client/deepLinks.generated.ts is stale — run `npm run deep-links:gen` to regenerate it.",
      );
      process.exit(1);
    }
    console.log("src/client/deepLinks.generated.ts is up to date.");
  } else {
    writeFileSync(outPath, source);
    console.log("Regenerated src/client/deepLinks.generated.ts.");
  }
}
