/**
 * Generated mirrored contract (#8621): cases generated from the
 * defineDoor validation matrix (#7800 import-cycle hardening) —
 * declaration validation is identical under every import order.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineDoor } from "../../../../src/supra/supravia/doors/defineDoor";

const base = {
  capability: "supradoc",
  slug: "doc",
  operation: "generate_report_asset",
  apiName: "generate_report_asset",
  mcpName: "generate_report_asset",
  method: "post",
  path: "/api/v2/supradoc/generate",
  description: "Generate a report asset",
  inputSchema: z.object({}),
  outputSchema: z.object({}),
  source: "supradoc/doors/schema.ts:SUPRADOC_OPERATIONS",
  scope: "write",
  auth: { scope: "mcp:write", mode: "session" },
  hitl: "none",
  execution: "sync",
  audit: { event: "supradoc.generate" },
  handler: async () => ({}),
} as never;

describe("defineDoor generated contract (#7800/#8621)", () => {
  it("accepts a conforming declaration", () => {
    expect(defineDoor(base)).toBeTruthy();
  });
  it.each([
    ["slug", "Bad Slug"],
    ["operation", "Bad-Operation"],
    ["hitl", "sometimes"],
    ["execution", "later"],
  ] as const)("rejects bad %s", (field, value) => {
    expect(() => defineDoor({ ...(base as object), [field]: value } as never)).toThrow();
  });
});
