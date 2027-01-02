// @vitest-environment node
/**
 * Issue #6762 — canonical run-record stamping: every run-detail
 * field filled from resolved dispatch values, never unknown for
 * lack of stamping.
 *
 * Pins:
 *  - 6762-P01 stampCanonicalRunRecord stamps input{},
 *    defaultsApplied[], provenance{}, lineage{} plus inputHash
 *    (canonicalJson+sha256Hex) and engineVersion; request fields
 *    the run does not carry stamp explicit not-applicable values,
 *    never omitted.
 *  - 6762-P02 a stamped stock body renders through buildRunDetail
 *    with no unknown request fields and no lineage gaps.
 *  - 6762-P03 bindJobDefinitionParams returns defaultsApplied for
 *    every parameter a default supplied; the run-input carrier
 *    surfaces it on the ephemeral definition.
 *  - 6762-P04 feed lineage (connector/connectorVersion/
 *    snapshotId/freshness) threads feed output -> collation
 *    linkage -> ShardOutcome.
 *  - 6762-P05 finalize builds the resolved run context once from
 *    the command + collation and carries it on
 *    ParentScreenReportInput.
 *  - 6762-P06 projection read paths: feed.chainFreshness,
 *    inputArtifactId/inputRunId/inputAsOf, provenance.brokerId
 *    fallback, symbol singular fallback.
 */
import { describe, expect, it } from "vitest";
import { resolveJobDefinitionSpec } from "../src/supra/supraflo/seeds/jobDefinitionSpecs";
import { canonicalJson, sha256Hex } from "../src/data/providerCapturePorts";
import { bindJobDefinitionParams } from "../src/supra/supraflo/core/jobDefinitionParamBinders";
import { buildRunDetail } from "../src/services/runDetails";
import { buildFeedRunInputDefinition } from "../src/services/runInputCarrier";
import {
  NOT_APPLICABLE,
  stampCanonicalRunRecord,
  type ResolvedRunContext,
} from "../src/services/scheduledReports";
import {
  finalizeScreenerCollation,
  linkageFromStageOutputs,
  shardOutcomeFromStageOutputs,
} from "../src/supra/supraflo/workflows/screenerCollation";
import type {
  ParentScreenReportInput,
  WorkflowJobCommand,
} from "../src/supra/supraflo/ports/workflowPorts";

const STOCK_CONTEXT: ResolvedRunContext = {
  input: {
    symbols: ["AAPL", "MSFT"],
    universe: "NASDAQ100",
    sector: "Technology",
  },
  defaultsApplied: [{ field: "deliver", value: false }],
  provenance: {
    executionMode: "sharded",
    syncAsync: "async",
    interface: "workflow",
    parallelism: "sharded",
    submittedVia: "scheduled-tasks",
    deliveredVia: "slack",
    scheduleId: "sched-1",
    jobType: "screener",
    brokerId: "alpaca",
    tradingMode: "paper",
    accountType: "brokerage",
    accountId: "acct-1",
    bindingScope: "tenant",
    bindingSource: "schedule",
    workflowId: "wf-1",
    workflowName: "Screener — job-1",
    workflowType: "screener",
  },
  lineage: {
    connector: "yahoo",
    connectorVersion: "unversioned",
    snapshotId: "artifact-1",
    freshness: "2026-11-29T14:00:00.000Z",
    captureIds: ["feed-run-1", "artifact-1"],
  },
};

function summaryFor(body: unknown) {
  return {
    id: "run-1",
    runId: "job-1",
    kind: "screener",
    source: "screener",
    title: "Market screen",
    trigger: "scheduled",
    createdAt: "2026-11-29T14:00:00.000Z",
    status: "completed",
    resultCount: 2,
    pdfKey: null,
    reportUrl: null,
    xlsxKey: null,
    xlsxUrl: null,
    csvKey: null,
    csvUrl: null,
    pdfStatus: null,
    pdfError: null,
    xlsxStatus: null,
    xlsxError: null,
    csvStatus: null,
    csvError: null,
    reportId: "report-1",
    scanRunId: null,
    discoveryRunId: null,
    partial: false,
    bodyR2Key: null,
    accountType: null,
    accountId: null,
    bindingScope: null,
    bindingSource: null,
    brokerId: null,
    mode: null,
    body,
  } as Parameters<typeof buildRunDetail>[0];
}

describe("6762-P01 stampCanonicalRunRecord", () => {
  it("stamps input, defaults, provenance, lineage, inputHash, engineVersion", async () => {
    const stamped = (await stampCanonicalRunRecord(
      { success: true, totalScanned: 2 },
      STOCK_CONTEXT,
    )) as Record<string, any>;
    expect(stamped.success).toBe(true);
    expect(stamped.input.symbols).toEqual(["AAPL", "MSFT"]);
    expect(stamped.input.universe).toBe("NASDAQ100");
    // Options-only fields on a stock run: explicit not-applicable, never omitted.
    expect(stamped.input.thesis).toBe(NOT_APPLICABLE);
    expect(stamped.input.strategyMode).toBe(NOT_APPLICABLE);
    expect(stamped.input.targetDate).toBe(NOT_APPLICABLE);
    expect(stamped.input.riskProfile).toBe(NOT_APPLICABLE);
    expect(stamped.defaultsApplied).toEqual([{ field: "deliver", value: false }]);
    expect(stamped.provenance.brokerId).toBe("alpaca");
    expect(stamped.provenance.tradingMode).toBe("paper");
    expect(stamped.provenance.scheduleId).toBe("sched-1");
    // Provenance keys the context did not resolve stamp explicit values too.
    expect(stamped.provenance.goalId).toBe(NOT_APPLICABLE);
    expect(stamped.provenance.asyncJobId).toBe(NOT_APPLICABLE);
    expect(stamped.provenance.workflowVersion).toBe(NOT_APPLICABLE);
    expect(stamped.lineage.connector).toBe("yahoo");
    expect(stamped.lineage.snapshotId).toBe("artifact-1");
    expect(stamped.captureIds).toEqual(["feed-run-1", "artifact-1"]);
    expect(stamped.inputHash).toBe(await sha256Hex(canonicalJson(stamped.input)));
    expect(typeof stamped.engineVersion).toBe("string");
    expect(stamped.engineVersion.length).toBeGreaterThan(0);
    expect(stamped.lineage.inputHash).toBe(stamped.inputHash);
    expect(stamped.lineage.engineVersion).toBe(stamped.engineVersion);
  });

  it("leaves a body untouched when no resolved context is supplied", async () => {
    const body = { title: "research" };
    expect(await stampCanonicalRunRecord(body, undefined)).toBe(body);
    expect(await stampCanonicalRunRecord("raw", STOCK_CONTEXT)).toBe("raw");
  });
});

describe("6762-P02 stamped stock body renders with no unknown gaps", () => {
  it("buildRunDetail fills request, defaults, provenance, lineage", async () => {
    const stamped = await stampCanonicalRunRecord(
      { success: true, totalScanned: 2 },
      STOCK_CONTEXT,
    );
    const detail = buildRunDetail(summaryFor(stamped));
    expect(detail.request.filter((f) => f.source === "unknown")).toEqual([]);
    expect(detail.defaultsApplied).toEqual([
      { field: "deliver", value: "false", source: "recorded", store: null },
    ]);
    expect(detail.provenance.brokerId).toBe("alpaca");
    expect(detail.provenance.tradingMode).toBe("paper");
    expect(detail.provenance.accountId).toBe("acct-1");
    expect(detail.provenance.workflowId).toBe("wf-1");
    expect(detail.lineage.inputHash).not.toBeNull();
    expect(detail.lineage.engineVersion).not.toBeNull();
    expect(detail.lineage.captures.filter((c) => c.source === "unknown")).toEqual([]);
    expect(detail.lineage.incompleteFields).toEqual([]);
  });
});

describe("6762-P03 binder + carrier defaultsApplied", () => {
  it("bindJobDefinitionParams records every default it applied", () => {
    const spec = resolveJobDefinitionSpec({
      id: "custom-stamp-test",
      name: "Custom stamp test",
      version: 1,
      stages: [{ kind: "feed", step: "custom.feed" }],
      parameters: [
        {
          name: "source",
          label: "Source",
          type: "select",
          required: true,
          options: ["alpaca", "moomoo"],
        },
        {
          name: "maxItems",
          label: "Max items",
          type: "number",
          default: { setting: "custom.maxItems" },
        },
        { name: "deliver", label: "Deliver", type: "boolean", default: false },
      ],
    });
    const bound = bindJobDefinitionParams(spec, { source: "alpaca" }, "owner", (key) =>
      key === "custom.maxItems" ? 25 : undefined,
    );
    expect(bound.defaultsApplied).toEqual([
      { field: "maxItems", value: 25 },
      { field: "deliver", value: false },
    ]);
    const explicit = bindJobDefinitionParams(
      spec,
      { source: "alpaca", maxItems: 10, deliver: true },
      "owner",
    );
    expect(explicit.defaultsApplied).toEqual([]);
  });

  it("the run-input carrier surfaces defaultsApplied on the ephemeral definition", () => {
    const def = buildFeedRunInputDefinition("yahoo-quotes", { symbols: ["aapl"] }, "owner");
    expect(def).not.toBeNull();
    expect(Array.isArray(def!.defaultsApplied)).toBe(true);
    // The carrier's bound params stay the run parameters; the
    // defaults record rides beside them, not inside step params.
    expect(def!.boundParams.defaultsApplied).toBeUndefined();
  });
});

describe("6762-P04 feed lineage threading", () => {
  it("linkage carries connector/version/snapshot/freshness from the feed output", () => {
    const linkage = linkageFromStageOutputs(
      {
        feedRunId: "feed-run-1",
        artifactId: "artifact-1",
        sourceId: "yahoo",
        connector: "yahoo",
        connectorVersion: "unversioned",
        snapshotId: "artifact-1",
        freshness: "2026-11-29T14:00:00.000Z",
        requested: 2,
        received: 2,
      },
      null,
    );
    expect(linkage.connector).toBe("yahoo");
    expect(linkage.connectorVersion).toBe("unversioned");
    expect(linkage.snapshotId).toBe("artifact-1");
    expect(linkage.freshness).toBe("2026-11-29T14:00:00.000Z");
    const outcome = shardOutcomeFromStageOutputs(
      "TECH",
      {
        payload: { totalScanned: 2, opportunities: [] },
        canonical: { "screener-report": "stored" },
      },
      [],
      2,
      linkage,
    );
    expect(outcome.status).toBe("completed");
    expect(outcome.connector).toBe("yahoo");
    expect(outcome.snapshotId).toBe("artifact-1");
    expect(outcome.freshness).toBe("2026-11-29T14:00:00.000Z");
  });
});

describe("6762-P05 finalize builds the resolved context once", () => {
  it("ParentScreenReportInput carries input/provenance/lineage from the command", async () => {
    const command: WorkflowJobCommand = {
      jobId: "job-1",
      type: "run-screen",
      source: "scheduled-tasks",
      trigger: "scheduled",
      userLogin: "alice",
      role: "parent",
      tenantId: "tenant-1",
      scheduleId: "sched-1",
      broker: "alpaca",
      mode: "paper",
      modeSource: "selection",
      provider: "yahoo",
      sector: "Technology",
      shards: [{ shardId: "TECH", universe: "NASDAQ100", symbols: ["AAPL"] }],
      deliver: true,
    };
    let captured: ParentScreenReportInput | null = null;
    await finalizeScreenerCollation(
      {
        shardStore: null,
        nowMs: () => Date.parse("2026-11-29T14:00:00.000Z"),
        storeParentReport: async (input) => {
          captured = input;
          return { stored: true, reportId: "parent-1" };
        },
      },
      {
        command,
        outcomes: [
          {
            shardId: "TECH",
            status: "completed",
            totalScanned: 1,
            expectedCount: 1,
            matchedCount: 1,
            stored: true,
            captureIds: ["feed-run-1", "artifact-1"],
            provider: "yahoo",
            connector: "yahoo",
            connectorVersion: "unversioned",
            snapshotId: "artifact-1",
            freshness: "2026-11-29T14:00:00.000Z",
            requestedSymbols: ["AAPL"],
          },
        ],
        lifecycleTransitions: [{ lifecycle: "Running", atMs: 1 }],
        stageTransitions: [],
        screenMode: "deterministic",
        startedAtMs: 1,
      },
    );
    expect(captured).not.toBeNull();
    const ctx = captured!.resolvedRunContext;
    expect(ctx).toBeDefined();
    expect(ctx!.input?.universe).toBe("NASDAQ100");
    expect(ctx!.input?.symbols).toEqual(["AAPL"]);
    expect(ctx!.provenance?.brokerId).toBe("alpaca");
    expect(ctx!.provenance?.tradingMode).toBe("paper");
    expect(ctx!.provenance?.scheduleId).toBe("sched-1");
    expect(ctx!.lineage?.connector).toBe("yahoo");
    expect(ctx!.lineage?.snapshotId).toBe("artifact-1");
    expect(ctx!.lineage?.captureIds).toEqual(["feed-run-1", "artifact-1"]);
  });
});

describe("6762-P06 projection read paths", () => {
  it("reads feed.chainFreshness, inputArtifactId/inputRunId/inputAsOf, provenance.brokerId, symbol", () => {
    const detail = buildRunDetail(
      summaryFor({
        symbol: "NVDA",
        provenance: { brokerId: "etrade" },
        feed: {
          chainFreshness: { state: "stale", ageMinutes: 42, label: "stale (42m)" },
        },
        inputArtifactId: "artifact-9",
        inputRunId: "feed-run-9",
        inputAsOf: "2026-11-29T13:00:00.000Z",
      }),
    );
    expect(detail.request.find((f) => f.field === "symbols")?.value).toContain("NVDA");
    expect(detail.provenance.brokerId).toBe("etrade");
    expect(detail.lineage.captureIds).toContain("feed-run-9");
    expect(detail.lineage.captureIds).toContain("artifact-9");
    expect(detail.lineage.captures.find((c) => c.field === "snapshotId")?.value).toBe("artifact-9");
    expect(detail.lineage.captures.find((c) => c.field === "freshness")?.value).toBe(
      "2026-11-29T13:00:00.000Z",
    );
  });

  it("falls back to feed.chainFreshness for freshness when no capture freshness exists", () => {
    const detail = buildRunDetail(
      summaryFor({
        feed: { chainFreshness: { state: "live", ageMinutes: 1, label: "live" } },
      }),
    );
    expect(detail.lineage.captures.find((c) => c.field === "freshness")?.value).toContain("live");
  });
});
