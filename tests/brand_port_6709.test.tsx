/** @vitest-environment jsdom */
/**
 * Brand manifest + BrandPort pins (issue #6709).
 *
 * The SupraLab/SupraHub brand lives in `config/brand.json` — the single
 * source of truth. App code reads it ONLY through the BrandPort
 * (`src/config/brand.ts`, JSON adapter for now; a D1 adapter lands later
 * with zero app change). The CapabilityMapView renders from the port.
 *
 * Pins in this file:
 * - manifest shape: fifteen capabilities in draft order, statuses per
 *   docs/supra/supralab.md §4, pipeline, footer,
 *   handles, logo, SupraStack mapping, unmapped features.
 * - port conformance: JsonBrandAdapter satisfies the BrandPort contract.
 * - validation: a bad manifest is rejected and the live one survives.
 * - brand census (runtime sources only): no Supra/NextGenTP/OpenAIMP
 *   literal in the map component or the port — the manifest is the only
 *   place those names live. The expected values below are the pin data
 *   itself, not app code.
 * - rename drill: different names in the manifest render on the map,
 *   no old names remain.
 */
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  JsonBrandAdapter,
  getBrandManifest,
  getBrandPort,
  setBrandManifest,
  validateBrandManifest,
  type BrandManifest,
} from "../src/config/brand";
import brandJson from "../config/brand.json";
import { CapabilityMapView } from "../src/client/CapabilityMapView";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const ORIGINAL_MANIFEST: BrandManifest = JSON.parse(JSON.stringify(brandJson));

const CAPABILITY_KEYS = [
  "supraflo",
  "supratik",
  "supraque",
  "supratap",
  "suprabox",
  "suprasim",
  "suprakno",
  "supraud",
  "suprasyn",
  "supraexe",
  "supracap",
  "suprapre",
  "supralin",
  "suprasec",
  "supraexp",
];

afterEach(() => {
  setBrandManifest(ORIGINAL_MANIFEST);
});

describe("brand manifest (issue #6709)", () => {
  it("has fifteen capabilities in draft order, with the supralab §4 statuses", () => {
    const manifest = getBrandManifest();
    expect(manifest.version).toBe(1);
    expect(manifest.capabilities.map((capability) => capability.key)).toEqual(CAPABILITY_KEYS);
    expect(
      Object.fromEntries(manifest.capabilities.map((capability) => [capability.key, capability.status])),
    ).toEqual({
      supraflo: "available",
      supratik: "available",
      supraque: "partial",
      supratap: "partial",
      suprabox: "partial",
      suprasim: "partial",
      suprakno: "partial",
      supraud: "partial",
      suprasyn: "not-available",
      supraexe: "partial",
      supracap: "partial",
      suprapre: "partial",
      supralin: "partial",
      suprasec: "partial",
      supraexp: "partial",
    });
  });

  it("carries the company, platform, pipeline, footer, handles, and logo", () => {
    const manifest = getBrandManifest();
    expect(manifest.company).toEqual({
      name: "SupraLab",
      shortName: "SupraLab",
      description: "The company. Owns the platform, the brand, and the operator relationship.",
    });
    expect(manifest.platform.name).toBe("SupraHub");
    expect(manifest.platform.shortName).toBe("SupraHub");
    expect(manifest.platform.description).toBe(
      "The platform — the boundary containing the fifteen capabilities below. It is not a sixteenth capability and not an executor.",
    );
    expect(manifest.pipeline).toEqual(["supratap", "suprabox", "suprasim", "supraud", "supracap", "supraexe"]);
    expect(manifest.pipelineNote).toBe(
      "SupraPre gates SupraExe · SupraSec guards the platform · SupraLin observes all · SupraFlo is the only executor",
    );
    // Footer is the CURRENT text — the proposed Supra wording is an
    // undecided owner decision and is never defaulted here.
    expect(manifest.emailFooter).toBe("OpenAIMP Agentic Trading Network • agent.openaimp.com");
    expect(manifest.socialHandles).toHaveLength(12);
    expect(manifest.socialHandles.map((handle) => handle.platform)).toEqual([
      "GitHub",
      "Discord",
      "X",
      "YouTube",
      "Telegram",
      "LinkedIn",
      "Reddit",
      "Bluesky",
      "Threads",
      "Instagram",
      "TikTok",
      "WhatsApp",
    ]);
    expect(manifest.logo).toBeNull();
    // SupraStack column header lives in the manifest: it is a brand
    // string, so the map component must not hardcode it (census below).
    expect(manifest.supraStackLabel).toBe("SupraStack");
  });

  it("pins the SupraStack mapping (proposed, hubs/README.md §§1–2) and the unmapped features", () => {
    const manifest = getBrandManifest();
    const byKey = new Map(manifest.capabilities.map((capability) => [capability.key, capability]));
    expect(byKey.get("supraflo")?.supraStack).toEqual({
      platform: "Technology platform",
      owner: "CTO",
      note: "Shared runtime — Generic workflow capability #3700; consumed by every platform",
    });
    expect(byKey.get("supratik")?.supraStack).toEqual({ platform: "Operations platform", owner: "COO" });
    expect(byKey.get("supratap")?.supraStack).toEqual({
      platform: "Data & knowledge platform",
      owner: "CDO",
    });
    expect(byKey.get("suprabox")?.supraStack).toEqual({
      platform: "Research platform",
      owner: "Chief Research Officer",
    });
    expect(byKey.get("suprasim")?.supraStack).toEqual({
      platform: "Research platform / Investment platform",
      owner: "Chief Research Officer / CIO",
    });
    expect(byKey.get("supraud")?.supraStack).toEqual({
      platform: "Risk platform",
      owner: "CRO / Chief Quality (independent evaluation)",
    });
    expect(byKey.get("suprasyn")?.supraStack).toEqual({
      platform: "AI, agent & improvement platform",
      owner: "CAIO",
    });
    expect(byKey.get("supraexe")?.supraStack).toEqual({
      platform: "Operations / trading platform",
      owner: "COO",
    });
    expect(byKey.get("supracap")?.supraStack).toEqual({
      platform: "Investment platform",
      owner: "CIO (CFO, Finance)",
    });
    expect(byKey.get("suprapre")?.supraStack).toEqual({ platform: "Risk platform", owner: "CRO" });
    expect(byKey.get("supralin")?.supraStack).toEqual({
      platform: "Data & knowledge platform",
      owner: "CDO (lineage) + CRO / audit",
    });
    expect(byKey.get("suprasec")?.supraStack).toEqual({
      platform: "Security & trust platform",
      owner: "CISO",
    });
    expect(byKey.get("supraexp")?.supraStack).toEqual({
      platform: "Experience platform",
      owner: "CPO",
    });
    // Unmapped features: 14 with no capability + Equity Hub partial (#7838: Equity Hub renamed).
    // SecurityHub is NOT listed — SupraSec claims it (see consistency
    // pin below), so the 15-item draft list loses exactly that one.
    expect(manifest.unmappedFeatures.map((feature) => feature.label)).toEqual([
      "Agents",
      "Assets Hub",
      "Billing",
      "Copilot Ideas",
      "Checkout",
      "Developer & MCP",
      "Email & Slack Agents",
      "Marketing Hub",
      "Payment Assurance",
      "Payments",
      "Platform Admin",
      "Product Hub",
      "Revenue Analytics",
      "Voice Trading Desk",
      "Equity Hub",
    ]);
    expect(manifest.unmappedFeatures.find((feature) => feature.label === "Equity Hub")).toEqual({
      label: "Equity Hub",
      tab: "stock-screener-v2",
      note: "Partial — only its Research view is mapped (SupraBox); Stock Screener, Patterns, Opportunity Hunt, Presets are not.",
    });
    // Consistency: fully-unmapped tabs are claimed by no capability
    // surface or route — the two lists partition the nav. A feature
    // WITH a note is partial by design: its tab IS claimed, and the
    // note says which views are not (Equity Hub: only Research mapped).
    const claimedTabs = new Set<string>();
    for (const capability of manifest.capabilities) {
      for (const surface of capability.surfaces) claimedTabs.add(surface.tab);
      if (capability.route) claimedTabs.add(capability.route.tab);
    }
    for (const feature of manifest.unmappedFeatures) {
      if (feature.note) {
        expect(claimedTabs.has(feature.tab), `${feature.label} is partial, its tab must be claimed`).toBe(true);
      } else {
        expect(claimedTabs.has(feature.tab), `${feature.label} (${feature.tab}) is claimed`).toBe(false);
      }
    }
  });

  it("pins the draft definitions and the map-only capabilities", () => {
    const manifest = getBrandManifest();
    const byKey = new Map(manifest.capabilities.map((capability) => [capability.key, capability]));
    expect(byKey.get("supraflo")?.description).toBe(
      "Workflow execution — the only executor in the platform.",
    );
    expect(byKey.get("supraflo")?.route).toEqual({ tab: "workflow-runs" });
    expect(byKey.get("suprabox")?.route).toEqual({ tab: "stock-screener-v2", view: "research" });
    expect(byKey.get("suprakno")?.surfaces).toEqual([
      { label: "Docs & Reports", tab: "docs" },
      { label: "Search", tab: "search" },
    ]);
    // SupraSec: Safety group, Partial, SecurityHub surface.
    expect(byKey.get("suprasec")?.description).toBe(
      "Security and trust — identity, access, membership, policy enforcement, and threat detection",
    );
    expect(byKey.get("suprasec")?.group).toBe("Safety");
    expect(byKey.get("suprasec")?.route).toEqual({ tab: "security-hub" });
    expect(byKey.get("suprasec")?.surfaces).toEqual([{ label: "SecurityHub", tab: "security-hub" }]);
    // SupraExp: Experience group, Partial, map-only by design (it renders
    // every capability's surfaces, so it has no single primary address).
    expect(byKey.get("supraexp")?.description).toBe(
      "The UX platform: the human-facing surface of SupraHub — GUI, Chat, Voice, Notifications — composed from one shell, one primitive set, one token system, under one control plane",
    );
    expect(byKey.get("supraexp")?.group).toBe("Experience");
    expect(byKey.get("supraexp")?.tagline).toBe(
      "The UX platform: the human-facing surface of SupraHub",
    );
    // Map-only by design: no user surface, no route.
    for (const key of ["supraque", "suprasyn", "supraexp"]) {
      expect(byKey.get(key)?.route).toBeNull();
      expect(byKey.get(key)?.surfaces).toEqual([]);
    }
  });
});

describe("BrandPort conformance (issue #6709)", () => {
  it("JsonBrandAdapter satisfies the port contract", () => {
    const port = new JsonBrandAdapter();
    expect(port.getBrand()).toBe(getBrandManifest());
    expect(port.getCapability("supraflo")?.displayName).toBe("SupraFlo");
    expect(port.getCapability("suprasyn")?.status).toBe("not-available");
    expect(port.getCapability("no-such-capability")).toBeUndefined();
    expect(port.getAllCapabilities().map((capability) => capability.key)).toEqual(CAPABILITY_KEYS);
    expect(getBrandPort()).toBeInstanceOf(JsonBrandAdapter);
  });

  it("validation rejects a bad manifest and keeps the live one", () => {
    expect(() => validateBrandManifest({ ...ORIGINAL_MANIFEST, version: 2 })).toThrow();
    const badStatus = JSON.parse(JSON.stringify(ORIGINAL_MANIFEST)) as BrandManifest;
    (badStatus.capabilities[0] as unknown as Record<string, unknown>).status = "live";
    expect(() => validateBrandManifest(badStatus)).toThrow();
    const duplicateKey = JSON.parse(JSON.stringify(ORIGINAL_MANIFEST)) as BrandManifest;
    duplicateKey.capabilities[1].key = duplicateKey.capabilities[0].key;
    expect(() => validateBrandManifest(duplicateKey)).toThrow();
    const badPipeline = JSON.parse(JSON.stringify(ORIGINAL_MANIFEST)) as BrandManifest;
    badPipeline.pipeline = ["supratap", "no-such-capability"];
    expect(() => validateBrandManifest(badPipeline)).toThrow();
    expect(() => setBrandManifest(badPipeline)).toThrow();
    expect(getBrandManifest().capabilities).toHaveLength(15);
    const badStack = JSON.parse(JSON.stringify(ORIGINAL_MANIFEST)) as BrandManifest;
    delete (badStack.capabilities[0] as unknown as Record<string, unknown>).supraStack;
    expect(() => validateBrandManifest(badStack)).toThrow();
    const badUnmapped = JSON.parse(JSON.stringify(ORIGINAL_MANIFEST)) as unknown as Record<
      string,
      unknown
    >;
    delete badUnmapped.unmappedFeatures;
    expect(() => validateBrandManifest(badUnmapped)).toThrow();
  });
});

describe("brand census (issue #6709)", () => {
  it("no brand literal in the map component or the port outside the manifest", () => {
    const stripComments = (source: string): string =>
      source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\s)\/\/.*$/gm, "$1");
    for (const file of ["src/client/CapabilityMapView.tsx", "src/config/brand.ts"]) {
      const source = stripComments(readFileSync(file, "utf8"));
      for (const literal of ["Supra", "NextGenTP", "OpenAIMP"]) {
        expect(source, `${file} must not hardcode ${literal}`).not.toContain(literal);
      }
    }
  });

  it("no NextGenTP literal in the brand seam, tokens, or landing (comments included)", () => {
    // The seam reads the manifest now; its header comment, the tokens.css
    // header comment, and the landing module must not carry the old name
    // even in prose — a comment cannot consume the seam and goes stale.
    for (const file of ["src/client/branding.ts", "src/client/tokens.css", "src/client/landing.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must not contain NextGenTP`).not.toContain("NextGenTP");
      expect(source, `${file} must not contain NEXTGEN TP`).not.toContain("NEXTGEN TP");
    }
  });

  it("SupraHub mark replaces the NextGenTP monogram on visible surfaces", () => {
    // Owner direction 2026-11-28: no NextGenTP wording, monogram, logo,
    // or anything visible. The header and the left nav render the SupraHub
    // "SH" mark (SupraMark) in the NavIcons pattern; the old NextGenLogo
    // definition and both render sites are gone. The landing page keeps
    // its generic hexagon icon — it never was a NextGen mark.
    for (const file of [
      "src/client/components/NavigationMenu.tsx",
      "src/client/components/LeftNavBar.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must not contain NextGenLogo`).not.toContain("NextGenLogo");
      expect(source, `${file} must not contain NextGenTP`).not.toContain("NextGenTP");
      expect(source, `${file} must render SupraMark`).toContain("SupraMark");
    }
    const navIcons = readFileSync("src/client/components/NavigationMenu.tsx", "utf8");
    expect(navIcons).toContain("SupraMark: () => (");
    // Same tile and green as the old mark: 28x28, --color-success strokes.
    expect(navIcons).toContain('width="28" height="28" viewBox="0 0 32 32"');
    expect(navIcons).toContain("var(--color-success)");
  });

  it("index.html title and description match the manifest", () => {
    const manifest = getBrandManifest();
    const html = readFileSync("index.html", "utf8");
    // index.html is static HTML, so the tagline's `&` is `&amp;` there.
    const escapedTagline = manifest.platform.tagline.replace(/&/g, "&amp;");
    expect(html).toContain(`<title>${manifest.platform.name} — ${escapedTagline}</title>`);
    expect(html).toContain(`content="${manifest.platform.name}: ${escapedTagline}.`);
  });

  it("referral social links come from the manifest, not hardcoded URLs", () => {
    // The manifest holds the 11 handle URLs; ReferralsTab must not carry
    // its own copies. The blurb naming the OpenAIMP community stays —
    // the handles point at OpenAIMP accounts (external identities).
    const manifest = getBrandManifest();
    const source = readFileSync("src/client/chat/tabs/ReferralsTab.tsx", "utf8");
    for (const handle of manifest.socialHandles) {
      expect(source, `ReferralsTab must not hardcode ${handle.url}`).not.toContain(handle.url);
    }
    expect(source).toContain("BRAND.name");
  });
});

describe("rename drill (issue #6709)", () => {
  it("different names in the manifest render on the map, no old names remain", async () => {
    const replacements: Array<[string, string]> = [
      ["SupraLab", "RenamedLab"],
      ["SupraHub", "RenamedHub"],
      ["SupraFlo", "RenamedFlo"],
      ["SupraTik", "RenamedTik"],
      ["SupraQue", "RenamedQue"],
      ["SupraTap", "RenamedTap"],
      ["SupraBox", "RenamedBox"],
      ["SupraSim", "RenamedSim"],
      ["SupraKno", "RenamedKno"],
      ["SupraAud", "RenamedAud"],
      ["SupraSyn", "RenamedSyn"],
      ["SupraExe", "RenamedExe"],
      ["SupraCap", "RenamedCap"],
      ["SupraPre", "RenamedPre"],
      ["SupraLin", "RenamedLin"],
      ["SupraSec", "RenamedSec"],
      ["SupraExp", "RenamedExp"],
    ];
    let serialized = JSON.stringify(ORIGINAL_MANIFEST);
    for (const [oldName, newName] of replacements) {
      serialized = serialized.split(oldName).join(newName);
    }
    setBrandManifest(JSON.parse(serialized) as BrandManifest);

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(<CapabilityMapView onNavigateTab={() => {}} />);
      });
      const text = container.textContent ?? "";
      for (const [, newName] of replacements) {
        expect(text).toContain(newName);
      }
      for (const [oldName] of replacements) {
        expect(text).not.toContain(oldName);
      }
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});

describe("capability map renders SupraStack + unmapped (issue #6709)", () => {
  it("shows the SupraStack column and the unmapped-features section", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(<CapabilityMapView onNavigateTab={() => {}} />);
      });
      const text = container.textContent ?? "";
      // SupraStack column: header from the manifest + platform/owner values.
      expect(text).toContain("SupraStack");
      expect(text).toContain("Technology platform");
      expect(text).toContain("Security & trust platform");
      expect(text).toContain("CISO");
      expect(text).toContain("Shared runtime — Generic workflow capability #3700");
      // 15 capabilities render, including the new one.
      expect(text).toContain("SupraExp");
      expect(text).toContain("SupraSec");
      expect(text).toContain("15 capabilities");
      // Unmapped section: features with no capability + Equity Hub partial.
      expect(text).toContain("Agents");
      expect(text).toContain("Voice Trading Desk");
      expect(text).toContain("Equity Hub");
      expect(text).toContain("Partial — only its Research view is mapped");
      // SecurityHub is claimed by SupraSec, so it appears exactly once
      // (as SupraSec's surface) and never in the unmapped list.
      expect(text.split("SecurityHub").length - 1).toBe(1);
      // Map-only capabilities are named as such.
      expect(text).toContain("SupraQue");
      expect(text).toContain("No direct user surface — map only");
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
