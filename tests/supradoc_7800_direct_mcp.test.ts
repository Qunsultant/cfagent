import { describe, expect, it } from "vitest";
import { isSynchronousMcpTool } from "../src/supra/supraflo/core/asyncJobModes";
import { supraDocMcpTools } from "../src/supra/supradoc/doors/mcpTools";
import { wireSupraDocCapabilities } from "../src/supra/supradoc/doors/capabilities";
import { selectModelConfig } from "../src/agents/model";
describe("#7800 direct MCP, wiring, model port", () => {
  it("SupraDoc tools synchronous direct, no SupraFlo queue", () => {
    for (const n of [
      "mcp_doc_generate_report_asset",
      "mcp_doc_list_report_assets",
      "mcp_doc_get_report_asset",
    ])
      expect(isSynchronousMcpTool(n)).toBe(true);
    expect(supraDocMcpTools.map((t) => t.name)).toEqual([
      "mcp_doc_list_report_assets",
      "mcp_doc_get_report_asset",
      "mcp_doc_generate_report_asset",
    ]);
  });
  it("capability wiring invokes substrate/shared, coded refusal not-landed", () => {
    const w = wireSupraDocCapabilities("alice", { type: "screener", formats: ["pdf"] }) as {
      invoked: string[];
    };
    expect(w.invoked).toEqual(
      expect.arrayContaining([
        "SupraWho",
        "SupraSec",
        "SupraVia",
        "SupraReg",
        "SupraSet",
        "SupraRec",
        "SupraSrv",
      ]),
    );
    expect(w.invoked).not.toContain("SupraFlo");
    expect(
      (wireSupraDocCapabilities("alice", { schedule: { cron: "0 9 * * 1" } }) as { code: string })
        .code,
    ).toBe("SUPRADOC_SCHEDULE_NOT_LANDED");
    expect(
      (wireSupraDocCapabilities("alice", { publish: { channels: ["slack"] } }) as { code: string })
        .code,
    ).toBe("SUPRADOC_PUBLISH_NOT_LANDED");
    expect((wireSupraDocCapabilities("alice", { queue: {} }) as { code: string }).code).toBe(
      "SUPRADOC_QUEUE_NOT_LANDED",
    );
  });
  it("model port configurable: openai-compatible adapter selected by config, not hard-route", () => {
    const c = selectModelConfig({
      MODEL_PROVIDER: "openai-compatible",
      MODEL_BASE_URL: "http://ollama:11434/v1",
      AI_MODEL: "qwen2.5:7b",
    } as never);
    expect(c.provider).toBe("openai-compatible");
    expect(c.modelId).toBe("qwen2.5:7b");
  });
});
