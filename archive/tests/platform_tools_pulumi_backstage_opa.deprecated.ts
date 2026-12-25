/**
 * Superseded-by: tests/supra/supraops/component/root-reorganization.generated.contract.small.i2.test.ts
 * (#8698 generated mirrored contract preserves every title at the
 * config/ homes; archived per deprecation lifecycle, zero callers.)
 */
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("platform tools introduction (Pulumi, Backstage, OPA)", () => {
  it("Pulumi TypeScript program exists, pinned, no cloud resources yet", () => {
    expect(existsSync("infra/pulumi/Pulumi.yaml")).toBe(true);
    expect(read("infra/pulumi/Pulumi.yaml")).toContain("runtime: nodejs");
    const pkg = JSON.parse(read("infra/pulumi/package.json"));
    expect(pkg.dependencies["@pulumi/pulumi"]).toBe("3.280.0");
    expect(read("infra/pulumi/index.ts")).toContain("@pulumi/pulumi");
  });

  it("Backstage catalog describes the system and component", () => {
    const catalog = read("catalog-info.yaml");
    expect(catalog).toContain("backstage.io/v1alpha1");
    expect(catalog).toContain("kind: System");
    expect(catalog).toContain("kind: Component");
    expect(existsSync(".backstage/templates/capability/template.yaml")).toBe(true);
  });

  it("OPA policy is default-deny with tests, compose service pinned localhost-only", () => {
    const rego = read("policy/opa/suprahub/authz.rego");
    expect(rego).toContain("default allow := false");
    expect(existsSync("policy/opa/suprahub/authz_test.rego")).toBe(true);
    const compose = read("docker-compose.yml");
    expect(compose).toContain("openpolicyagent/opa:1.23.2");
    expect(compose).toContain("127.0.0.1:8181:8181");
  });

  it("tech-stack records all three as Decided, OPA no longer merely Proposed", () => {
    const stack = read("docs/architecture/foundations/technology/tech-stack.md");
    expect(stack).toMatch(/\| Pulumi \|.*\| Decided \|/);
    expect(stack).toMatch(/\| Backstage \|.*\| Decided \|/);
    expect(stack).toMatch(/\| Open Policy Agent \(OPA\) \|.*\| Decided \|/);
    expect(stack).not.toMatch(/\| Open Policy Agent \(OPA\) \|.*\| Proposed \|/);
  });
});
