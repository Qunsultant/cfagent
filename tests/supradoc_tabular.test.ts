import { describe, expect, it } from "vitest";
import * as XLSX from "@e965/xlsx";
import {
  renderTabularCsv,
  renderTabularXlsx,
  sanitizeCsvCell,
  TABULAR_CSV_CONTENT_TYPE,
  TABULAR_XLSX_CONTENT_TYPE,
  type TabularTable,
} from "../src/supra/supradoc/core/tabular";

// SupraDoc tabular renderer (#7152): the ONE tabular renderer —
// csv-stringify/sync + OWASP formula-injection sanitization +
// @e965/xlsx. It replaces the hand-rolled generateTabular
// (src/services/shardExecutors.ts, private); the consolidation
// slice rewires that function's call sites to this renderer.

describe("sanitizeCsvCell (OWASP formula injection)", () => {
  it.each([
    ["=2+5+cmd|' /C calc", "'=2+5+cmd|' /C calc"],
    ["+2+5", "'+2+5"],
    ["-2+3", "'-2+3"],
    ["@SUM(1+1)", "'@SUM(1+1)"],
    ["|calc", "'|calc"],
    ["%cmd", "'%cmd"],
    ["\t=cmd", "'\t=cmd"],
    ["\r=cmd", "'\r=cmd"],
    [" =cmd", "' =cmd"],
    ["  +cmd", "'  +cmd"],
  ])("escapes a leading formula character in %s", (input, expected) => {
    expect(sanitizeCsvCell(input)).toBe(expected);
  });

  it.each([["hello"], ["AAPL"], ["5"], [""], ["x=2"], ["price (up)"]])(
    "leaves an innocuous cell unchanged: %s",
    (input) => {
      expect(sanitizeCsvCell(input)).toBe(input);
    },
  );

  it("does not touch genuine numbers or booleans", () => {
    expect(sanitizeCsvCell(-5)).toBe("-5");
    expect(sanitizeCsvCell(0)).toBe("0");
    expect(sanitizeCsvCell(true)).toBe("true");
  });

  it("renders null/undefined as empty", () => {
    expect(sanitizeCsvCell(null)).toBe("");
    expect(sanitizeCsvCell(undefined)).toBe("");
  });
});

describe("renderTabularCsv", () => {
  const table: TabularTable = {
    headers: ["symbol", "price", "note"],
    rows: [
      ["AAPL", 110, "hello"],
      ["MSFT", 210, "=2+5"],
      ["NVDA", 300, "a,b"],
    ],
  };

  it("renders headers + rows with LF endings and csv-stringify quoting", () => {
    expect(renderTabularCsv(table)).toBe(
      "symbol,price,note\nAAPL,110,hello\nMSFT,210,'=2+5\nNVDA,300,\"a,b\"\n",
    );
  });

  it("sanitizes every string cell, including headers", () => {
    const csv = renderTabularCsv({
      headers: ["=formula", "ok"],
      rows: [["@x", "+y"]],
    });
    expect(csv).toBe("'=formula,ok\n'@x,'+y\n");
  });

  it("keeps a negative number numeric (no formula escape)", () => {
    expect(
      renderTabularCsv({ headers: ["delta"], rows: [[-5], [3.14], [null]] }),
    ).toBe("delta\n-5\n3.14\n\n");
  });

  it("renders headers only for zero rows", () => {
    expect(renderTabularCsv({ headers: ["a", "b"], rows: [] })).toBe("a,b\n");
  });

  it("is deterministic: identical input renders identical text", () => {
    expect(renderTabularCsv(table)).toBe(renderTabularCsv(table));
  });

  it("declares the text/csv content type", () => {
    expect(TABULAR_CSV_CONTENT_TYPE).toBe("text/csv");
  });
});

describe("renderTabularXlsx", () => {
  const table: TabularTable = {
    headers: ["symbol", "price"],
    rows: [
      ["AAPL", 110],
      ["MSFT", 210],
    ],
    sheetName: "Hits",
  };

  it("round-trips headers + rows through @e965/xlsx", () => {
    const bytes = renderTabularXlsx(table);
    expect(bytes).toBeInstanceOf(Uint8Array);
    const wb = XLSX.read(bytes, { type: "array" });
    expect(wb.SheetNames).toEqual(["Hits"]);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets["Hits"], {
      header: 1,
    }) as unknown[][];
    expect(rows).toEqual([
      ["symbol", "price"],
      ["AAPL", 110],
      ["MSFT", 210],
    ]);
  });

  it("defaults the sheet name to Report", () => {
    const wb = XLSX.read(
      renderTabularXlsx({ headers: ["a"], rows: [["b"]] }),
      { type: "array" },
    );
    expect(wb.SheetNames).toEqual(["Report"]);
  });

  it("is deterministic: identical input renders identical bytes", () => {
    const a = renderTabularXlsx(table);
    const b = renderTabularXlsx(table);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("declares the xlsx content type", () => {
    expect(TABULAR_XLSX_CONTENT_TYPE).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });
});
