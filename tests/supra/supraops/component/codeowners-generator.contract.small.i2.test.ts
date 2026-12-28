/**
 * #9007 — codeowners generator contract: one review-owner
 * definition (SupraReg catalogue) emits both artifacts;
 * registered accounts only in CODEOWNERS, full registry in
 * config/ci/owner-reviews.json; invalid definitions refuse.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { REVIEW_OWNERS } from "@supra/reg";
import {
  codeownersGenerator,
  defaultGeneratorRegistry,
  generateCodeowners,
  validateReviewOwners,
  type ReviewOwnerEntry,
} from "../../../../src/supra/supraops/generation/index";

const root = path.resolve(__dirname, "../../../..");

describe("codeowners generator (#9007)", () => {
  it("is registered exactly once in the one registry", () => {
    const ids = defaultGeneratorRegistry()
      .list()
      .map((generator) => generator.id);
    expect(ids.filter((id) => id === "codeowners")).toHaveLength(1);
    expect(codeownersGenerator.id).toBe("codeowners");
  });

  it("emits both artifacts from the one definition, matching disk", () => {
    const artifacts = generateCodeowners(REVIEW_OWNERS);
    expect(artifacts.map((a) => a.path)).toEqual([
      ".github/CODEOWNERS",
      "config/ci/owner-reviews.json",
    ]);
    for (const artifact of artifacts) {
      expect(readFileSync(path.join(root, artifact.path), "utf8")).toBe(
        artifact.content,
      );
    }
  });

  it("CODEOWNERS carries registered accounts only; unregistered are comments", () => {
    const [codeowners] = generateCodeowners(REVIEW_OWNERS);
    expect(codeowners.content).toContain("/src/supra/suprasec/** @bdhmrs73");
    expect(codeowners.content).toContain("/src/supra/suprares/** @bashree-sys");
    for (const line of codeowners.content.split("\n")) {
      if (line.startsWith("/") && line.includes("@")) {
        expect(line).not.toContain("supraexp");
      }
    }
    expect(codeowners.content).toContain(
      "# src/supra/supraexp/**  (unregistered: CPO-dhmp",
    );
  });

  it("owner-reviews.json carries the full registry incl. unregistered", () => {
    const [, registry] = generateCodeowners(REVIEW_OWNERS);
    const parsed = JSON.parse(registry.content) as {
      domains: { domain: string; account: string | null; paths: string[] }[];
    };
    expect(parsed.domains.map((d) => d.domain)).toEqual(
      REVIEW_OWNERS.map((entry) => entry.domain),
    );
    const experience = parsed.domains.find((d) => d.domain === "experience");
    expect(experience?.account).toBeNull();
    expect(experience?.paths).toContain("src/supra/supraexp/**");
    expect(experience?.paths).toContain("docs/supra/supraexp.md");
  });

  it("refuses duplicate domain, duplicate capability, bad handle", () => {
    const base: ReviewOwnerEntry = {
      domain: "security",
      lane: "CISO-bhdm",
      account: "bdhmrs73",
      sharedAccount: false,
      capabilities: ["suprasec"],
      extraPaths: [],
    };
    expect(() => validateReviewOwners([base, base])).toThrow(/duplicate domain/);
    expect(() =>
      validateReviewOwners([
        base,
        { ...base, domain: "other", lane: "X-1" },
      ]),
    ).toThrow(/claimed by both/);
    expect(() =>
      validateReviewOwners([{ ...base, account: "not a handle!" }]),
    ).toThrow(/invalid GitHub handle/);
    expect(() =>
      validateReviewOwners([
        { ...base, extraPaths: ["src/supra/suprasec/**"] },
      ]),
    ).toThrow(/duplicates path/);
  });

  it("emits nothing when the context injects no definition", () => {
    expect(
      codeownersGenerator.generate({
        definitions: [],
        options: { seed: 1, validCasesPerOperation: 0, strictSecurityMetadata: false },
      }),
    ).toEqual([]);
  });
});
