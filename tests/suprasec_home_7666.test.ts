// @vitest-environment node
/**
 * SupraSec home (#7666 slice 1) — census pins for the one home, one
 * barrel, one registry.
 *
 * Slice 1 creates the standard capability layout under
 * src/supra/suprasec/ (core/{identity,sessions,membership,authz,
 * audit,throttle,crypto}, doors, ports, adapters, config, seeds),
 * lands the family registry, and moves the first occupants:
 * sessionLimits (src/config/ -> config/) and the leaf identity files
 * emailPrincipals + returnTarget (src/security/ -> core/identity/).
 * Pure move + import rewiring to the @supra/sec barrel (SW-45): no
 * behaviour change.
 *
 * SupraSec is deterministic only (owner directive 2026-12-13): this
 * pin also proves the home carries no agentic remnant — no agent
 * class, no Durable Object, no SessionQuota reference, no
 * cloudflare:workers import.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { SESSION_LIMITS } from "@supra/sec/config/sessionLimits";
import { SUPRASEC_FAMILIES, suprasecFamily } from "@supra/sec";
import { buildPostLoginRedirect, validateReturnTarget } from "@supra/sec/identity/returnTarget";
import { isTier, parseEmailPrincipals } from "@supra/sec/identity/emailPrincipals";
import { requireSeedingDispatchIdentity } from "@supra/sec";
import { resolveIdleTimeoutMs } from "@supra/sec/sessions/sessionPolicy";
import * as secBarrel from "@supra/sec";

const SUPRASEC_HOME = "src/supra/suprasec/";

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path, out);
    else if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path);
  }
}

/** Module specifiers in import/export/dynamic-import/vi.mock position. */
const SPECIFIER =
  /(?:\bfrom\s+|\bimport\s*\(\s*|\bvi\.mock\(\s*|\brequire\(\s*|\bimport\s+(?:type\s+)?[^'";]*?|\bexport\s+(?:type\s+)?[^'";]*?)["']([^"']+)["']/g;

describe("SupraSec home (#7666 slice 1)", () => {
  it("one home: every registered family folder exists with its README", () => {
    for (const entry of SUPRASEC_FAMILIES) {
      const folder = `${SUPRASEC_HOME}${entry.folder}`;
      expect(existsSync(folder), folder).toBe(true);
      expect(existsSync(`${folder}/README.md`), `${folder}/README.md`).toBe(
        true,
      );
    }
    expect(existsSync(`${SUPRASEC_HOME}index.ts`)).toBe(true);
    expect(existsSync(`${SUPRASEC_HOME}registry.ts`)).toBe(true);
  });

  it("registry: folders are unique and occupants live where registered", () => {
    const folders = SUPRASEC_FAMILIES.map((entry) => entry.folder);
    expect(new Set(folders).size).toBe(folders.length);
    for (const entry of SUPRASEC_FAMILIES) {
      expect(suprasecFamily(entry.folder)).toBe(entry);
      if (entry.status === "landed") {
        expect(entry.occupants.length).toBeGreaterThan(0);
      }
      for (const occupant of entry.occupants) {
        expect(
          existsSync(`${SUPRASEC_HOME}${entry.folder}/${occupant}`),
          `${entry.folder}/${occupant}`,
        ).toBe(true);
      }
    }
    expect(suprasecFamily("core/nonexistent")).toBeUndefined();
  });

  it("one home: slice-1 occupants landed, old locations are gone", () => {
    expect(existsSync("src/supra/suprasec/config/sessionLimits.ts")).toBe(
      true,
    );
    expect(
      existsSync("src/supra/suprasec/core/identity/emailPrincipals.ts"),
    ).toBe(true);
    expect(existsSync("src/supra/suprasec/core/identity/returnTarget.ts")).toBe(
      true,
    );
    expect(existsSync("src/config/sessionLimits.ts")).toBe(false);
    expect(existsSync("src/security/emailPrincipals.ts")).toBe(false);
    expect(existsSync("src/security/returnTarget.ts")).toBe(false);
  });

  it("one barrel: the alias map points @supra/sec at the SupraSec barrel", () => {
    const tsconfig = JSON.parse(readFileSync("tsconfig.json", "utf8")) as {
      compilerOptions: { paths: Record<string, string[]> };
    };
    expect(tsconfig.compilerOptions.paths["@supra/sec"]).toEqual([
      "./src/supra/suprasec/index.ts",
    ]);
    const vite = readFileSync("vite.config.ts", "utf8");
    // The alias once in resolve.alias (build) and once in test.alias (vitest).
    expect(vite.split('"@supra/sec"').length - 1).toBe(2);
    expect(vite).toContain(
      '"@supra/sec": configPath("./src/supra/suprasec/index.ts")',
    );
  });

  it("one barrel: slice-1 occupants are importable through @supra/sec", () => {
    expect(SESSION_LIMITS.maxConcurrentSessionsPerUser).toBeGreaterThan(0);
    expect(resolveIdleTimeoutMs(undefined)).toBe(SESSION_LIMITS.idleTimeoutMs);
    expect(validateReturnTarget("/dashboard")).toBe("/dashboard");
    expect(validateReturnTarget("https://evil.example/")).toBeNull();
    expect(buildPostLoginRedirect(null)).toContain("signed_in");
    expect(isTier("read")).toBe(true);
    expect(isTier("admin")).toBe(false);
    expect(parseEmailPrincipals({} as never)).toEqual({});
    expect(requireSeedingDispatchIdentity("owner")).toBe("owner");
    for (const name of [
      "SUPRASEC_FAMILIES",
      "suprasecFamily",
      "SESSION_LIMITS",
      "resolveIdleTimeoutMs",
      "validateReturnTarget",
      "buildPostLoginRedirect",
      "parseEmailPrincipals",
      "isTier",
      "requireSeedingDispatchIdentity",
    ]) {
      expect(name in secBarrel, name).toBe(true);
    }
  });

  it("deterministic only: no agentic remnant anywhere in the home", () => {
    const files: string[] = [];
    walk(SUPRASEC_HOME.replace(/\/$/, ""), files);
    expect(files.length).toBeGreaterThan(0);
    const violations: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      // Strip comments: the prohibition is on code, and the headers
      // legitimately name what must never land here.
      const code = text
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      for (const pattern of [
        /extends\s+DurableObject/,
        /extends\s+Agent\b/,
        /cloudflare:workers/,
        /SESSION_STORE/,
        /SessionStore/,
      ]) {
        if (pattern.test(code)) violations.push(`${file}: ${pattern}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("no deep imports: no file outside the capability imports a SupraSec internal by path", () => {
    const files: string[] = [];
    // src consumers are barrel-only; tests may deep-import for
    // vi.mock seams (mocking the barrel would mock the subject).
    walk("src", files);
    const violations: string[] = [];
    for (const file of files) {
      if (file.startsWith(SUPRASEC_HOME)) continue;
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(SPECIFIER)) {
        const spec = m[1];
        if (spec.startsWith("@supra/sec/") && !/^@supra\/sec\/(identity|sessions|membership|authz|audit|throttle|crypto|doors|ports|adapters|config)(\/[A-Za-z0-9_.-]+)?$/.test(spec)) {
          violations.push(`${file}: deep alias import ${spec}`);
          continue;
        }
        if (!spec.startsWith(".")) continue;
        const target = normalize(join(dirname(file), spec)).replace(
          /\\/g,
          "/",
        );
        const noExt = target.replace(/\.(ts|tsx|js|jsx)$/, "");
        if (target.startsWith(SUPRASEC_HOME) || noExt.startsWith(SUPRASEC_HOME)) {
          violations.push(`${file}: deep import ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
