// @deprecated superseded-by: tests/supra/suprares/component/screener-yahoo-modes.generated.contract.small.i2.test.ts
// Archived losslessly (issue #9162); preserved contents below, do not run or extend.
// | // @deprecated superseded-by: tests/supra/suprares/component/screener-generation.generated.contract.small.i2.test.ts
// | /**
// |  * Deprecated (issue #9162, Policy Gate check (r) manual-test
// |  * retirement on generated equivalence; assertions and titles
// |  * ported verbatim to the successor). Archived losslessly,
// |  * path-mirrored; do not run or extend.
// |  */
// | /**
// |  * #7838 follow-on (owner 2026-12-18): Yahoo is a selectable provider
// |  * OPTION with two modes — (1) broker+Yahoo, (2) Yahoo only.
// |  * Yahoo-only makes zero broker calls: no broker claim is required or
// |  * validated and brokerInvolved=false rides the run provenance.
// |  */
// | import { describe, it, expect } from "vitest";
// | import { readFileSync } from "node:fs";
// | import { resolveManualScreenProviders } from "../src/services/tenantProviders";
// | import { StockScreenRequestSchema } from "../src/supra/suprares/doors/screenerSchemas";
// | 
// | describe("screener Yahoo modes (#7838)", () => {
// |   it("yahoo-only: provider yahoo, no broker involved, tenant alpaca default overridden", async () => {
// |     const r = await resolveManualScreenProviders({}, { providerId: "yahoo", dataMode: "yahoo-only" });
// |     expect(r.ok).toBe(true);
// |     if (!r.ok) return;
// |     expect(r.provider).toBe("yahoo");
// |     expect(r.dataMode).toBe("yahoo-only");
// |     expect(r.brokerInvolved).toBe(false);
// |   });
// | 
// |   it("yahoo-only ignores a stale broker claim — zero broker involvement", async () => {
// |     const r = await resolveManualScreenProviders({}, { dataMode: "yahoo-only", brokerId: "etrade" });
// |     expect(r.ok).toBe(true);
// |     if (!r.ok) return;
// |     expect(r.provider).toBe("yahoo");
// |     expect(r.brokerInvolved).toBe(false);
// |   });
// | 
// |   it("broker+yahoo: provider yahoo with broker execution context retained", async () => {
// |     const r = await resolveManualScreenProviders({}, { providerId: "yahoo", dataMode: "broker-yahoo", brokerId: "alpaca" });
// |     expect(r.ok).toBe(true);
// |     if (!r.ok) return;
// |     expect(r.provider).toBe("yahoo");
// |     expect(r.dataMode).toBe("broker-yahoo");
// |     expect(r.brokerInvolved).toBe(true);
// |     expect(r.providers.brokerId).toBe("alpaca");
// |   });
// | 
// |   it("explicit provider option overrides tenant default; absent claim keeps tenant provider", async () => {
// |     const yahoo = await resolveManualScreenProviders({}, { providerId: "yahoo" });
// |     expect(yahoo.ok && yahoo.provider).toBe("yahoo");
// |     const absent = await resolveManualScreenProviders({}, {});
// |     expect(absent.ok && absent.provider).toBe("alpaca");
// |   });
// | 
// |   it("unknown provider option refuses by name, never substitutes", async () => {
// |     const r = await resolveManualScreenProviders({}, { providerId: "bogus" });
// |     expect(r.ok).toBe(false);
// |     if (r.ok) return;
// |     expect(r.response.status).toBe(409);
// |   });
// | 
// |   it("schema expresses both modes; UI offers both and omits brokerId in yahoo-only", () => {
// |     expect(StockScreenRequestSchema.parse({ dataMode: "yahoo-only" }).dataMode).toBe("yahoo-only");
// |     expect(StockScreenRequestSchema.parse({ dataMode: "broker-yahoo" }).dataMode).toBe("broker-yahoo");
// |     const ui = readFileSync("src/client/EquityHub.tsx", "utf8");
// |     // #8016: mode labels are defined once in the SupraReg catalogue;
// |     // the UI derives its options from SCREENER_DATA_MODES.
// |     expect(ui).toContain("SCREENER_DATA_MODES");
// |     expect(ui).toContain("yahoo-only");
// |     const modes = readFileSync("src/supra/suprareg/catalogue/modes.ts", "utf8");
// |     expect(modes).toContain("Broker + Yahoo");
// |     expect(modes).toContain("Yahoo only");
// |   });
// | });
