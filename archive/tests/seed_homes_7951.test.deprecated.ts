// superseded-by: docs/supra/suprareg.md (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7951 — capability seed homes census (remaining 27 of 34).
 * Registered where real seed/reference/job-definition data
 * exists (10); documented no-data where the capability is a
 * skeleton (identity/ports/gateway only), a code contract
 * (schemas/dispatch/envelope), or owns no seed/reference list
 * (17). No empty fake sets: every registered area count > 0,
 * derived from the one definition, handler count-verifies.
 *
 * No-data census (2026-12-18, code-read):
 * - Skeleton identity-only, no code moved yet: supraaud,
 *   suprabox, supracap, supraexe, supraivv, suprapre, suprarev,
 *   suprarsi, suprasim, suprasyn, supraway.
 * - Code contracts, no seed/reference data set: supralin
 *   (reconcile schemas/operations), supraque (retry envelope +
 *   queue names), suprarec (run-ledger contract), suprasrv
 *   (serve stages), supravia (dispatch handler registry —
 *   code, capability routes are SupraReg bindings),
 *   suprawho (execution-context carrier; identity registration
 *   is SupraReg spine, explicitly not SupraWho).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { SEED_INDEX } from "../src/supra/suprareg/seeding/seedIndex.generated";
import { orderSeedSets } from "../src/supra/suprareg/seeding/seedIndex";
import { CAPABILITY_SEED_HANDLERS } from "../src/supra/suprareg/seeding/seedHandlers";

const REGISTERED_7951 = [
  "supradoc", "supraexp", "suprakno", "supramkt", "suprapay",
  "suprasec", "suprasoc", "suprasku", "suprasub", "supratik",
];
const NO_DATA = [
  "supraaud", "suprabox", "supracap", "supraexe", "supraivv",
  "supralin", "suprapre", "supraque", "suprarec", "suprarev",
  "suprarsi", "suprasim", "suprasrv", "suprasyn", "supravia",
  "supraway", "suprawho",
];

describe("#7951 seed homes: 17 of 34 registered, 17 no-data", () => {
  it("census partitions all 34 capabilities exactly", () => {
    const caps = readdirSync("src/supra", { withFileTypes: true })
      .filter((d) => d.isDirectory()).map((d) => d.name).sort();
    expect(caps).toHaveLength(34);
    const registered = SEED_INDEX.map((e) => e.owner).sort();
    expect(registered).toHaveLength(17);
    expect([...registered, ...NO_DATA].sort()).toEqual(caps);
    for (const cap of REGISTERED_7951) {
      expect(registered, cap).toContain(cap);
      expect(existsSync(`src/supra/${cap}/seeds/index.ts`), cap).toBe(true);
    }
    for (const cap of NO_DATA) {
      expect(existsSync(`src/supra/${cap}/seeds/index.ts`), cap).toBe(false);
    }
  });

  it("index orders dependencies-first, suprareg first", () => {
    const ordered = orderSeedSets(SEED_INDEX);
    expect(ordered[0].id).toBe("suprareg-seeds");
    expect(ordered).toHaveLength(17);
  });

  it("every #7951 set has a provisioning handler that count-verifies >0", async () => {
    for (const cap of REGISTERED_7951) {
      const handler = CAPABILITY_SEED_HANDLERS[`${cap}-seeds`];
      expect(handler, cap).toBeTypeOf("function");
      const areas = await handler();
      expect(areas.length, cap).toBeGreaterThan(0);
      for (const area of areas) {
        expect(area.expected, `${cap}/${area.name}`).toBeGreaterThan(0);
        expect(area.after).toBe(area.expected);
      }
    }
    expect(Object.keys(CAPABILITY_SEED_HANDLERS).sort()).toEqual(
      REGISTERED_7951.map((c) => `${c}-seeds`).sort(),
    );
  });

  it("known counts: tik 7+7, sku 5, soc 1+4, pay 7, mkt 5+4+2, kno 4, doc 6+7+2, exp 47 routes, sec roles 7", async () => {
    const counts = async (cap: string) =>
      (await CAPABILITY_SEED_HANDLERS[`${cap}-seeds`]()).map((a) => a.expected);
    expect(await counts("supratik")).toEqual([7, 7]);
    expect(await counts("suprasku")).toEqual([5]);
    expect(await counts("suprasoc")).toEqual([1, 4]);
    expect(await counts("suprapay")).toEqual([7]);
    expect(await counts("supramkt")).toEqual([5, 4, 2]);
    expect(await counts("suprakno")).toEqual([4]);
    expect(await counts("supradoc")).toEqual([6, 7, 2]);
    expect((await counts("supraexp"))[0]).toBe(47);
    const sec = await CAPABILITY_SEED_HANDLERS["suprasec-seeds"]();
    expect(sec.find((a) => a.name === "roles")?.expected).toBe(7);
    expect(sec.find((a) => a.name === "permissions")?.expected).toBeGreaterThan(0);
    const sub = await CAPABILITY_SEED_HANDLERS["suprasub-seeds"]();
    expect(sub.filter((a) => ["freeRunAllowances", "approvedFreeQuotas", "approvedFreeQuotaSettings"].includes(a.name))
      .map((a) => a.expected)).toEqual([4, 4, 1]);
  });
});
