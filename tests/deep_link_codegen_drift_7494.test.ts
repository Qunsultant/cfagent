// @vitest-environment node
/**
 * Issue #7494 — deep-link action catalog codegen drift gate.
 *
 * The generated catalog (src/client/deepLinks.generated.ts) is derived
 * from the registry (src/supra/supraexp/config/nav-config.json `deepLinkSurfaces`) by
 * `npm run deep-links:gen`. This test fails the build if the checked-in
 * file drifts from the generator — forgetting to regenerate is impossible
 * to ship — and pins the two schedules action ids whose absence was the
 * original drift (`create` was a live view with no registry entry).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { generateDeepLinkCatalogSource } from "../scripts/generate/generate-deep-link-catalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = path.join(ROOT, "src", "supra", "supraexp", "config", "nav-config.json");
const GENERATED_PATH = path.join(
  ROOT,
  "src",
  "client",
  "deepLinks.generated.ts",
);

describe("deep-link action catalog codegen drift (#7494)", () => {
  it("keeps deepLinks.generated.ts synchronized with nav-config.json deepLinkSurfaces", () => {
    const navConfig = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    const expected = generateDeepLinkCatalogSource(navConfig);
    const actual = readFileSync(GENERATED_PATH, "utf8");
    expect(
      actual,
      "deep-link catalog drifted — run `npm run deep-links:gen`",
    ).toBe(expected);
  });

  it("registers the schedules action ids (create was live but unregistered before #7494)", () => {
    const generated = readFileSync(GENERATED_PATH, "utf8");
    expect(generated).toContain('"schedules:create"');
    expect(generated).toContain('"schedules:trigger-now"');
  });
});
