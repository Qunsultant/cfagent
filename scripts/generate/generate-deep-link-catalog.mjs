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
import { generatedOutputMatches } from "./generated-output-compare.mjs";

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
