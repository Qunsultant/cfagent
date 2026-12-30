import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as path from "node:path";

const read = (relativePath: string) =>
  readFileSync(path.resolve(__dirname, "..", relativePath), "utf8");

// docs/supra/suprahub.md is the platform definition (issue #7107, PR #7108).
// This test pins the document's own internal consistency: it parses the
// doc's tables and checks them against each other, so a drift in any one
// table fails the pin. It asserts nothing about src/supra/ or
// src/platforms/ — those directories do not exist yet (user sequencing
// ruling 2026-12-02: no directory change now; hub-by-hub later), and the
// code-structure pins are slice 2, gated on the migration sequencing
// decision (suprahub.md Open question 2).
const suprahub = read("docs/supra/suprahub.md");

const HUBS = [
  "OrgHub",
  "BizHub",
  "ExpHub",
  "OpsHub",
  "TekHub",
  "WisHub",
  "RSIHub",
  "FinHub",
  "GRCHub",
  "InvHub",
  "SecHub",
] as const;

const SUBSTRATE_STEWARDS: Record<string, string> = {
  SupraSec: "SecHub",
  SupraReg: "TekHub",
  SupraSet: "TekHub",
  SupraRec: "WisHub",
  SupraWho: "SecHub", // #7682 owner-ratified CISO/SecHub 2026-12-15,
};

// SupraWay is the pattern catalogue, not an ownable capability — never
// counted as one.
const isCapability = (token: string) =>
  /^Supra([A-Z][a-z]+|RSI|IVV)$/.test(token) && token !== "SupraWay";

function section(doc: string, startMarker: string, endMarker: string): string {
  const start = doc.indexOf(startMarker);
  expect(start, `missing section marker: ${startMarker}`).toBeGreaterThan(-1);
  const end = doc.indexOf(endMarker, start + startMarker.length);
  expect(end, `missing section marker: ${endMarker}`).toBeGreaterThan(-1);
  return doc.slice(start, end);
}

function tableRows(sectionText: string): string[][] {
  return sectionText
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .map((cell) => cell.trim())
        .filter((cell) => cell.length > 0),
    )
    .filter(
      (cells) =>
        cells.length > 0 &&
        !cells.every((cell) => /^:?-+:?$/.test(cell)) && // separator row
        cells[0] !== "Capability" &&
        cells[0] !== "Hub" &&
        cells[0] !== "Requirement" &&
        cells[0] !== "SupraWay" &&
        cells[0] !== "9126 characteristic",
    );
}

function firstHubToken(cell: string): string | null {
  const match = cell.match(
    /(OrgHub|BizHub|ExpHub|OpsHub|TekHub|WisHub|RSIHub|FinHub|GRCHub|InvHub|SecHub)/,
  );
  return match ? match[1] : null;
}

// §1 ownership table: Hub | Owner executive | Domain | Owns (capabilities) | Absorbed functions.
function parseOwnershipTable(): Map<string, string[]> {
  const text = section(suprahub, "## 1. Ownership", "## 2. Common capabilities");
  const owners = new Map<string, string[]>();
  for (const cells of tableRows(text)) {
    const hub = cells[0].replace(/^\[([^\]]+)\]\([^)]*\)$/, "$1");
    const ownsCell = cells[3];
    expect(HUBS, `unknown hub in §1: ${hub}`).toContain(hub);
    const owned = (ownsCell.match(/Supra(?:[A-Z][a-z]+|RSI|IVV)/g) ?? []).filter(isCapability);
    owners.set(hub, owned);
  }
  expect(owners.size).toBe(HUBS.length);
  return owners;
}

// §3B reverse index: Capability | Layer | Owning hub | Consuming hubs | Role.
function parseReverseIndex(): Map<string, string> {
  const text = section(suprahub, "### 3B.", "```mermaid");
  const owners = new Map<string, string>();
  for (const cells of tableRows(text)) {
    const capability = cells[0];
    const owner = cells[2];
    expect(isCapability(capability)).toBe(true);
    expect(HUBS, `unknown hub in §3B: ${owner}`).toContain(owner);
    owners.set(capability, owner);
  }
  return owners;
}

// §2 substrate table: Capability | Stated role | Steward hub.
function parseSubstrateTable(): Map<string, string> {
  const text = section(suprahub, "## 2. Common capabilities", "### 2.1");
  const stewards = new Map<string, string>();
  for (const cells of tableRows(text)) {
    const capability = cells[0];
    expect(isCapability(capability)).toBe(true);
    const steward = firstHubToken(cells[2]);
    expect(steward, `no steward hub in §2 row for ${capability}`).not.toBeNull();
    stewards.set(capability, steward as string);
  }
  return stewards;
}

describe("suprahub.md internal consistency (#7111)", () => {
  it("§1 assigns every counted ownable capability exactly once; OrgHub owns none of the counted set", () => {
    const owners = parseOwnershipTable();
    const all = [...owners.values()].flat();
    // Count derived from the count home (suprahub.md stated total), never a
    // literal: generated-census debt retires when the capability
    // definition/catalogue generates this count (SupraReg generation).
    const stated = suprahub.match(/Ownable capability count: (\d+)\./);
    expect(stated, "missing count-home total").not.toBeNull();
    const expected = Number(stated?.[1]);
    expect(all).toHaveLength(expected);
    expect(new Set(all).size).toBe(expected);
    expect(owners.get("OrgHub")).toHaveLength(0);
    expect(suprahub).toContain(`All ${expected} ownable capabilities are assigned`);
    // SupraRef is a draft not yet landed (OrgHub/CEO, WisHub/CDO inputs):
    // named in the mapping, excluded from the counted set until it lands.
    expect(suprahub).toContain("SupraRef");
    expect(all).not.toContain("SupraRef");
  });

  it("§3B reverse index agrees with §1 on every owner and on the per-hub counts", () => {
    const owners = parseOwnershipTable();
    const reverse = parseReverseIndex();
    expect(reverse.size).toBe([...owners.values()].flat().length);
    expect([...reverse.keys()].sort()).toEqual([...owners.values()].flat().sort());
    for (const [capability, owner] of reverse) {
      const sectionOwners = [...owners.entries()]
        .filter(([, owned]) => owned.includes(capability))
        .map(([hub]) => hub);
      expect(sectionOwners).toEqual([owner]);
    }
    // The "Ownership count" line states the per-hub counts; they must match
    // the counts computed from the §1 table.
    const countLine = suprahub.match(
      /Ownership count: (\d+) of \1 assigned; 0 open\. Per hub: ([^\n]+)/,
    );
    expect(countLine, "missing §3B ownership-count line").not.toBeNull();
    for (const hub of HUBS) {
      const stated = countLine?.[2].match(new RegExp(`${hub} (\\d+)`));
      expect(stated, `no stated count for ${hub}`).not.toBeNull();
      expect(Number(stated?.[1])).toBe(owners.get(hub)?.length ?? -1);
    }
  });

  it("§2 substrate stewards are the owning hubs", () => {
    const owners = parseOwnershipTable();
    const stewards = parseSubstrateTable();
    expect([...stewards.keys()].sort()).toEqual(Object.keys(SUBSTRATE_STEWARDS).sort());
    for (const [capability, steward] of stewards) {
      expect(steward).toBe(SUBSTRATE_STEWARDS[capability]);
      const sectionOwners = [...owners.entries()]
        .filter(([, owned]) => owned.includes(capability))
        .map(([hub]) => hub);
      expect(sectionOwners).toEqual([steward]);
    }
  });

  it("§10 defines REQ-1..13 and §11 defines SW-1..60, each mapped both ways", () => {
    const reqHeadings = [...suprahub.matchAll(/^### REQ-(\d+) —/gm)].map((m) => Number(m[1]));
    expect(reqHeadings.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const swHeadings = [...suprahub.matchAll(/^#{3,4} SW-(\d+) —/gm)].map((m) => Number(m[1]));
    expect(swHeadings.sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
      27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49,
      50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60,
    ]);

    const mapping = section(suprahub, "### Mapping: requirement ↔ SupraWay", "## 12.");
    const rows = tableRows(mapping);
    const reqToSw = new Map<number, number[]>();
    const swToReq = new Map<number, number[]>();
    for (const cells of rows) {
      if (/^REQ-\d+$/.test(cells[0])) {
        const req = Number(cells[0].slice(4));
        const sws = [...cells[1].matchAll(/SW-(\d+)/g)].map((m) => Number(m[1]));
        expect(sws.length, `REQ-${req} maps to no SupraWay`).toBeGreaterThan(0);
        reqToSw.set(req, sws);
      } else if (/^SW-\d+/.test(cells[0])) {
        const sw = Number(cells[0].match(/SW-(\d+)/)?.[1]);
        const reqs = [...cells[1].matchAll(/REQ-(\d+)/g)].map((m) => Number(m[1]));
        expect(reqs.length, `SW-${sw} maps to no requirement`).toBeGreaterThan(0);
        swToReq.set(sw, reqs);
      }
    }
    expect([...reqToSw.keys()].sort((a, b) => a - b)).toEqual(reqHeadings);
    expect([...swToReq.keys()].sort((a, b) => a - b)).toEqual(swHeadings);
    // The two directions are inverses of each other.
    for (const [req, sws] of reqToSw) {
      for (const sw of sws) {
        expect(swToReq.get(sw)).toContain(req);
      }
    }
    for (const [sw, reqs] of swToReq) {
      for (const req of reqs) {
        expect(reqToSw.get(req)).toContain(sw);
      }
    }
  });

  it("§15.4.1 covers all 6 characteristics and 27 sub-characteristics with the stated counts", () => {
    const text = section(suprahub, "#### 15.4.1", "#### 15.4.2");
    const rows = tableRows(text);
    const characteristics = new Set<string>();
    let subRows = 0;
    const statusCounts: Record<string, number> = { Map: 0, Partial: 0, Gap: 0 };
    for (const cells of rows) {
      const characteristic = cells[0];
      const sub = cells[1];
      const status = cells[3];
      characteristics.add(characteristic);
      if (sub === "— (characteristic)") {
        continue;
      }
      subRows += 1;
      expect(status, `unexpected status for ${characteristic}/${sub}: ${status}`).toBeOneOf([
        "Map",
        "Partial",
        "Gap",
      ]);
      statusCounts[status] += 1;
    }
    expect([...characteristics].sort()).toEqual([
      "Efficiency",
      "Functionality",
      "Maintainability",
      "Portability",
      "Reliability",
      "Usability",
    ]);
    expect(subRows).toBe(27);
    // The coverage line states the counts; the table must agree with it.
    const coverage = suprahub.match(
      /Of the 27 sub-characteristics: \*\*(\d+) map, (\d+) are partial, (\d+) are gaps\*\*/,
    );
    expect(coverage, "missing §15.4.1 coverage line").not.toBeNull();
    expect(statusCounts.Map).toBe(Number(coverage?.[1]));
    expect(statusCounts.Partial).toBe(Number(coverage?.[2]));
    expect(statusCounts.Gap).toBe(Number(coverage?.[3]));
    expect([statusCounts.Map, statusCounts.Partial, statusCounts.Gap]).toEqual([15, 10, 2]);
  });
});
