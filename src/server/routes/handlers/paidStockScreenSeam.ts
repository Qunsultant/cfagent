/**
 * Issue #2373 (Slice A) — the ONE paid-seam body for the manual
 * REST stock screens, shared by /etrade/screen (etradeBroker.ts)
 * and /screener/screen + siblings (marketDataResearch.ts).
 *
 * The handlers own request parsing (including the checkout-email
 * strip below) and their route conditions; this module owns the
 * flag check, the provider-mismatch refusal, the gate-before-
 * email decision, the payment-workflow submission, the audit,
 * and the payment_started response. It mirrors the goal route's
 * paid branch in screenerResearch.ts: the payment workflow
 * gate-checks (coverage first, including the #2547
 * price-approval state), consumes coverage, and starts the
 * screener itself when covered or paid — this seam never starts
 * a screener, and a payment-workflow start failure answers 503
 * with no run started. The synchronous direct path cannot carry
 * a payment workflow, so when the workflow path is inactive (no
 * async flag) the run is refused with 402 instead of silently
 * running free — the goal route's exact condition shape and
 * error code. No catalogue price is read here: the workflow
 * gate checks prices internally.
 *
 * Issue #2373 (S1b, gate-before-email) — the order is the fix:
 * the gate decides coverage FIRST, before any checkout email is
 * demanded. A covered run (free-run allowance, approved grant,
 * ...) starts with NO email; a run refused at the approved-free
 * quota cap answers the gate's 402 directly, also with no email
 * demanded; only when the gate says payment is actually needed
 * is a checkout email demanded (400, code
 * checkout_email_required), then the payment workflow. The
 * coverage probe is read-only — the workflow's own check()
 * remains the single consuming decision, so a probe/workflow
 * race can only resolve to refusal or checkout, never to an
 * uncounted run. The provider check (F9) runs before the gate:
 * the route's implied provider must match the tenant's stored
 * data-provider selection, or the run is refused with a coded
 * 409 and no fallback provider is used.
 *
 * Returns null when monetization is OFF: the caller then
 * proceeds with its broker-or-sync path, unchanged. Any other
 * return is the seam's response and the caller returns it
 * directly, before the async/sync fork. The `listings` branch
 * in etradeBroker.ts returns before spec building, so it never
 * reaches this seam (listings is not a screen run: audit-only,
 * persists nothing).
 */

import type { TradingMode } from "../../../config/modeSwitch";
import { paymentWorkflowBinding } from "../../../config/envBindings";
import type { Env } from "../../../types";
import type { StockScreenRunSpec } from "../../../workflows/stockScreenRunSpec";

import { createStructuredLogger } from "../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../observability/createObservabilityPorts";
import { withProvenanceTuple } from "../../../observability/provenanceTuple";
import { probePaidScreenCoverage } from "../../../services/paidScreenCoverageProbe";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "server/routes/handlers/paidStockScreenSeam",
});

/**
 * The checkout contact for the paid path only. POST bodies carry
 * it as `email`; it is stripped here — like `async` — so the
 * strict stock-screen schema never sees it. GET reads it from
 * the query. Issue #2373 (S1b, gate-before-email): it is
 * demanded only when the gate says payment is actually needed —
 * a covered run carries none, and the seam starts it with an
 * empty email. Ignored when monetization is OFF. Callers read
 * it BEFORE building the spec.
 */
export function extractCheckoutEmail(
  method: string,
  filters: Record<string, unknown>,
  query: URLSearchParams,
): string {
  const email =
    method === "POST"
      ? typeof filters.email === "string"
        ? filters.email.trim()
        : ""
      : (query.get("email") ?? "").trim();
  if (method === "POST") delete filters.email;
  return email;
}

export interface PaidStockScreenSeamArgs {
  env: Env;
  /** Session-verified login (x-user-login); client tenant ids are never read. */
  userLogin: string;
  checkoutEmail: string;
  spec: StockScreenRunSpec;
  /**
   * Issue #4431 (S5/N3): the ROUTE's implied provider — "etrade"
   * for /etrade/screen, "yahoo" for /screener/screen. It is
   * NOT the run's provider: since #4431 the spec carries the
   * tenant-resolved provider, so the seam can no longer derive
   * the route's provider from spec.provider (that derivation
   * made the F9 route-vs-selection check vacuous — the spec
   * always equals the stored selection). The route passes its
   * own provider explicitly; the check below compares it
   * against the stored selection exactly as F9 did.
   */
  routeProvider: "etrade" | "yahoo";
  /** E*TRADE passes its requested env; market-data passes none (broker parity). */
  environment?: TradingMode;
  /** E*TRADE passes its settings reader; market-data passes none (broker parity). */
  readSettingRaw?: (key: string) => string | null | Promise<string | null>;
  auditType:
    "etrade.screen_payment_started" | "market_data.screener.payment_started";
  auditAgent: "trading" | "research";
  audit: (
    type:
      "etrade.screen_payment_started" | "market_data.screener.payment_started",
    agent: "trading" | "research",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * Run the paid seam for one validated manual stock spec, or
 * return null when monetization is OFF (caller proceeds).
 */
export async function submitPaidStockScreenOrNull(
  args: PaidStockScreenSeamArgs,
): Promise<Response | null> {
  const monetizationOn = await (
    await import("../../../features/createFeatureFlagPort")
  )
    .createFeatureFlagPort(args.env)
    .isEnabled("monetization");
  if (!monetizationOn) return null;
  if (!args.spec.asyncRequested) {
    return Response.json(
      {
        error: "monetization_enabled_workflow_required",
        code: "monetization_enabled_workflow_required",
        detail:
          "Monetization is on: stock screens must go through the payment workflow via async workflow submission (async: true) or the paid submission route.",
      },
      { status: 402 },
    );
  }
  // Issue #2373 (S1b, gate-before-email) — the checkout email is
  // NOT checked here any more. The gate decides coverage first
  // (below); the email is demanded only when the gate says
  // payment is actually needed.
  try {
    const { createCommercialAdapter, ensureCommercialSchema } =
      await import("../../../data/createCommercialPorts");
    const { createSubscriptionAdapter, ensureSubscriptionSchema } =
      await import("../../../data/createSubscriptionPorts");
    const { submitPaidScreen } =
      await import("../../../services/paidScreenSubmission");
    const { buildStockScreenWorkflowCommand } =
      await import("../../../workflows/screenExecutionBroker");
    const { workflowTenantId } =
      await import("../../../workflows/screenerWorkflowRoutes");
    const {
      resolveTenantDataProviderSelection,
      resolveTenantBrokerSelection,
      providerMismatchResponse,
    } = await import("../../../services/tenantProviders");
    // Issue #4431 (S5/N3): the route's provider arrives explicitly
    // (args.routeProvider) — the spec now carries the
    // tenant-resolved provider, so deriving the route's provider
    // from spec.provider would make the F9 check vacuous.
    const impliedProvider = args.routeProvider;
    let selectedProvider: Awaited<
      ReturnType<typeof resolveTenantDataProviderSelection>
    > = null;
    // Holder object: assignment happens inside the submit closure, so
    // a plain let narrows to null at the read site (tsc never).
    const paidCommandHolder: {
      current: ReturnType<typeof buildStockScreenWorkflowCommand> | null;
    } = { current: null };
    let storedBroker: Awaited<ReturnType<typeof resolveTenantBrokerSelection>> =
      null;
    // The ONE submitPaidScreen door owns stores → provider check →
    // account → gate-before-email probe → command → start; this
    // adapter supplies composition, audit, and response shaping.
    const outcome = await submitPaidScreen({
      family: "stock",
      trigger: "manual",
      userId: args.userLogin,
      tenant: {
        kind: "account",
        env: args.env,
        onEnvDefaultFallback: (tenantId) =>
          args.audit(args.auditType, args.auditAgent, {
            tenantId,
            userId: args.userLogin,
            reason: "no stored account row; env-default tenant",
          }),
      },
      pricing: { kind: "none" },
      budgetCheck: { kind: "none" },
      // Issue #2373 (S1b, gate-before-email): the gate decides
      // coverage BEFORE any checkout email is demanded, and only
      // for a run that carries none. The probe is read-only: the
      // workflow's own check() remains the consuming decision.
      emailPolicy: {
        kind: "gate_before_email",
        email: args.checkoutEmail,
        missingMessage:
          "email (checkout contact) is required when monetization is on.",
        probeCoverage: (account) => probePaidScreenCoverage(args.env, account),
      },
      routing: { kind: "manual" },
      stores: async () => {
        const commercial = createCommercialAdapter(
          args.env as { AGENT_DB?: unknown },
        );
        const subscriptions = createSubscriptionAdapter(
          args.env as { AGENT_DB?: unknown },
        );
        if (!commercial || !subscriptions) return null;
        await ensureCommercialSchema(commercial.db);
        await ensureSubscriptionSchema(subscriptions.db);
        return { commercial, subscriptions };
      },
      storesUnavailable: (email) =>
        // Coverage is unprovable without the stores, so a no-email
        // run is refused with the contact 400 — exactly today's
        // behaviour — and an email run keeps today's 503.
        !email
          ? {
              code: "checkout_email_required",
              message:
                "email (checkout contact) is required when monetization is on.",
              status: 400,
            }
          : {
              code: "commercial_store_unavailable",
              message:
                "Commercial account store is unavailable; no run started.",
              status: 503,
            },
      // Issue #2373 (S1b, F9) — the provider check runs BEFORE the
      // gate: the route's implied provider must match the tenant's
      // stored data-provider selection, or the run is refused with
      // a coded 409 and no fallback provider is used. An
      // unconfigured tenant (no selection stored) passes.
      beforeAccount: async () => {
        selectedProvider = await resolveTenantDataProviderSelection(args.env);
        if (selectedProvider === null || selectedProvider === impliedProvider) {
          return null;
        }
        args.audit(
          args.auditType,
          args.auditAgent,
          withProvenanceTuple(
            {
              principalKind: "session",
              status: 409,
              reason: "provider_mismatch",
              impliedProvider,
              selectedProvider,
              universe: args.spec.universe,
            },
            "denial",
            {
              tenantId: workflowTenantId(args.env),
              userId: args.userLogin,
              providerId: impliedProvider,
              brokerId: selectedProvider,
              channel: "api",
            },
          ),
        );
        return {
          code: "provider_mismatch",
          message: "",
          status: 409,
          adapterPayload: providerMismatchResponse(
            impliedProvider,
            selectedProvider,
          ),
        };
      },
      buildCommand: async ({ tenantId }) => {
        // The command is the broker's one command (same inputs the
        // broker would pass: requested env + portfolio flag for
        // E*TRADE, neither for market-data); its jobId is the run
        // request id. Issue #4431: the command carries the spec's
        // tenant-resolved provider — for a configured tenant it
        // equals the route provider (the check above proved it);
        // for an unconfigured tenant it is the effective default
        // (alpaca), NOT the route provider. The stored broker rides
        // as provenance only when one is stored.
        let portfolioContext: boolean | undefined;
        if (args.readSettingRaw) {
          const { isPortfolioContextEnabled } =
            await import("../../../services/screeningFlags");
          portfolioContext = await isPortfolioContextEnabled(
            args.readSettingRaw,
          );
        }
        storedBroker = await resolveTenantBrokerSelection(args.env);
        paidCommandHolder.current = buildStockScreenWorkflowCommand(args.spec, {
          userLogin: args.userLogin,
          tenantId,
          provider: args.spec.provider ?? impliedProvider,
          ...(storedBroker !== null ? { brokerId: storedBroker } : {}),
          ...(args.environment !== undefined
            ? { environment: args.environment }
            : {}),
          ...(portfolioContext !== undefined ? { portfolioContext } : {}),
        });
        return paidCommandHolder.current;
      },
      paymentBinding: paymentWorkflowBinding(args.env) as
        | import("../../../services/paymentWorkflowSubmission").PaymentWorkflowBinding
        | undefined,
      awaitOutcome: { kind: "none" },
    });
    if (outcome.kind === "refused") {
      if (outcome.adapterPayload instanceof Response) {
        return outcome.adapterPayload;
      }
      if (outcome.probe?.refusedAtLimit) {
        args.audit(
          args.auditType,
          args.auditAgent,
          withProvenanceTuple(
            {
              principalKind: "session",
              status: 402,
              code: outcome.probe.outcomeCode,
              reason: outcome.probe.reason,
              universe: args.spec.universe,
            },
            "denial",
            {
              tenantId: workflowTenantId(args.env),
              userId: args.userLogin,
              providerId: impliedProvider,
              brokerId: selectedProvider ?? "none",
              channel: "api",
            },
          ),
        );
        return Response.json(
          {
            error: outcome.probe.reason,
            code: outcome.probe.outcomeCode,
            status: "approved_free_quota_exhausted",
            ...(outcome.probe.nextStep !== undefined
              ? { nextStep: outcome.probe.nextStep }
              : {}),
          },
          { status: 402 },
        );
      }
      return Response.json(
        { error: outcome.message, code: outcome.code },
        { status: outcome.status ?? 503 },
      );
    }
    const startedCommand = paidCommandHolder.current;
    if (outcome.kind !== "started" || !startedCommand) {
      // Issue #8711: a non-started outcome is a workflow-start
      // failure, not a quota-counter failure — never mislabel it.
      return Response.json(
        {
          error: `Payment workflow could not start; no screener started. Outcome: ${outcome.kind}.`,
          code: "FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE",
          detail: `submitPaidScreen outcome ${outcome.kind} without a started command`,
          retryable: true,
        },
        { status: 503 },
      );
    }
    args.audit(
      args.auditType,
      args.auditAgent,
      withProvenanceTuple(
        {
          principalKind: "session",
          jobId: startedCommand.jobId,
          trigger: "manual",
          workflowId: outcome.workflowId,
          universe: args.spec.universe,
        },
        "run",
        {
          tenantId: workflowTenantId(args.env),
          userId: args.userLogin,
          providerId: impliedProvider,
          brokerId: storedBroker ?? "none",
          channel: "api",
        },
      ),
    );
    return Response.json(
      {
        runRequestId: startedCommand.jobId,
        workflowId: outcome.workflowId,
        status: "payment_started",
      },
      { status: 202 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/Tenant mismatch/.test(message)) {
      const { TENANT_MISMATCH_HTTP_STATUS } =
        await import("../../../services/paidScreenSubmission");
      return Response.json(
        { error: message, code: "FAILURE_COMMERCIAL_FORBIDDEN" },
        { status: TENANT_MISMATCH_HTTP_STATUS },
      );
    }
    structuredLog.warn("paidStockScreenSeam.paid_start_failed", {
      message: `[paid-stock-screen-seam] Paid start failed: ${message}`,
      error: message,
    });
    // Issue #8711: the quota code names only a quota-counter
    // failure; every other start failure carries its exact cause
    // under the payment-workflow code (the catch-all quota label
    // hid the real cause from the owner, #8564 class).
    const quotaUnavailable = /quota unavailable/i.test(message);
    return Response.json(
      {
        error: `Payment workflow could not start; no screener started. Cause: ${message}`,
        code: quotaUnavailable
          ? "FAILURE_SCREENER_QUOTA_UNAVAILABLE"
          : "FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE",
        detail: message,
        retryable: true,
      },
      { status: 503 },
    );
  }
}
