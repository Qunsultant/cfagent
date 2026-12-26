// Cases generated from the SupraSec env-port definition (#8628):
// the orchestratorAgent accessor is deleted, no DO binding leaks.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
// pin-source: filesystem census of src/ (derived invariant, #7666 slice 3)
const OLD = ["src/data/sessionPorts.ts","src/data/tokenPorts.ts","src/data/d1SessionAdapter.ts","src/data/d1CredentialAdapter.ts","src/data/d1MembershipAdapter.ts","src/config/sessionSecret.ts","src/a2a/meshCredentials.ts","src/oauth.ts","src/session.ts","src/services/tenantCredentialStore.ts"];
function walk(dir: string): string[] { return readdirSync(dir).flatMap((e) => { const p = join(dir, e); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
describe("SupraSec residency slice 3 (#7666)", () => {
  it("old locations are gone, homes exist", () => {
    for (const p of OLD) expect(existsSync(p), p).toBe(false);
    expect(existsSync("src/supra/suprasec/ports/sessionPorts.ts")).toBe(true);
    expect(existsSync("src/supra/suprasec/adapters/d1SessionAdapter.ts")).toBe(true);
    expect(existsSync("src/supra/suprasec/core/identity/meshCredentials.ts")).toBe(true);
  });
  it("zero callers import old locations", () => {
    const offenders: string[] = [];
    for (const f of [...walk("src"), ...walk("tests")].filter((f) => /\.tsx?$/.test(f))) {
      const t = readFileSync(f, "utf8");
      if (/from "[^"]*\/(sessionPorts|tokenPorts|d1SessionAdapter|d1CredentialAdapter|d1MembershipAdapter|sessionSecret|meshCredentials)"/.test(t) && !f.includes("supra/suprasec/")) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });
});

describe("SupraSec env port (#8628)", () => {
  it("envPort/envAdapter carry no orchestratorAgent accessor", () => {
    for (const f of ["src/supra/suprasec/ports/envPort.ts", "src/supra/suprasec/adapters/envAdapter.ts"]) {
      expect(readFileSync(f, "utf8")).not.toContain("orchestratorAgent");
    }
  });
});
