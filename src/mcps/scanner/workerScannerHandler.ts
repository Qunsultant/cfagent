/**
 * Issue #6770 (Epic #6765, Slice 3 — FS-5 MCP endpoints):
 * Stateless Worker HTTP handler for `/mcp/scanner` and `/mcp/scanner/*`.
 *
 * Replaces `OptionsScannerMCP` Durable Object (`McpAgent`) with a stateless
 * `@modelcontextprotocol/sdk` `McpServer` + `WebStandardStreamableHTTPServerTransport`
 * backed by D1 (`agent_mcp_jobs`) and HMAC-SHA256 receipt tokens (`D1McpStore`).
 *
 * Security invariants:
 * - `screen_options` remains x402 payment-gated (`$0.05 USDC` from
 *   `environment.config.json` -> `workerSettings.mcp.scannerPriceUsd`) and
 *   mints a signed `receiptToken` bound to the created job's `receiptHash`.
 * - `get_scan_job` and `list_scan_jobs` fail closed unless the caller supplies
 *   a valid `receiptToken` (argument or `x-scanner-receipt` / `Authorization: Bearer`)
 *   OR an authenticated Session Cookie / `cfk_` API key — eliminating shared
 *   `public_scanner` leakage.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { Env, X402PaymentProof } from "../../types";
import { resolveEnvironmentConfig } from "../../config/environment";
import { optionScreenerFilterFields } from "../../trading";
import { AGENT_DIDS } from "../../agents/did";
import {
  createD1McpStore,
  mintScannerReceiptToken,
  verifyScannerReceiptToken,
  type D1McpStore,
} from "../../data/d1McpStore";
import { auditEventPort } from "../../data/createAuditEventPorts";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { newAsyncJobId } from "../../services/executionTreeIds";
import { verifyOnChainClaim } from "../../services/x402Verifier";
import { resolveX402Network, usdToAtomic } from "../../services/x402Networks";
import { executePlatformCommand } from "../../services/platformCommandRegistry";
import "../../services/platformDomainCommands";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "mcps/scanner/workerScannerHandler",
});

const MCP_ACCEPT = "application/json, text/event-stream";

export type ScannerPaymentVerification =
  | { valid: true; payer: string; txHash?: string }
  | { valid: false; reason: string; retryable?: boolean };

export interface WorkerScannerDispatchInput {
  request: Request;
  env: Env;
  callerLogin?: string;
  executionWaiter?: (promise: Promise<unknown>) => void;
  verifyPayment?: (
    paymentSignature: string,
    params: {
      priceUsd: number;
      recipient: string;
      network: string;
      facilitator: string;
      resource: string;
    },
  ) => Promise<ScannerPaymentVerification>;
}

function getScannerReceiptSecret(env: Env): string {
  const rec = env as unknown as Record<string, string | undefined>;
  const configured =
    rec.MCP_RECEIPT_SECRET?.trim() ||
    rec.DID_ATTESTATION_KEY?.trim() ||
    rec.SESSION_SECRET?.trim();
  if (configured) return configured;
  return "";
}

function buildX402ChallengeHeader(params: {
  priceUsd: number;
  recipient: string;
  network: string;
  resource: string;
  facilitator: string;
}): string {
  const net = resolveX402Network(params.network);
  const maxAmountRequired = net
    ? usdToAtomic(params.priceUsd, net.usdcDecimals).toString()
    : String(Math.round(params.priceUsd * 1_000_000));
  const payload = {
    x402Version: 1,
    accepts: [
      {
        scheme: "exact",
        network: params.network,
        maxAmountRequired,
        resource: params.resource,
        description: `Options screener ($${params.priceUsd.toFixed(2)} USDC via Cloudflare Wallets)`,
        mimeType: "application/json",
        payTo: params.recipient,
        asset: net?.usdc ?? "",
        facilitator: params.facilitator,
      },
    ],
  };
  return btoa(JSON.stringify(payload));
}

async function defaultVerifyScannerPayment(
  paymentSignature: string,
  params: {
    priceUsd: number;
    recipient: string;
    network: string;
    facilitator: string;
    resource: string;
  },
): Promise<ScannerPaymentVerification> {
  let decoded: Record<string, unknown> | null = null;
  try {
    decoded = JSON.parse(paymentSignature) as Record<string, unknown>;
  } catch {
    try {
      decoded = JSON.parse(atob(paymentSignature)) as Record<string, unknown>;
    } catch {
      decoded = null;
    }
  }

  if (
    decoded &&
    typeof decoded.txHash === "string" &&
    typeof decoded.payer === "string" &&
    typeof decoded.signature === "string"
  ) {
    const res = await verifyOnChainClaim({
      proof: decoded as unknown as X402PaymentProof,
      resource: params.resource,
      amountUSD: params.priceUsd,
      recipient: params.recipient,
      network: params.network,
    });
    if (!res.ok) {
      return { valid: false, reason: res.reason, retryable: res.retryable };
    }
    return { valid: true, payer: res.payer, txHash: res.txHash };
  }

  // Facilitator-backed x402 verification
  if (!params.facilitator) {
    return { valid: false, reason: "x402 facilitator URL is not configured." };
  }
  try {
    const resp = await fetch(`${params.facilitator.replace(/\/+$/, "")}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        x402Version: 1,
        paymentHeader: paymentSignature,
        paymentRequirements: {
          scheme: "exact",
          network: params.network,
          payTo: params.recipient,
          resource: params.resource,
        },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) {
      return {
        valid: false,
        reason: `x402 facilitator verification returned HTTP ${resp.status}.`,
      };
    }
    const body = (await resp.json().catch(() => null)) as {
      isValid?: boolean;
      payer?: string;
      invalidReason?: string;
    } | null;
    if (!body?.isValid) {
      return {
        valid: false,
        reason: body?.invalidReason || "x402 payment signature was rejected.",
      };
    }
    return { valid: true, payer: body.payer || "x402_payer" };
  } catch (err) {
    return {
      valid: false,
      retryable: true,
      reason: `x402 facilitator unavailable: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function extractReceiptToken(
  argToken: string | undefined,
  request: Request,
): string | undefined {
  if (argToken?.trim()) return argToken.trim();
  const headerReceipt = request.headers.get("x-scanner-receipt")?.trim();
  if (headerReceipt) return headerReceipt;
  const auth = request.headers.get("authorization")?.trim();
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token && !token.startsWith("cfk_")) return token;
  }
  return undefined;
}

async function selectScannerJobScope(
  store: D1McpStore | null,
  env: Env,
  request: Request,
  argReceiptToken: string | undefined,
  callerLogin: string | undefined,
): Promise<
  | { kind: "receipt"; store: D1McpStore; receiptHash: string }
  | { kind: "owner"; store: D1McpStore; ownerLogin: string }
> {
  if (!store) {
    throw new Error("Scanner job store is unavailable: AGENT_DB is not bound.");
  }
  const token = extractReceiptToken(argReceiptToken, request);
  if (token) {
    const verification = await verifyScannerReceiptToken(
      token,
      getScannerReceiptSecret(env),
    );
    if (!verification.valid) {
      throw new Error(
        `[FAILURE_MCP_SCANNER_RECEIPT_REQUIRED] Invalid scanner receiptToken (${verification.reason}).`,
      );
    }
    return { kind: "receipt", store, receiptHash: verification.receiptHash };
  }
  if (callerLogin?.trim()) {
    return { kind: "owner", store, ownerLogin: callerLogin.trim() };
  }
  throw new Error(
    "[FAILURE_MCP_SCANNER_RECEIPT_REQUIRED] A valid receiptToken or authenticated session/API key is required.",
  );
}

function recordScannerAuditBestEffort(
  env: Env,
  ownerLogin: string,
  payload: Record<string, unknown>,
  executionWaiter?: (promise: Promise<unknown>) => void,
): void {
  const work = (async () => {
    try {
      const port = await auditEventPort(env as unknown as { AGENT_DB?: unknown });
      if (!port) return;
      await port.create({
        id: crypto.randomUUID(),
        sessionId: ownerLogin,
        type: "CF_WALLET_SCANNER_PAID",
        agent: "payments",
        payload,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      structuredLog.warn("worker_scanner.audit_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  })();
  if (executionWaiter) {
    executionWaiter(work);
  }
}

export async function handleWorkerScannerMcpRequest(
  input: WorkerScannerDispatchInput,
): Promise<Response> {
  const { request, env, callerLogin, executionWaiter, verifyPayment } = input;
  const cfg = resolveEnvironmentConfig(env);
  const priceUsd = cfg.workerSettings.mcp.scannerPriceUsd;
  const walletCfg = cfg.workerSettings.wallet;
  const recipient =
    env.CF_WALLET_RECIPIENT ?? "0x0000000000000000000000000000000000000000";

  if (request.method === "GET") {
    return Response.json({
      server: {
        name: "cfagent-options-scanner",
        version: "1.0.0",
        paymentProtocol: "x402 (Cloudflare Wallets)",
        pricePerCall: `$${priceUsd.toFixed(2)} USDC`,
        network: walletCfg.network,
        recipient: env.CF_WALLET_RECIPIENT ?? "(not configured - set CF_WALLET_RECIPIENT)",
      },
      tools: [
        "screen_options",
        "scanner_status",
        "get_scan_job",
        "list_scan_jobs",
      ],
      endpoints: {
        jsonrpc: "/mcp/scanner",
        protocol: "MCP JSON-RPC 2.0",
      },
    });
  }

  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  // Peek JSON-RPC body for x402 pre-gate on `screen_options` so unpaid
  // requests return HTTP 402 + `PAYMENT-REQUIRED` header cleanly.
  let parsedBody: { id?: unknown; method?: unknown; params?: { name?: unknown } } | null = null;
  try {
    parsedBody = (await request.clone().json()) as {
      id?: unknown;
      method?: unknown;
      params?: { name?: unknown };
    };
  } catch {
    parsedBody = null;
  }

  const isScreenOptionsCall =
    parsedBody?.method === "tools/call" &&
    parsedBody?.params?.name === "screen_options";

  let verifiedPayer = callerLogin?.trim() || "x402_payer";

  if (isScreenOptionsCall) {
    const paymentSig = request.headers.get("PAYMENT-SIGNATURE")?.trim();
    if (!paymentSig) {
      const challengeHeader = buildX402ChallengeHeader({
        priceUsd,
        recipient,
        network: walletCfg.network,
        resource: "/mcp/scanner",
        facilitator: walletCfg.facilitator,
      });
      return Response.json(
        {
          jsonrpc: "2.0",
          id: parsedBody?.id ?? null,
          error: {
            code: -32000,
            message: `Payment Required: screen_options costs $${priceUsd.toFixed(2)} USDC via x402.`,
          },
        },
        {
          status: 402,
          headers: {
            "PAYMENT-REQUIRED": challengeHeader,
          },
        },
      );
    }

    const verifier = verifyPayment ?? defaultVerifyScannerPayment;
    const verification = await verifier(paymentSig, {
      priceUsd,
      recipient,
      network: walletCfg.network,
      facilitator: walletCfg.facilitator,
      resource: "/mcp/scanner",
    });
    if (!verification.valid) {
      const challengeHeader = buildX402ChallengeHeader({
        priceUsd,
        recipient,
        network: walletCfg.network,
        resource: "/mcp/scanner",
        facilitator: walletCfg.facilitator,
      });
      return Response.json(
        {
          jsonrpc: "2.0",
          id: parsedBody?.id ?? null,
          error: {
            code: -32000,
            message: `Payment Verification Failed: ${verification.reason}`,
          },
        },
        {
          status: 402,
          headers: {
            "PAYMENT-REQUIRED": challengeHeader,
          },
        },
      );
    }
    verifiedPayer = verification.payer || verifiedPayer;
  }

  const store = env.AGENT_DB ? createD1McpStore(env.AGENT_DB) : null;
  const server = new McpServer({
    name: "cfagent-options-scanner",
    version: "1.0.0",
  });

  server.tool(
    "screen_options",
    "Institutional options screener with Delta, Gamma, Theta, IV percentile, " +
      "volume, and open-interest flow analysis. " +
      `$${priceUsd.toFixed(2)} USDC per call via Cloudflare Wallets (x402).`,
    {
      underlying: z
        .string()
        .optional()
        .describe("Optional underlying ticker; omit to dynamically discover current U.S. stock listings"),
      maxUnderlyings: optionScreenerFilterFields.maxUnderlyings.describe("Maximum underlying symbols for a broad scan"),
      contractType: optionScreenerFilterFields.contractType.describe("Option contract type; omitted screens calls and puts"),
      minDelta: optionScreenerFilterFields.minDelta.unwrap().min(0).max(1).optional().describe("Minimum absolute delta"),
      maxDelta: optionScreenerFilterFields.maxDelta.unwrap().min(0).max(1).optional().describe("Maximum absolute delta"),
      minOpenInterest: optionScreenerFilterFields.minOpenInterest.describe("Minimum open interest"),
      maxDTE: optionScreenerFilterFields.maxDte.describe("Maximum days-to-expiry"),
      minDTE: optionScreenerFilterFields.minDte.describe("Minimum days-to-expiry"),
      minVolume: optionScreenerFilterFields.minVolume.describe("Minimum daily contract volume"),
      maxSpreadPct: optionScreenerFilterFields.maxSpreadPct.describe("Maximum bid/ask spread as percent of midpoint"),
      maxQuoteAgeSeconds: optionScreenerFilterFields.maxQuoteAgeSeconds.describe("Quote-age freshness reference; stale rows remain labeled, not excluded"),
      limit: optionScreenerFilterFields.limit.describe("Maximum contracts to return"),
    },
    { readOnlyHint: true, title: "Options Screener (Pay-Per-Use via Cloudflare Wallets)" },
    async (args) => {
      if (!store) {
        throw new Error("Scanner job store is unavailable: AGENT_DB is not bound.");
      }
      const receiptSecret = getScannerReceiptSecret(env);
      if (!receiptSecret) {
        throw new Error("Scanner receipt signing secret is not configured.");
      }
      const jobId = newAsyncJobId();
      const receipt = await mintScannerReceiptToken({
        secret: receiptSecret,
        jobId,
        payer: verifiedPayer,
      });
      const scanInput = {
        underlyingSymbols: args.underlying ? [args.underlying.toUpperCase().trim()] : undefined,
        maxUnderlyings: args.maxUnderlyings,
        contractType: args.contractType,
        minDelta: args.minDelta,
        maxDelta: args.maxDelta,
        minDte: args.minDTE,
        maxDte: args.maxDTE,
        minOpenInterest: args.minOpenInterest,
        minVolume: args.minVolume,
        maxSpreadPct: args.maxSpreadPct,
        maxQuoteAgeSeconds: args.maxQuoteAgeSeconds,
        limit: args.limit,
      };
      await store.submitJob({
        id: jobId,
        ownerLogin: verifiedPayer,
        receiptHash: receipt.receiptHash,
        capability: "options.screen",
        toolName: "screen_options",
        payload: scanInput,
      });

      const normalizedUnderlying = args.underlying?.toUpperCase().trim() || "all_exchange_listings";
      const runWork = (async () => {
        await store.markRunning(jobId);
        try {
          const result = await executePlatformCommand(
            "run_options_strategy_screen",
            scanInput,
            {
              env,
              orm: undefined,
              sessionId: verifiedPayer,
              actingLogin: () => verifiedPayer,
              asyncJobId: jobId,
              audit: (type, agent, payload) => {
                recordScannerAuditBestEffort(env, verifiedPayer, { type, agent, ...payload }, executionWaiter);
              },
            },
          );
          await store.completeJob(jobId, result);
        } catch (err) {
          await store.failJob(
            jobId,
            err instanceof Error ? err.message : String(err),
          );
        }
      })();
      if (executionWaiter) {
        executionWaiter(runWork);
      }

      recordScannerAuditBestEffort(
        env,
        verifiedPayer,
        {
          eventId: crypto.randomUUID(),
          source: "cf_wallet_scanner",
          underlying: normalizedUnderlying,
          jobId,
          pricePaid: priceUsd,
          protocol: "x402",
          proposerDid: AGENT_DIDS.PAYMENTS,
        },
        executionWaiter,
      );

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                pricePaid: `$${priceUsd.toFixed(2)} USDC`,
                paymentProtocol: "x402 / Cloudflare Wallets",
                network: walletCfg.network,
                proposerDid: AGENT_DIDS.PAYMENTS,
                underlying: normalizedUnderlying,
                jobId,
                status: "queued",
                statusTool: "get_scan_job",
                receiptToken: receipt.token,
                expiresAtMs: receipt.expiresAtMs,
                message:
                  "Payment was accepted and the scan is running asynchronously. Retrieve the result with get_scan_job using your receiptToken.",
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    "scanner_status",
    "Check options scanner availability, pricing, and wallet config.",
    {},
    async () => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              status: "available",
              tool: "screen_options",
              pricePerCall: `$${priceUsd.toFixed(2)} USDC`,
              paymentProtocol: "x402 (Cloudflare Wallets)",
              network: walletCfg.network,
              recipient: env.CF_WALLET_RECIPIENT ?? "(not configured - set CF_WALLET_RECIPIENT)",
              underlyingDiscovery:
                "Dynamic current U.S. exchange stock listings; specify an explicit maximum for broad scans.",
              supportedContractTypes: ["CALL", "PUT", "BOTH"],
              agentDid: AGENT_DIDS.PAYMENTS,
              docs: "https://developers.cloudflare.com/agents/tools/payments/x402/charge-for-mcp-tools/",
            },
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.tool(
    "get_scan_job",
    "Get the status or completed result of a paid asynchronous options scan.",
    {
      jobId: z
        .string()
        .refine(
          (v) => {
            const body = v.startsWith("job:") ? v.slice("job:".length) : v;
            return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body);
          },
          { message: "jobId must be a UUID or a job:<uuid> id" },
        )
        .describe("Job ID returned by screen_options"),
      receiptToken: z
        .string()
        .optional()
        .describe("HMAC-SHA256 scanner receipt token returned by screen_options"),
    },
    async ({ jobId, receiptToken }) => {
      const scope = await selectScannerJobScope(
        store,
        env,
        request,
        receiptToken,
        callerLogin,
      );
      const job =
        scope.kind === "receipt"
          ? await scope.store.getJobByReceiptHash(jobId, scope.receiptHash)
          : await scope.store.getJobForOwner(jobId, scope.ownerLogin);
      if (!job) {
        throw new Error(`Scan job '${jobId}' not found for this receipt or account.`);
      }
      return {
        content: [{ type: "text" as const, text: JSON.stringify(job, null, 2) }],
      };
    },
  );

  server.tool(
    "list_scan_jobs",
    "List recent paid options scans scoped to your receipt token or authenticated account.",
    {
      receiptToken: z
        .string()
        .optional()
        .describe("HMAC-SHA256 scanner receipt token returned by screen_options"),
    },
    async ({ receiptToken }) => {
      const scope = await selectScannerJobScope(
        store,
        env,
        request,
        receiptToken,
        callerLogin,
      );
      const jobs =
        scope.kind === "receipt"
          ? await scope.store.listJobsByReceiptHash(scope.receiptHash)
          : await scope.store.listJobsForOwner(scope.ownerLogin);
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: jobs.length, jobs }, null, 2),
          },
        ],
      };
    },
  );

  const accept = request.headers.get("Accept") ?? "";
  let effectiveRequest = request;
  if (!accept.includes("application/json") || !accept.includes("text/event-stream")) {
    const headers = new Headers(request.headers);
    headers.set("Accept", MCP_ACCEPT);
    effectiveRequest = new Request(request, { headers });
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(effectiveRequest);
  } finally {
    await server.close().catch(() => {});
  }
}
