// @vitest-environment node
/**
 * Server-side app name pins (issue #6709, follow-up to PR #6741).
 *
 * PR #6741 migrated the signed-in app onto the BrandPort, but the
 * signed-out pages never read the manifest: the landing page and the
 * GitHub OAuth login page rendered workerSettings.app.name, whose
 * file default was "NextGenTP" in environment.config.json, with a
 * hardcoded "NextGenTP" fallback in two more places. The live site
 * still showed "NextGenTP — Institutional Autonomous Trading ..." and
 * "Sign in to NextGenTP" after the merge (live-verified 2026-11-28).
 *
 * The fix: the manifest is the single source. environment.config.json
 * carries no defaults.app.name; the resolution fallback in
 * src/config/environment.ts is the BrandPort platform name; the login
 * page's fallback is the same. A still-set APP_NAME env var wins
 * (operator override, unchanged). The landing header badge is the
 * manifest badge, not a hardcoded "PRO".
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { getBrandManifest } from "../src/config/brand";
import { resolveEnvironmentConfig } from "../src/config/environment";
import { renderLandingPage } from "../src/landing";
import { renderLoginPage } from "../src/oauth";
import type { Env } from "../src/types";

describe("server app name reads the BrandPort (issue #6709)", () => {
  it("resolves to the manifest platform name with no env set", () => {
    const manifestName = getBrandManifest().platform.name;
    expect(manifestName).toBe("SupraHub");
    expect(resolveEnvironmentConfig({}).workerSettings.app.name).toBe(manifestName);
  });

  it("a still-set APP_NAME env var wins (operator override)", () => {
    const env = { APP_NAME: "Acme" } as Partial<Env>;
    expect(resolveEnvironmentConfig(env).workerSettings.app.name).toBe("Acme");
  });

  it("environment.config.json carries no defaults.app.name — the manifest is the only source", () => {
    const config = JSON.parse(readFileSync("src/config/environment.config.json", "utf8")) as {
      defaults?: { app?: Record<string, unknown> };
    };
    expect(config.defaults?.app ?? {}).not.toHaveProperty("name");
  });

  it("no NextGenTP literal remains in the server name path (comments included)", () => {
    for (const file of [
      "src/config/environment.ts",
      "src/supra/suprasec/core/identity/githubOAuth.ts",
      "src/server/routes/core.ts",
      "src/config/environment.config.json",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must not contain NextGenTP`).not.toContain("NextGenTP");
    }
  });

  it("login page renders the manifest name, never the old name", () => {
    const html = renderLoginPage({} as unknown as Env);
    expect(html).toContain('<title>SupraHub — Sign In</title>');
    expect(html).toContain('Sign in to <span class="brand-gradient">SupraHub</span>');
    expect(html).not.toContain("NextGenTP");
  });

  it("landing page renders the manifest name and badge with no appName passed", () => {
    const html = renderLandingPage();
    const manifest = getBrandManifest();
    expect(html).toContain(`<title>${manifest.platform.name} — Institutional Autonomous Trading`);
    expect(html).toContain(
      `<span class="brand-name">${manifest.platform.name} <span class="brand-badge">${manifest.platform.badge}</span></span>`,
    );
    expect(html).not.toContain("NextGenTP");
  });

  it("landing page honors an explicit appName (operator override path)", () => {
    const html = renderLandingPage("Acme");
    expect(html).toContain("<title>Acme — Institutional Autonomous Trading");
    expect(html).toContain('<span class="brand-name">Acme ');
  });
});
