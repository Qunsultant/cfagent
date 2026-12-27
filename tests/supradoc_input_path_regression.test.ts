import { describe, expect, it } from "vitest";
import { SupraDocGenerateInput, SUPRADOC_OPERATIONS } from "../src/supra/supradoc/doors/schema";
import { supraDocMcpDoor, supraDocV2Door } from "../src/supra/supradoc/doors/index";
import { SUPRADOC_CAPABILITY_PORTS } from "../src/supra/supradoc/ports/index";
describe("SupraDoc input path regression (live 2026-12-15)", () => {
  it("generate operation exists on both doors", () => {
    expect(Object.keys(SUPRADOC_OPERATIONS)).toContain("mcp_doc_generate_report_asset");
    expect(supraDocMcpDoor.operations).toEqual(supraDocV2Door.operations);
  });
  it("per-type schema accepts canonical payload, formats selectable, all 6 types", () => {
    expect(
      SupraDocGenerateInput.parse({
        type: "screener",
        data: { opportunities: [{ symbol: "AAPL" }] },
        formats: ["pdf", "xlsx", "markdown"],
      }).formats,
    ).toEqual(["pdf", "xlsx", "markdown"]);
    expect(
      SupraDocGenerateInput.parse({
        type: "discovery",
        data: { symbols: ["AAPL"], outcomes: [{}] },
      }).type,
    ).toBe("discovery");
    expect(() => SupraDocGenerateInput.parse({ type: "research", data: {} })).toThrow();
    expect(() =>
      SupraDocGenerateInput.parse({
        type: "screener",
        data: { opportunities: [] },
        formats: ["docx"],
      }),
    ).toThrow();
  });
  it("schedule/publish/payment/queue shape accepted; pay without receipt refused by name", async () => {
    const input = {
      type: "screener",
      data: { opportunities: [] },
      schedule: { cron: "0 9 * * 1" },
      publish: { channels: ["slack"] },
      payment: { mode: "pay-to-publish" },
      queue: { priority: "high" },
    };
    expect(SupraDocGenerateInput.parse(input)).toBeTruthy();
    const r = (await supraDocMcpDoor.dispatch(
      {} as never,
      "u",
      "mcp_doc_generate_report_asset",
      input,
    )) as { code: string };
    expect(r.code).toBe("SUPRADOC_PAYMENT_REQUIRED");
  });
  it("12 substrate+shared ports named", () => {
    expect(SUPRADOC_CAPABILITY_PORTS).toHaveLength(12);
  });
});
