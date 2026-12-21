#!/usr/bin/env node
/**
 * Ctrl+K generation (#7947, owner direction 2026-12-20): Ctrl+K must
 * never be a hand list. One definition, consumed everywhere:
 *
 *   src/supra/supraexp/config/nav-config.json   (the one nav registry)
 *     -> src/supra/suprareg/catalogue/navSurfaces.generated.ts
 *        (every nav-visible surface registered in SupraReg, kind
 *        "navSurface" — registration is generated, never hand-copied)
 *     -> src/client/ctrlKIndex.generated.ts
 *        (the Ctrl+K palette index, derived from the SupraReg
 *        navSurface entries above; StockSearchBar consumes only this)
 *
 * Usage:
 *   node scripts/generate-ctrlk-index.mjs          # regenerate both files
 *   node scripts/generate-ctrlk-index.mjs --check  # exit 1 (coded) if stale
 *
 * CI/CD: the drift test tests/ctrlk_generated_7947.test.ts runs in the
 * PR test shards, and scripts/verify-tier1.sh runs `--check`, so every
 * Entries carry id only, never a ?tab= url literal: the registry
 * layer (routes.ts/router.ts) owns url construction (#7320 census).
 * PR that adds/renames/retires a surface fails until Ctrl+K is
 * regenerated. Never hand-edit the generated files.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "src", "supra", "supraexp", "config", "nav-config.json");
const regOutPath = path.join(root, "src", "supra", "suprareg", "catalogue", "navSurfaces.generated.ts");
const ctrlkOutPath = path.join(root, "src", "client", "ctrlKIndex.generated.ts");
const check = process.argv.includes("--check");

/**
 * Pure: nav-config JSON in, SupraReg navSurface entries out. Every
 * nav-visible surface registers: routes carrying `navEntry`, plus
 * synthetic nav items whose id is not already a nav route (dedupe by
 * id, route wins). Retired routes (no navEntry) never register, so a
 * retired id can never linger in Ctrl+K.
 */
export function navSurfaceEntries(navConfig) {
  const entries = [];
  const seen = new Set();
  const push = (entry) => {
    if (seen.has(entry.id)) {
      const err = new Error(`CTRLK_DUPLICATE_NAV_ID: ${entry.id}`);
      err.code = "CTRLK_DUPLICATE_NAV_ID";
      throw err;
    }
    seen.add(entry.id);
    entries.push(entry);
  };
  const routes = [...(navConfig?.routes ?? [])]
    .filter((r) => r && typeof r.id === "string" && r.navEntry)
    .sort((a, b) => (a.navEntry.navOrder ?? 0) - (b.navEntry.navOrder ?? 0));
  for (const r of routes) {
    push({
      id: r.id,
      kind: "navSurface",
      shortName: r.navEntry.label,
      description: r.description ?? r.navEntry.label,
      capability: r.category,
      lifecycle: "configured",
      precedence: (r.navEntry.navOrder ?? 0) + 1,
      category: r.category,
      icon: r.icon,
    });
  }
  let syntheticOrder = 0;
  for (const s of navConfig?.syntheticNavItems ?? []) {
    if (!s || typeof s.id !== "string" || seen.has(s.id)) continue;
    syntheticOrder += 1;
    push({
      id: s.id,
      kind: "navSurface",
      shortName: s.label,
      description: s.description ?? s.label,
      capability: s.category,
      lifecycle: "configured",
      precedence: 1000 + syntheticOrder,
      category: s.category,
      icon: s.icon,
    });
  }
  return entries;
}

const HEADER = (what, test) => [
  "/**",
  ` * GENERATED — do not hand-edit. Regenerate with \`npm run ctrlk:gen\``,
  ` * (scripts/generate-ctrlk-index.mjs, issue #7947). ${what}`,
  ` * The drift test ${test} fails every PR build if this file is stale.`,
  " */",
  "",
];

/** Pure: nav-config JSON in, SupraReg navSurfaces.generated.ts source out. */
export function generateNavSurfacesSource(navConfig) {
  const entries = navSurfaceEntries(navConfig);
  const lines = HEADER(
    "Source of truth: src/supra/supraexp/config/nav-config.json (routes with navEntry + syntheticNavItems), registered in SupraReg as kind \"navSurface\".",
    "tests/ctrlk_generated_7947.test.ts",
  );
  lines.push('import type { PickerEntry } from "./types";');
  lines.push("");
  lines.push("export interface NavSurfaceEntry extends PickerEntry {");
  lines.push('  kind: "navSurface";');
  lines.push("  category: string;");
  lines.push("  icon: string;");
  lines.push("}");
  lines.push("");
  lines.push("export const NAV_SURFACES: readonly NavSurfaceEntry[] = [");
  for (const e of entries) lines.push(`  ${JSON.stringify(e)},`);
  lines.push("];");
  lines.push("");
  return lines.join("\n");
}

/** Pure: nav-config JSON in, Ctrl+K index source out (derived from the SupraReg entries). */
export function generateCtrlKIndexSource(navConfig) {
  const entries = navSurfaceEntries(navConfig).map((e) => ({
    id: e.id,
    label: e.shortName,
    category: e.category,
    icon: e.icon,
  }));
  const lines = HEADER(
    "Derived from the SupraReg navSurface registration (src/supra/suprareg/catalogue/navSurfaces.generated.ts); StockSearchBar consumes only this index.",
    "tests/ctrlk_generated_7947.test.ts",
  );
  lines.push("export interface CtrlKNavEntry {");
  lines.push("  id: string;");
  lines.push("  label: string;");
  lines.push("  category: string;");
  lines.push("  icon: string;");
  lines.push("}");
  lines.push("");
  lines.push("export const CTRL_K_NAV_INDEX: readonly CtrlKNavEntry[] = [");
  for (const e of entries) lines.push(`  ${JSON.stringify(e)},`);
  lines.push("];");
  lines.push("");
  return lines.join("\n");
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const navConfig = JSON.parse(readFileSync(configPath, "utf8"));
  const outputs = [
    { path: regOutPath, rel: "src/supra/suprareg/catalogue/navSurfaces.generated.ts", code: "SUPRAREG_NAV_SURFACES_STALE", source: generateNavSurfacesSource(navConfig) },
    { path: ctrlkOutPath, rel: "src/client/ctrlKIndex.generated.ts", code: "CTRLK_INDEX_STALE", source: generateCtrlKIndexSource(navConfig) },
  ];
  if (check) {
    let stale = false;
    for (const o of outputs) {
      if (readFileSync(o.path, "utf8") !== o.source) {
        console.error(`${o.code}: ${o.rel} is stale — run \`npm run ctrlk:gen\` to regenerate it.`);
        stale = true;
      }
    }
    if (stale) process.exit(1);
    console.log("Ctrl+K index and SupraReg navSurfaces are up to date.");
  } else {
    for (const o of outputs) {
      writeFileSync(o.path, o.source);
      console.log(`Regenerated ${o.rel}.`);
    }
  }
}
