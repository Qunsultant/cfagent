// @vitest-environment node
/**
 * #6983 Phase 5 — the UniversalEnvContext mode sections
 * (`src/config/universalModes.ts`).
 *
 * Pins the composer: every family's switches resolve from the env record
 * (no run level); blank levels resolve to the section default with source
 * "builtin" (registry families: the file default with source "file");
 * an invalid env value fails closed to the section builtin; scoped
 * carriers are honored; the OTEL master applies the OTEL_SDK_DISABLED
 * forcing. Handlers rebuild the run level with `levelsFromOutcome`
 * (pinned in tests/mode_switch_6983.test.ts), so the section answers
 * here are the answers handlers derive.
 */
import { describe, expect, it } from "vitest";
import {
  resolveUniversalModes,
  universalModesOf,
  type UniversalModes,
} from "../src/config/universalModes";

describe("resolveUniversalModes", () => {
  it("resolves env values per family", () => {
    const modes = resolveUniversalModes({
      PAYMENTS_CREATE_MODE: "mcp",
      CATEGORIES_MODE: "mcp",
      API_INGRESS_MODE: "unified",
      HTTP_DELIVERY_MODE: "queued",
      JOB_LIST_ENVELOPE: "nocount",
      ETRADE_SCAN_MODE: "listings",
      GOAL_COMPILE_MODE: "fresh",
      KNOWLEDGE_MODE: "platform",
      MEMORY_READ_MODE: "uncapped",
      MARKET_DATA_QUOTE_MODE: "mcp",
      ALPACA_ORDER_MODE: "market-data",
      NLQ_MODE: "mcp",
      PAYMENTS_FLOW_MODE: "immediate",
      PRIVACY_DSAR_MODE: "strict",
      QUOTE_EXPIRY_MODE: "continuity",
      AUDIT_WRITE_MODE: "strict",
      SCHEMA_MIGRATION_MODE: "managed",
      OTEL_ENABLED: "off",
    });
    expect(modes.agenticPayments.create).toEqual({
      mode: "mcp",
      invalid: false,
      raw: "mcp",
      source: "env",
    });
    expect(modes.adsRevenue.categories.mode).toBe("mcp");
    expect(modes.apiIngress.mode.mode).toBe("unified");
    expect(modes.asyncJob.httpDelivery.mode).toBe("queued");
    expect(modes.asyncJob.jobList.mode).toBe("nocount");
    expect(modes.etrade.scan.mode).toBe("listings");
    expect(modes.goalChain.compile.mode).toBe("fresh");
    expect(modes.knowledgeMemory.knowledge.mode).toBe("platform");
    expect(modes.knowledgeMemory.memoryRead.mode).toBe("uncapped");
    expect(modes.marketData.quote.mode).toBe("mcp");
    expect(modes.marketData.alpacaOrder.mode).toBe("market-data");
    expect(modes.nlq.mode.mode).toBe("mcp");
    expect(modes.paymentsFlow.flow.mode).toBe("immediate");
    expect(modes.privacy.dsar.mode).toBe("strict");
    expect(modes.quote.expiry.mode).toBe("continuity");
    expect(modes.restTwins.auditWrite.mode).toBe("strict");
    expect(modes.schemaMigration.mode.mode).toBe("managed");
    expect(modes.otel.master.enabled).toBe(false);
    expect(modes.otel.master.source).toBe("env");
  });

  it("blank levels resolve to the section default with source builtin", () => {
    const modes = resolveUniversalModes({});
    expect(modes.agenticPayments.create).toEqual({
      mode: "rest",
      invalid: false,
      raw: undefined,
      source: "builtin",
    });
    expect(modes.adsRevenue.referrals.mode).toBe("rest");
    expect(modes.apiIngress.mode.mode).toBe("legacy");
    expect(modes.asyncJob.httpDelivery.mode).toBe("sync");
    expect(modes.asyncJob.jobList.mode).toBe("count");
    expect(modes.etrade.scan.mode).toBe("screened");
    expect(modes.etrade.preview.mode).toBe("broker");
    expect(modes.etrade.quote.mode).toBe("rest");
    expect(modes.goalChain.compile.mode).toBe("auto");
    expect(modes.knowledgeMemory.knowledge.mode).toBe("search");
    expect(modes.knowledgeMemory.memoryRead.mode).toBe("capped");
    expect(modes.marketData.quote.mode).toBe("rest");
    expect(modes.marketData.alpacaOrder.mode).toBe("trading");
    expect(modes.nlq.mode.mode).toBe("rest");
    expect(modes.paymentsFlow.flow.mode).toBe("hitl");
    expect(modes.privacy.dsar.mode).toBe("standard");
    expect(modes.quote.expiry.mode).toBe("honour");
    expect(modes.restTwins.auditWrite.mode).toBe("legacy");
    expect(modes.schemaMigration.mode.mode).toBe("legacy");
  });

  it("registry families resolve the file default with source file", () => {
    const modes = resolveUniversalModes({});
    expect(modes.chatNlq.mode.mode).toBe("off");
    expect(modes.chatNlq.mode.invalid).toBe(false);
    expect(modes.chatNlq.mode.source).toBe("file");
    expect(modes.screener.ndGate.enabled).toBe(true);
    expect(modes.screener.ndGate.source).toBe("file");
  });

  it("an invalid env value fails closed to the section builtin", () => {
    const modes = resolveUniversalModes({
      PAYMENTS_CREATE_MODE: "bogus",
      NLQ_MODE: "bogus",
      QUOTE_EXPIRY_MODE: "bogus",
    });
    expect(modes.agenticPayments.create).toEqual({
      mode: "rest",
      invalid: true,
      raw: "bogus",
      source: "env",
    });
    expect(modes.nlq.mode.mode).toBe("rest");
    expect(modes.nlq.mode.invalid).toBe(true);
    expect(modes.quote.expiry.mode).toBe("honour");
    expect(modes.quote.expiry.invalid).toBe(true);
  });

  it("honors scoped carriers", () => {
    const modes = resolveUniversalModes(
      {},
      {
        agenticPayments: { session: { create: "mcp" } },
        nlq: { user: "mcp" },
        quote: { session: "continuity" },
      },
    );
    expect(modes.agenticPayments.create.mode).toBe("mcp");
    expect(modes.agenticPayments.create.source).toBe("session");
    expect(modes.nlq.mode.mode).toBe("mcp");
    expect(modes.nlq.mode.source).toBe("user");
    expect(modes.quote.expiry.mode).toBe("continuity");
    expect(modes.quote.expiry.source).toBe("session");
  });

  it("OTEL: file defaults apply when env is blank; SDK_DISABLED forces the master off", () => {
    const modes = resolveUniversalModes({});
    // The bundled config/otel.json enables the master and the j1j7
    // domain, disables the rest; all three exporters are otlp.
    expect(modes.otel.master.enabled).toBe(true);
    expect(modes.otel.master.source).toBe("file");
    expect(modes.otel.exporters.logs.exporter).toBe("otlp");
    expect(modes.otel.exporters.metrics.exporter).toBe("otlp");
    expect(modes.otel.exporters.traces.exporter).toBe("otlp");
    expect(modes.otel.domains["j1j7"].enabled.enabled).toBe(true);
    const forced = resolveUniversalModes({ OTEL_SDK_DISABLED: "1" });
    expect(forced.otel.master.enabled).toBe(false);
    expect(forced.otel.master.source).toBe("file");
  });

  it("OTEL: env values win over file values per domain", () => {
    const modes = resolveUniversalModes({
      OTEL_DOMAIN_J1J7_LEVEL: "DEBUG",
      OTEL_DOMAIN_J1J7_SAMPLING: "0.5",
    });
    expect(modes.otel.domains["j1j7"].level.level).toBe("DEBUG");
    expect(modes.otel.domains["j1j7"].level.source).toBe("env");
    expect(modes.otel.domains["j1j7"].sampling.ratio).toBe(0.5);
  });
});

describe("universalModesOf", () => {
  it("returns the composed sections when present", () => {
    const composed = resolveUniversalModes({ NLQ_MODE: "mcp" });
    const universal = { modes: composed } as unknown as Parameters<
      typeof universalModesOf
    >[0];
    expect(universalModesOf(universal, {})).toBe(composed);
  });

  it("resolves env-only when the context carries no modes", () => {
    const universal = {} as unknown as Parameters<typeof universalModesOf>[0];
    const modes: UniversalModes = universalModesOf(universal, { NLQ_MODE: "mcp" });
    expect(modes.nlq.mode.mode).toBe("mcp");
  });
});
