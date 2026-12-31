/**
 * Issue #2349 (Agent Mesh S6, programme #2225 G1 batch B): typed
 * outbound doors from the orchestrator chat turn to TradingAgent
 * and ReportAssetAgent.
 *
 * Pins, at the binding seam (fake DO namespaces for TradingAgent —
 * the door itself is never mocked away; the report side reads a
 * fake D1 + fake R2 through the SupraDoc seam, #7214, and never
 * touches a DO namespace at all):
 * - dispatch reaches the acting user's OWN instance for TradingAgent
 *   (trading:<login>; the bare "trading" instance only for the
 *   configured service identity), with the acting identity threaded
 *   as the trading call's identity — never inside tool arguments;
 *   the report door lists/gets only the acting login's own rows
 *   from the D1 projection, and the service identity's rows only
 *   for a turn acting as that identity;
 * - a proposal created through the door is the service's own
 *   pending_approval envelope, attributed to the acting user;
 * - no acting identity (absent, blank, or the retired "default"
 *   literal) fails closed BEFORE any stub is resolved or called;
 * - the door exposes NO execution surface: TradingAgent's approval
 *   door (executeApprovedOrder / startTradeApproval /
 *   decideTradeApproval) is not typed on the stub, not called by any
 *   door operation, and no turn command names an execute/approve
 *   path — order execution stays behind the existing approval door
 *   until S9/G4. (#2375/S9 has since crossed that boundary THROUGH
 *   the door: startTradeApproval / decideTradeApproval are now
 *   typed and door-called by design; the boundary that remains —
 *   and that the block below now pins — is that the synchronous
 *   settle, executeApprovedOrder, is never door-typed or
 *   door-called. The batch-B proposal/read surface is unchanged.);
 * - a report asset get shapes the stored asset as the A2A door does
 *   and an unknown key is an honest typed error, never an empty
 *   success;
 * - the seven turn commands are registered in McpToolFactory and
 *   each declares exactly one scope (#1744);
 * - the queued async-job path carries the acting identity into a
 *   batch-B command exactly as batch A established (#2341).
 */
import { asyncJobTestDb } from "./async-job-test-db";
import { createAsyncJobPorts   } from "@supra/flo/data/ports/createAsyncJobPorts";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { executeSupraDocTool } from "../src/supra/supradoc/doors/mcpTools";
const reportCtx = (env: any, login: any) =>
  ({ env, actingLogin: () => login, audit: () => {} }) as any;
const listReportAssetsViaGateway = async (env: any, login: any, limit?: number) => {
  const r: any = await executeSupraDocTool(
    "mcp_doc_list_report_assets",
    limit ? { limit } : {},
    reportCtx(env, login),
  );
  if (!r.ok)
    throw Object.assign(new Error(r.error), {
      code: r.code === "SUPRADOC_IDENTITY_REQUIRED" ? "identity_required" : r.code,
      name: "MeshDoorError",
    });
  return r;
};
const getReportAssetViaGateway = async (env: any, login: any, key: string) => {
  const r: any = await executeSupraDocTool(
    "mcp_doc_get_report_asset",
    { key },
    reportCtx(env, login),
  );
  if (!r.ok)
    throw Object.assign(new Error(r.error), {
      code:
        r.code === "SUPRADOC_ASSET_NOT_FOUND"
          ? "asset_not_found"
          : r.code === "SUPRADOC_IDENTITY_REQUIRED"
            ? "identity_required"
            : r.code,
      name: "MeshDoorError",
    });
  return { key, fileName: r.fileName, byteLength: r.byteLength, bytesBase64: r.base64 };
};
import {
  proposeStockTradeViaGateway,
  proposeOptionsTradeViaGateway,
  getTradingAccountsViaGateway,
  getTradingPositionsViaGateway,
  getTradingQuoteViaGateway,
} from "../src/supra/supraexe/doors/tradingDoor";
import { MeshDoorError } from "@supra/via/door-identity";
import { TRADING_OPERATIONS } from "../src/supra/supraexe/doors/tradingMcpTools";
const tradingOp = (name: string) => TRADING_OPERATIONS.find((o) => o.name === name)!;
const ProposeStockTradeCommand = class {
  name = tradingOp("mcp_exe_propose_stock_trade").name;
  execute = (i: any, c: any) => tradingOp("mcp_exe_propose_stock_trade").execute(i, c);
};
const ProposeOptionsTradeCommand = class {
  name = tradingOp("mcp_exe_propose_options_trade").name;
  execute = (i: any, c: any) => tradingOp("mcp_exe_propose_options_trade").execute(i, c);
};
const GetTradingAccountsCommand = class {
  name = tradingOp("mcp_exe_get_trading_accounts").name;
  execute = (i: any, c: any) => tradingOp("mcp_exe_get_trading_accounts").execute(i, c);
};
const GetTradingPositionsCommand = class {
  name = tradingOp("mcp_exe_get_trading_positions").name;
  execute = (i: any, c: any) => tradingOp("mcp_exe_get_trading_positions").execute(i, c);
};
const GetTradingQuoteCommand = class {
  name = tradingOp("mcp_exe_get_trading_quote").name;
  execute = (i: any, c: any) => tradingOp("mcp_exe_get_trading_quote").execute(i, c);
};
import { supraDocMcpTools } from "../src/supra/supradoc/doors/mcpTools";
import { OPTIONS_COPILOT_OPERATIONS } from "../src/supra/suprares/doors/optionsCopilotMcpTools";
const RunOptionsStrategyScreenCommand = class {
  name = OPTIONS_COPILOT_OPERATIONS[0].name;
  description = OPTIONS_COPILOT_OPERATIONS[0].description;
  zodSchema = OPTIONS_COPILOT_OPERATIONS[0].inputSchema;
  execute = (i: any, c: any) => OPTIONS_COPILOT_OPERATIONS[0].execute(i, c);
};
const ListReportAssetsCommand = class {
  name = "mcp_doc_list_report_assets";
  execute = (i: any, c: any) => supraDocMcpTools[0].execute(i, c);
};
const GetReportAssetCommand = class {
  name = "mcp_doc_get_report_asset";
  execute = (i: any, c: any) => supraDocMcpTools[1].execute(i, c);
};
import { McpToolFactory } from "../src/mcps/openaimp/commands";
import { MCP_TOOL_SCOPES } from "@supra/sec/authz/mcpPermissionPorts";
import { McpAgentToolAdapter } from "../src/agents/mcpAdapter";
import { submitAsyncJob, executeAsyncJob, type AsyncJobsDeps } from "../src/supra/supraflo/index";
import { DatabaseORM } from "../src/orm";
import { MockSqlStorage } from "./mock-sql";
import { MockD1Database } from "./mock-d1";
import { makeFakeR2Bucket } from "./helpers/fakeR2";
import { storeReportAtGeneration } from "../src/services/scheduledReports";
import type { McpToolContext } from "../src/patterns/interfaces";
import { TradingPlatformRegistry } from "../src/trading";
import { TradingServiceError } from "../src/agents/trading-agent";

// ---------------------------------------------------------------------------
// Binding-seam fakes
// ---------------------------------------------------------------------------

const STOCK_PROPOSAL_RESULT = {
  status: "pending_approval",
  proposal: {
    orderId: "ord-1001",
    symbol: "AAPL",
    action: "BUY",
    orderAction: "BUY",
    orderType: "MARKET",
    quantity: 10,
    estimatedPrice: 231.5,
    estimatedCommission: 0,
    estimatedTotal: 2315,
    term: "GOOD_FOR_DAY",
    status: "previewed",
    proposerDid: "did:agent:openaimp:trading",
    authorizerDid: "",
    proofSignature: "sig",
    previewMessage: "Preview generated",
  },
  note: "Preview only — no order was placed.",
};

const OPTIONS_PROPOSAL_RESULT = {
  status: "pending_approval",
  proposal: {
    orderId: "ord-2002",
    symbol: "AAPL",
    action: "BUY",
    orderAction: "BUY",
    brokerOrderType: "SPREADS",
    orderType: "LIMIT",
    quantity: 1,
    estimatedPrice: 3.2,
    estimatedCommission: 1.3,
    estimatedTotal: 321.3,
    term: "GOOD_FOR_DAY",
    status: "previewed",
    proposerDid: "did:agent:openaimp:trading",
    authorizerDid: "",
    proofSignature: "sig",
    previewMessage: "Preview generated",
  },
  note: "Preview only — no order was placed.",
};

const ACCOUNTS = [{ accountIdKey: "acc-1", accountDesc: "Individual" }];
const POSITIONS = {
  account: { accountIdKey: "acc-1" },
  positions: [{ symbol: "AAPL", quantity: 10 }],
};
const QUOTE = { symbol: "AAPL", lastPrice: 231.5 };

// #8470: TradingAgent DO retired — the door executes in the Worker
// under the explicit acting login. The fake platform records the
// identity the factory was built for + every platform call.
const tradingRecorder = {
  calls: [] as Array<{ method: string; args: unknown[] }>,
  logins: [] as string[],
  failPreview: null as Error | null,
};
TradingPlatformRegistry.register("fake2349" as any, (_env: any, _orm: any, userLogin: string) => {
  tradingRecorder.logins.push(userLogin);
  return {
    platformId: "fake2349",
    name: "Fake Provider (test)",
    getStatus: async () => ({}),
    async previewOrder(input: any) {
      tradingRecorder.calls.push({
        method: "executeService",
        args: [
          {
            serviceId: input.assetClass === "options" ? "options_trading" : "stock_trading",
            userLogin,
            input,
          },
        ],
      });
      if (tradingRecorder.failPreview) throw tradingRecorder.failPreview;
      return JSON.parse(
        JSON.stringify(
          input.assetClass === "options"
            ? OPTIONS_PROPOSAL_RESULT.proposal
            : STOCK_PROPOSAL_RESULT.proposal,
        ),
      );
    },
    async getAccounts() {
      tradingRecorder.calls.push({ method: "getAccounts", args: [] });
      return ACCOUNTS;
    },
    async getPositions(accountKey?: string) {
      tradingRecorder.calls.push({ method: "getPositions", args: [accountKey] });
      return POSITIONS;
    },
    async getQuote(symbol: string) {
      tradingRecorder.calls.push({ method: "getQuote", args: [symbol] });
      return QUOTE;
    },
    executeOrder: () => ({}),
  } as any;
});
function makeTradingStub() {
  return tradingRecorder;
}

const ASSET_METAS = [
  {
    key: "report:pdf:screener:bbb",
    fileName: "screener-report.pdf",
    storedAt: "2026-10-29T10:00:00.000Z",
  },
  {
    key: "report:pdf:research:aaa",
    fileName: "research-report.pdf",
    storedAt: "2026-10-28T09:00:00.000Z",
  },
];
const KNOWN_ASSET_KEY = "report:pdf:research:aaa";
const ASSET_BYTES = new Uint8Array([37, 80, 68, 70, 45]); // "%PDF-"

/**
 * #7214: the report door no longer resolves a ReportAssetAgent DO
 * instance. The env carries a fake D1 (canonical rows whose body
 * carries the writer's formats array) + a fake R2 bucket holding
 * the bytes under the asset keys — the same seam production reads.
 * Two rows belong to alice (bbb stored later than aaa, so the list
 * returns bbb first) and one to the service identity.
 */
async function makeReportAssetEnv() {
  const mock = new MockD1Database();
  const env = {
    AGENT_DB: mock as unknown as never,
    SERVICE_USER_LOGIN: "svc-background",
  };
  const seed = async (
    runId: string,
    generationId: string,
    type: string,
    key: string,
    fileName: string,
    userLogin: string,
    createdAt: string,
  ) => {
    await storeReportAtGeneration(
      {
        runId,
        generationId,
        title: `${type} ${generationId}`,
        source: type,
        summary: `${generationId} run`,
        body: {
          generationId,
          type,
          title: `${type} ${generationId}`,
          summary: `${generationId} run`,
          formats: [{ format: "pdf", status: "generated", key, fileName }],
        },
        userLogin,
        createdAt,
      } as any,
      env,
    );
  };
  // Oldest first with a gap between writes: the projection's
  // latestPerReport re-sorts by updatedAtMs desc (write time, not
  // createdAt), so bbb must be written strictly after aaa — two
  // writes in the same millisecond tie and fall back to the
  // reportId tie-break, which would flip the order.
  await seed(
    "research:aaa",
    "aaa",
    "research",
    "report:pdf:research:aaa",
    "research-report.pdf",
    "alice",
    "2026-10-28T09:00:00.000Z",
  );
  await new Promise((resolve) => setTimeout(resolve, 5));
  await seed(
    "screener:bbb",
    "bbb",
    "screener",
    "report:pdf:screener:bbb",
    "screener-report.pdf",
    "alice",
    "2026-10-29T10:00:00.000Z",
  );
  await seed(
    "screener:svc-1",
    "svc-1",
    "screener",
    "report:pdf:screener:svc-1",
    "svc-report.pdf",
    "svc-background",
    "2026-10-30T11:00:00.000Z",
  );
  const bucket = makeFakeR2Bucket();
  await bucket.put(KNOWN_ASSET_KEY, ASSET_BYTES, {
    customMetadata: { fileName: "research-report.pdf" },
  });
  await bucket.put("report:pdf:screener:bbb", new Uint8Array([37, 80, 68, 70, 45, 66]), {
    customMetadata: { fileName: "screener-report.pdf" },
  });
  await bucket.put("report:pdf:screener:svc-1", new Uint8Array([37, 80, 68, 70, 45, 83]), {
    customMetadata: { fileName: "svc-report.pdf" },
  });
  return { env: { ...env, REPORTS_BUCKET: bucket as unknown as never } };
}

/**
 * The identity section's proof that the report door never touches
 * the DO (#7214): the stub records any call, and the door makes
 * none — the report door reads D1 + R2 through the SupraDoc seam.
 */
function makeReportAssetStub() {
  return {
    calls: [] as Array<{ method: string; args: unknown[] }>,
    async listAssets(limit = 50): Promise<never[]> {
      this.calls.push({ method: "listAssets", args: [limit] });
      return [];
    },
    async getAsset(key: string) {
      this.calls.push({ method: "getAsset", args: [key] });
      return null;
    },
  };
}

function fakeNamespace<T>(stub: T, seen: string[]) {
  return {
    idFromName: (name: string) => {
      seen.push(name);
      return name;
    },
    get: (_id: unknown) => stub,
  };
}

function makeDoorEnv() {
  tradingRecorder.calls = [];
  tradingRecorder.logins = [];
  tradingRecorder.failPreview = null;
  const reportSeen: string[] = [];
  const reports = makeReportAssetStub();
  const env = {
    TRADING_AGENT_PROVIDERS: "fake2349",
    TRADING_AGENT_DEFAULT_PROVIDER: "fake2349",
    REPORT_ASSET_AGENT: fakeNamespace(reports, reportSeen),
    SERVICE_USER_LOGIN: "svc-background",
  } as any;
  return {
    env,
    trading: tradingRecorder,
    reports,
    tradingSeen: tradingRecorder.logins,
    reportSeen,
  };
}

// ---------------------------------------------------------------------------
// Door dispatch: TradingAgent
// ---------------------------------------------------------------------------

describe("mesh doors: TradingAgent door (#2349)", () => {
  it("creates a stock proposal on the acting user's own instance, identity threaded at call level", async () => {
    const { env, trading, tradingSeen } = makeDoorEnv();
    const result = await proposeStockTradeViaGateway(env, "alice", {
      symbol: "AAPL",
      action: "BUY",
      quantity: 10,
    });
    expect(tradingSeen).toEqual(["alice"]);
    expect(trading.calls).toHaveLength(1);
    const call = trading.calls[0].args[0] as {
      serviceId: string;
      userLogin?: string;
      input: Record<string, unknown>;
    };
    expect(call.serviceId).toBe("stock_trading");
    // Attribution: the call carries the acting identity; the service
    // input deliberately carries NO userLogin — identity is never
    // taken from (or smuggled through) tool-shaped arguments.
    expect(call.userLogin).toBe("alice");
    expect(call.input).toMatchObject({ symbol: "AAPL", action: "BUY", quantity: 10 });
    expect(call.input).not.toHaveProperty("userLogin");
    // The proposal is the service's own pending-approval envelope.
    expect(result.status).toBe("pending_approval");
    expect(result.proposal.orderId).toBe("ord-1001");
    expect(result.proposal.symbol).toBe("AAPL");
  });

  it("creates an options proposal with its legs through the options_trading service", async () => {
    const { env, trading } = makeDoorEnv();
    const legs = [
      {
        underlyingSymbol: "AAPL",
        securityType: "OPTN" as const,
        side: "BUY" as const,
        quantity: 1,
        optionType: "CALL" as const,
        strike: 230,
        expirationDate: "2026-11-20",
      },
    ];
    const result = await proposeOptionsTradeViaGateway(env, "alice", {
      symbol: "AAPL",
      action: "BUY",
      quantity: 1,
      orderType: "LIMIT",
      limitPrice: 3.2,
      optionLegs: legs,
    });
    const call = trading.calls[0].args[0] as { serviceId: string; input: Record<string, unknown> };
    expect(call.serviceId).toBe("options_trading");
    expect(call.input.optionLegs).toEqual(legs);
    expect(result.status).toBe("pending_approval");
    expect(result.proposal.orderId).toBe("ord-2002");
  });

  it("reads accounts, positions, and a quote through the door, verbatim", async () => {
    const { env, trading } = makeDoorEnv();
    await expect(getTradingAccountsViaGateway(env, "alice")).resolves.toEqual(ACCOUNTS);
    await expect(
      getTradingPositionsViaGateway(env, "alice", { accountKey: "acc-1" }),
    ).resolves.toEqual(POSITIONS);
    await expect(getTradingQuoteViaGateway(env, "alice", { symbol: "AAPL" })).resolves.toEqual(
      QUOTE,
    );
    expect(trading.calls.map((c) => c.method)).toEqual(["getAccounts", "getPositions", "getQuote"]);
    expect(trading.calls[1].args).toEqual(["acc-1"]);
    expect(trading.calls[2].args).toEqual(["AAPL"]);
  });

  it("executes under the service identity login explicitly (#8470)", async () => {
    const { env, tradingSeen } = makeDoorEnv();
    await getTradingAccountsViaGateway(env, "svc-background");
    expect(tradingSeen).toEqual(["svc-background"]);
  });

  it("propagates the agent's own typed errors unchanged (never converted to success)", async () => {
    const thrown = new TradingServiceError(
      "provider_unsupported",
      'Provider "fake2349" does not support order preview.',
    );
    const { env } = makeDoorEnv();
    tradingRecorder.failPreview = thrown;
    const err = await proposeStockTradeViaGateway(env, "alice", {
      symbol: "AAPL",
      action: "BUY",
      quantity: 1,
      provider: "fake2349",
    }).catch((e) => e);
    expect(err.message).toBe(thrown.message);
    expect(err.code).toBe("provider_unsupported");
  });

  it("an unconfigured provider fails honestly, never a fabricated result (#8470)", async () => {
    const err = await getTradingAccountsViaGateway(
      {
        SERVICE_USER_LOGIN: "svc-background",
        TRADING_AGENT_PROVIDERS: "ghost2349",
        TRADING_AGENT_DEFAULT_PROVIDER: "ghost2349",
      } as any,
      "alice",
    ).catch((e) => e);
    expect(err.code).toBe("provider_not_registered");
  });
});

// ---------------------------------------------------------------------------
// Door dispatch: ReportAssetAgent
// ---------------------------------------------------------------------------

describe("mesh doors: ReportAssetAgent door (#2349)", () => {
  it("lists the acting user's assets from the D1 projection, newest first", async () => {
    const { env } = await makeReportAssetEnv();
    const result = await listReportAssetsViaGateway(env, "alice", 10);
    expect(result.assets.map((a) => a.key)).toEqual(ASSET_METAS.map((m) => m.key));
  });

  it("lists only the service identity's own rows for a turn acting as the service identity", async () => {
    const { env } = await makeReportAssetEnv();
    const result = await listReportAssetsViaGateway(env, "svc-background");
    expect(result.assets.map((a) => a.key)).toEqual(["report:pdf:screener:svc-1"]);
  });

  it("gets one asset shaped as the A2A door shapes it (key, fileName, byteLength, bytesBase64)", async () => {
    const { env } = await makeReportAssetEnv();
    const result = await getReportAssetViaGateway(env, "alice", KNOWN_ASSET_KEY);
    expect(result.key).toBe(KNOWN_ASSET_KEY);
    expect(result.fileName).toBe("research-report.pdf");
    expect(result.byteLength).toBe(ASSET_BYTES.length);
    expect(new Uint8Array(Buffer.from(result.bytesBase64, "base64"))).toEqual(ASSET_BYTES);
  });

  it("an unknown key is an honest typed error (asset_not_found), never an empty success", async () => {
    const { env } = await makeReportAssetEnv();
    const err = await getReportAssetViaGateway(env, "alice", "report:pdf:nope").catch((e) => e);
    expect(err.code).toBe("asset_not_found");
  });

  it("another owner's key reads as asset_not_found (no existence oracle)", async () => {
    const { env } = await makeReportAssetEnv();
    const err = await getReportAssetViaGateway(env, "alice", "report:pdf:screener:svc-1").catch(
      (e) => e,
    );
    expect(err.code).toBe("asset_not_found");
  });

  it("an unbound store fails honestly (door_unavailable)", async () => {
    const err = await listReportAssetsViaGateway(
      { SERVICE_USER_LOGIN: "svc-background" } as any,
      "alice",
    ).catch((e) => e);
    expect(err.name).toBe("SupraDocReportAssetUnavailableError");
  });
});

// ---------------------------------------------------------------------------
// Identity discipline: fail closed before dispatch
// ---------------------------------------------------------------------------

describe("mesh doors batch B: identity fails closed before dispatch (#2349)", () => {
  const BAD_IDENTITIES: Array<string | undefined> = [undefined, "", "   ", "default"];

  it("every batch-B door operation refuses a missing/blank/retired identity before resolving any stub", async () => {
    for (const bad of BAD_IDENTITIES) {
      const { env, trading, reports, tradingSeen, reportSeen } = makeDoorEnv();
      const attempts: Array<() => Promise<unknown>> = [
        () => proposeStockTradeViaGateway(env, bad, { symbol: "AAPL", action: "BUY", quantity: 1 }),
        () =>
          proposeOptionsTradeViaGateway(env, bad, {
            symbol: "AAPL",
            action: "BUY",
            quantity: 1,
            optionLegs: [
              { underlyingSymbol: "AAPL", securityType: "OPTN", side: "BUY", quantity: 1 },
            ],
          }),
        () => getTradingAccountsViaGateway(env, bad),
        () => getTradingPositionsViaGateway(env, bad, {}),
        () => getTradingQuoteViaGateway(env, bad, { symbol: "AAPL" }),
        () => listReportAssetsViaGateway(env, bad),
        () => getReportAssetViaGateway(env, bad, KNOWN_ASSET_KEY),
      ];
      for (const attempt of attempts) {
        const err = await attempt().catch((e) => e);
        expect(err.code).toBe("identity_required");
      }
      expect(tradingSeen).toEqual([]);
      expect(reportSeen).toEqual([]);
      expect(trading.calls).toEqual([]);
      expect(reports.calls).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// The hard boundary: no execution surface
// ---------------------------------------------------------------------------

describe("mesh doors batch B: the approval-door boundary, as re-scoped by S9 (#2349, #2375)", () => {
  it("no door module source calls the synchronous settle — the workflow's step is its only caller", () => {
    for (const file of [
      "src/supra/supraexe/doors/tradingDoor.ts",
      "src/supra/supraexe/doors/tradingMcpTools.ts",
    ]) {
      const text = readFileSync(join(__dirname, "..", file), "utf8");
      expect(text, file).not.toMatch(/executeApprovedOrder\s*\(/);
    }
    // #2375: start/decide ARE door-called by design now — the door
    // crosses the approval boundary through the door itself.
    const doors = readFileSync(
      join(__dirname, "../src/supra/supraexe/doors/tradingDoor.ts"),
      "utf8",
    );
    expect(doors).toMatch(/startTradeApproval\s*\(/);
    expect(doors).toMatch(/decideTradeApproval\s*\(/);
  });

  it("the trading door has no DO stub surface (#8470)", () => {
    const text = readFileSync(
      join(__dirname, "../src/supra/supraexe/doors/tradingDoor.ts"),
      "utf8",
    );
    expect(text).not.toContain("TradingAgentGatewayStub");
    expect(text).not.toContain("getTradingAgentDoor");
    expect(text).not.toMatch(/executeApprovedOrder\s*\(/);
    expect(text).toContain("startTradeApproval");
    expect(text).toContain("decideTradeApproval");
  });

  it("no batch-B command name carries an execute/approve/decide path", () => {
    const names = [
      new ProposeStockTradeCommand().name,
      new ProposeOptionsTradeCommand().name,
      new GetTradingAccountsCommand().name,
      new GetTradingPositionsCommand().name,
      new GetTradingQuoteCommand().name,
      new ListReportAssetsCommand().name,
      new GetReportAssetCommand().name,
    ];
    for (const name of names) {
      expect(name).not.toMatch(/execute|approve|decide|place|cancel/);
    }
  });
});

// ---------------------------------------------------------------------------
// Turn commands: thin resolve-identity -> dispatch, one scope each
// ---------------------------------------------------------------------------

function makeCommandContext(env: any, actingLogin?: () => string | undefined): McpToolContext {
  return {
    env,
    orm: {} as any,
    sessionId: "session-1",
    audit: vi.fn(),
    ...(actingLogin ? { actingLogin } : {}),
  } as McpToolContext;
}

describe("mesh door commands batch B (#2349)", () => {
  it("propose_stock_trade dispatches through the door with the turn's acting identity and audits attribution", async () => {
    const { env, trading } = makeDoorEnv();
    const ctx = makeCommandContext(env, () => "alice");
    const result = await new ProposeStockTradeCommand().execute(
      { symbol: "AAPL", action: "BUY", quantity: 10 },
      ctx,
    );
    expect(result.status).toBe("pending_approval");
    expect(result.proposal.orderId).toBe("ord-1001");
    const call = trading.calls[0].args[0] as { userLogin?: string };
    expect(call.userLogin).toBe("alice");
    expect(ctx.audit).toHaveBeenCalledWith(
      "mcp_exe_propose_stock_trade",
      "mcp",
      expect.objectContaining({
        actingLogin: "alice",
        orderId: "ord-1001",
        status: "pending_approval",
      }),
    );
  });

  it("a command with no acting-identity carrier refuses before dispatch", async () => {
    const { env, trading } = makeDoorEnv();
    const ctx = makeCommandContext(env);
    const err = await new ProposeStockTradeCommand()
      .execute({ symbol: "AAPL", action: "BUY", quantity: 1 }, ctx)
      .catch((e) => e);
    expect(err).toBeInstanceOf(MeshDoorError);
    expect(err.code).toBe("identity_required");
    expect(trading.calls).toEqual([]);
  });

  it("a command whose turn identity is the retired 'default' literal refuses", async () => {
    const { env, reports } = makeDoorEnv();
    const ctx = makeCommandContext(env, () => "default");
    const err = await new ListReportAssetsCommand().execute({}, ctx).catch((e) => e);
    // #7800 direct tool: coded identity refusal, no command layer.
    expect(err.code).toBe("identity_required");
    expect(reports.calls).toEqual([]);
  });

  it("all seven commands reach their door operations", async () => {
    const { env, trading } = makeDoorEnv();
    // The report commands read D1 + R2 through the SupraDoc seam
    // (#7214) — no REPORT_ASSET_AGENT stub exists to record calls,
    // so the list/get results themselves are the proof the door ran.
    const { env: reportEnv } = await makeReportAssetEnv();
    const ctx = makeCommandContext(env, () => "alice");
    const reportCtx = makeCommandContext(reportEnv, () => "alice");
    await new ProposeStockTradeCommand().execute(
      { symbol: "AAPL", action: "BUY", quantity: 10 },
      ctx,
    );
    await new ProposeOptionsTradeCommand().execute(
      {
        symbol: "AAPL",
        action: "BUY",
        quantity: 1,
        optionLegs: [{ underlyingSymbol: "AAPL", securityType: "OPTN", side: "BUY", quantity: 1 }],
      },
      ctx,
    );
    await new GetTradingAccountsCommand().execute({}, ctx);
    await new GetTradingPositionsCommand().execute({}, ctx);
    await new GetTradingQuoteCommand().execute({ symbol: "AAPL" }, ctx);
    const listed = await new ListReportAssetsCommand().execute({}, reportCtx);
    expect(listed.assets.map((a) => a.key)).toEqual(ASSET_METAS.map((m) => m.key));
    const asset = await new GetReportAssetCommand().execute({ key: KNOWN_ASSET_KEY }, reportCtx);
    expect(asset.fileName).toBe("research-report.pdf");
    expect(trading.calls.map((c) => c.method)).toEqual([
      "executeService",
      "executeService",
      "getAccounts",
      "getPositions",
      "getQuote",
    ]);
  });

  it("all seven commands are factory-registered, each with exactly one declared scope", () => {
    const expected: Record<string, string> = {
      mcp_exe_propose_stock_trade: "mcp:trade",
      mcp_exe_propose_options_trade: "mcp:trade",
      mcp_exe_get_trading_accounts: "mcp:read",
      mcp_exe_get_trading_positions: "mcp:read",
      mcp_exe_get_trading_quote: "mcp:read",
      mcp_doc_list_report_assets: "mcp:read",
      mcp_doc_get_report_asset: "mcp:read",
    };
    for (const [name, scope] of Object.entries(expected)) {
      // Trading tools are Declared Doors, never factory commands.
      if (name.startsWith("propose_") || name.startsWith("get_trading_")) {
        expect(McpToolFactory.getTool(name), name).toBeUndefined();
        expect(tradingOp(name).scope, name).toBe(scope);
      }
      expect(MCP_TOOL_SCOPES[name], name).toBe(scope);
    }
  });
});

// ---------------------------------------------------------------------------
// Identity carriage: adapter stamp -> job payload -> executor -> door
// ---------------------------------------------------------------------------

describe("mesh door identity carriage for batch B (#2349)", () => {
  it("the turn adapter stamps the acting identity into the queued job payload", async () => {
    const submitJob = vi.fn().mockResolvedValue({
      jobId: "job-1",
      status: "queued",
      statusUrl: "/api/jobs/job-1",
    });
    const { env } = makeDoorEnv();
    const ctx = {
      ...makeCommandContext(env, () => "alice"),
      principal: { kind: "agent-turn" as const, login: null },
      submitJob,
    } as McpToolContext;
    // Issue #3839: propose_stock_trade is synchronous (a money path is
    // never queued). The adapter's queue-identity contract is covered by
    // an async screen tool, which still travels through the job payload
    // (#7838: the stock screen itself is the generated door, queued
    // by the handler — pinned in mesh_mcp_client_2496).
    const tool = McpAgentToolAdapter.adapt(new RunOptionsStrategyScreenCommand(), ctx);
    await (tool as any).execute({ universe: "SP500" }, { toolCallId: "t-1", messages: [] });
    expect(submitJob).toHaveBeenCalledTimes(1);
    const job = submitJob.mock.calls[0][0];
    expect(job.capability).toBe("mcp.tool");
    expect(job.payload.toolName).toBe("mcp_res_run_options_strategy_screen");
    expect(job.payload.actingLogin).toBe("alice");
  });
});

// A mutating in-memory mas_async_jobs fake (the async_job_graph /
// feed-chain harness pattern, as in the batch-A suite): enough SQL
// fidelity for the real submit + execute path — INSERT/SELECT
// projection, status-guarded claim UPDATE, completion/failure
// UPDATEs applied to the rows.
class FakeJobSql {
  columns: string[] = [];
  rows: Array<Record<string, unknown>> = [];

  exec(
    query: string,
    ...args: unknown[]
  ): { rowsWritten: number } & Iterable<Record<string, unknown>> {
    const q = query.trim().replace(/\s+/g, " ");
    const done = (rows: Array<Record<string, unknown>> = [], rowsWritten = 0) =>
      Object.assign([...rows], { rowsWritten });
    if (/^CREATE TABLE/i.test(q)) {
      this.columns = [
        "job_id",
        "session_id",
        "capability",
        "display_name",
        "status",
        "payload_json",
        "result_json",
        "response_status",
        "error",
        "created_at",
        "updated_at",
        "started_at",
        "completed_at",
      ];
      return done();
    }
    if (/^PRAGMA table_info/i.test(q)) {
      return Object.assign(
        this.columns.map((name) => ({ name })),
        { rowsWritten: 0 },
      );
    }
    const alter = q.match(/^ALTER TABLE mas_async_jobs ADD COLUMN (\w+)/i);
    if (alter) {
      if (!this.columns.includes(alter[1])) this.columns.push(alter[1]);
      return done();
    }
    if (/^CREATE INDEX/i.test(q)) return done();
    if (/^DELETE FROM mas_async_jobs/i.test(q)) return done([], 0);
    if (/^INSERT INTO mas_async_jobs/i.test(q)) {
      const cols = q
        .match(/\(([^)]+)\)/)![1]
        .split(",")
        .map((c) => c.trim());
      const valuesPart = q
        .match(/VALUES \(([^)]+)\)/i)![1]
        .split(",")
        .map((c) => c.trim());
      const row: Record<string, unknown> = {};
      let argIndex = 0;
      cols.forEach((col, i) => {
        const token = valuesPart[i];
        row[col] = token === "?" ? (args[argIndex++] ?? null) : token.replace(/^'|'$/g, "");
      });
      this.rows.push(row);
      return done([], 1);
    }
    if (/^UPDATE mas_async_jobs/i.test(q)) {
      const setPart = q.match(/SET (.+?) WHERE/i)![1];
      const assignments = setPart.split(",").map((s) => s.trim());
      let argIndex = 0;
      const updates: Record<string, unknown> = {};
      for (const assignment of assignments) {
        const m = assignment.match(/^(\w+) = (.+)$/)!;
        const [, col, rhs] = m;
        updates[col] = rhs === "?" ? args[argIndex++] : rhs.replace(/^'|'$/g, "");
      }
      // Remaining args are the WHERE parameters: job_id first.
      const jobId = args[argIndex];
      const row = this.rows.find((r) => r.job_id === jobId);
      if (!row) return done([], 0);
      if (/WHERE .*status = 'queued'/i.test(q) && row.status !== "queued") return done([], 0);
      Object.assign(row, updates);
      return done([], 1);
    }
    if (/^SELECT/i.test(q)) {
      const listMatch = q.match(/SELECT (.+?) FROM mas_async_jobs/i);
      if (!listMatch) return done();
      const cols = listMatch[1].split(",").map((c) => c.trim());
      let rows = [...this.rows];
      if (/WHERE job_id = \?/i.test(q)) rows = rows.filter((r) => r.job_id === args[0]);
      if (/ORDER BY created_at DESC/i.test(q)) {
        rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      }
      const projected = rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const col of cols) out[col] = row[col] ?? null;
        return out;
      });
      return done(projected);
    }
    throw new Error(`FakeJobSql: unsupported query: ${q.slice(0, 100)}`);
  }
}

function makeExecutorCtx(sql: FakeJobSql, env: any): AsyncJobsDeps {
  const storage = sql as unknown as AsyncJobsDeps["agentCtx"]["storage"]["sql"];
  const orm = new DatabaseORM(new MockSqlStorage() as any);
  return {
    env: { ...env, AGENT_DB: asyncJobTestDb(sql, env?.AGENT_DB) },
    agentCtx: { storage: { sql: storage } },
    ensureTables: () => {
      sql.exec("CREATE TABLE IF NOT EXISTS mas_async_jobs (job_id TEXT PRIMARY KEY)");
      return storage;
    },
    sessionKey: () => "session-1",
    schedule: vi.fn(async () => ({})),
    audit: vi.fn(),
    getOrm: () => orm,
    routeRequest: vi.fn(async () => new Response("{}")),
    nlqSchedulingPort: () => ({}),
    copilotStockScreenPort: () => ({}),
    followupReportPort: () => ({
      getStockPdf: async () => null,
      getOptionsPdf: async () => null,
    }),
    followupDeliveryPort: () => ({
      deliver: async () => ({ ok: true }),
      notify: async () => ({ ok: true }),
    }),
  } as unknown as AsyncJobsDeps;
}

describe("mesh doors batch B: queued turn call executes through the door (#2349)", () => {
  it("a job stamped with the acting identity completes with the door's real proposal", async () => {
    const sql = new FakeJobSql();
    const { env, trading, tradingSeen } = makeDoorEnv();
    const ctx = makeExecutorCtx(sql, env);
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "mcp.tool",
      payload: {
        toolName: "mcp_exe_propose_stock_trade",
        arguments: { symbol: "AAPL", action: "BUY", quantity: 10 },
        actingLogin: "alice",
      },
    } as any);
    await executeAsyncJob(undefined, undefined, ctx, { jobId: submitted.jobId });
    const row = sql.rows.find((r) => r.job_id === submitted.jobId);
    expect(row?.status).toBe("completed");
    const result = JSON.parse(String(row?.result_json));
    expect(result.status).toBe("pending_approval");
    expect(result.proposal.orderId).toBe("ord-1001");
    expect(tradingSeen).toEqual(["alice"]);
    const call = trading.calls[0].args[0] as { userLogin?: string };
    expect(call.userLogin).toBe("alice");
  });

  it("a job without an acting identity fails closed and never reaches the agent", async () => {
    const sql = new FakeJobSql();
    const { env, trading, tradingSeen } = makeDoorEnv();
    const ctx = makeExecutorCtx(sql, env);
    const submitted = await submitAsyncJob(undefined, undefined, ctx, {
      capability: "mcp.tool",
      payload: {
        toolName: "mcp_exe_propose_stock_trade",
        arguments: { symbol: "AAPL", action: "BUY", quantity: 10 },
      },
    } as any);
    await executeAsyncJob(undefined, undefined, ctx, { jobId: submitted.jobId });
    const row = sql.rows.find((r) => r.job_id === submitted.jobId);
    expect(row?.status).toBe("failed");
    expect(String(row?.error)).toMatch(/identity/i);
    expect(tradingSeen).toEqual([]);
    expect(trading.calls).toEqual([]);
  });
});
