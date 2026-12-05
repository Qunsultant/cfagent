/**
 * Issue #7146 (Gap 3) — the shared read-only coverage probe for a
 * no-email stock screen run: would the gate cover this run without
 * minting a checkout? This is the ONE probe the UI seam
 * (paidStockScreenSeam) and the mesh door (meshScreenDoor) both
 * use — it was extracted verbatim from the seam so the two
 * surfaces cannot drift apart (the door previously had no probe
 * at all, so a covered-free Copilot request dead-ended on
 * checkout_email_required while the same request succeeded
 * through the UI).
 *
 * Wiring mirrors the payment workflow's gate wiring (best-effort:
 * an adapter that cannot be ensured reads as absent, so the probe
 * reports that branch unavailable and the caller demands the
 * email — a wiring failure never grants a free run and never
 * fails the run). Checkout ports are NOT wired: the probe never
 * mints, so checkout is null. The probe is read-only: the
 * workflow's own check() remains the single consuming decision.
 */
import type { Env } from "../types";
import type { CommercialAccount } from "./cfpayMonetization";
import type { CoverageProbeResult } from "./nativeMonetization";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/paidScreenCoverageProbe",
});

/**
 * Issue #2373 (S1b, gate-before-email) — the read-only coverage
 * probe for a no-email run: would the gate cover this run
 * without minting a checkout? Wires the probe's stores the same
 * way the payment workflow wires the gate's (best-effort, like
 * the workflow: an adapter that cannot be ensured reads as
 * absent, so the probe reports that branch unavailable and the
 * seam demands the email — a wiring failure never grants a
 * free run and never fails the run). Checkout ports are NOT
 * wired: the probe never mints, so checkout is null.
 */
export async function probePaidScreenCoverage(
  env: Env,
  account: CommercialAccount,
): Promise<CoverageProbeResult> {
  const { NativeMonetizationGate } = await import("./nativeMonetization");
  const { createPriceCatalogueAdapter, ensurePriceCatalogueSchema } =
    await import("../data/createPriceCataloguePorts");
  const { createFreeRunCounterAdapter, ensureFreeRunCounterSchema } =
    await import("../data/createFreeRunCounterPorts");
  const { createApprovedFreeQuotaAdapter } = await import("../data/createApprovedFreeQuotaPorts");
  const { createRunsPackAdapters, ensureRunsPackSchema } = await import("../data/createRunsPackPorts");
  const { createReferralCodeAdapters, ensureReferralCodeSchema } =
    await import("../data/createReferralCodePorts");
  const dbEnv = env as { AGENT_DB?: unknown };
  let priceCatalogue: ReturnType<typeof createPriceCatalogueAdapter> = null;
  try {
    priceCatalogue = createPriceCatalogueAdapter(dbEnv);
    if (priceCatalogue) await ensurePriceCatalogueSchema(priceCatalogue.db);
  } catch (err) {
    structuredLog.warn("paidScreenCoverageProbe.probe_price_catalogue_unavailable", {
      message: "[paid-screen-coverage-probe] Price catalogue unavailable for coverage probe; priced branches read as unavailable.",
      error: err instanceof Error ? err.message : String(err),
    });
    priceCatalogue = null;
  }
  let freeRunCounter: ReturnType<typeof createFreeRunCounterAdapter> = null;
  try {
    const counter = createFreeRunCounterAdapter(dbEnv);
    if (counter) {
      await ensureFreeRunCounterSchema(counter.db);
      freeRunCounter = counter;
    }
  } catch (err) {
    structuredLog.warn("paidScreenCoverageProbe.probe_free_run_counter_unavailable", {
      message: "[paid-screen-coverage-probe] Free-run counter unavailable for coverage probe; allowance reads as unavailable.",
      error: err instanceof Error ? err.message : String(err),
    });
    freeRunCounter = null;
  }
  let approvedFreeQuota: ReturnType<typeof createApprovedFreeQuotaAdapter> = null;
  try {
    const quota = createApprovedFreeQuotaAdapter(dbEnv);
    if (quota) {
      await quota.ensureSchema();
      approvedFreeQuota = quota;
    }
  } catch (err) {
    structuredLog.warn("paidScreenCoverageProbe.probe_approved_free_quota_unavailable", {
      message: "[paid-screen-coverage-probe] Approved-free quota unavailable for coverage probe; grant quota reads as unavailable.",
      error: err instanceof Error ? err.message : String(err),
    });
    approvedFreeQuota = null;
  }
  let runsPackBalance: import("../data/runsPackPorts").RunsPackBalancePort | null = null;
  try {
    const packs = createRunsPackAdapters(dbEnv);
    if (packs) {
      await ensureRunsPackSchema(packs.balance.db);
      runsPackBalance = packs.balance;
    }
  } catch (err) {
    structuredLog.warn("paidScreenCoverageProbe.probe_runs_pack_unavailable", {
      message: "[paid-screen-coverage-probe] Runs-pack balance unavailable for coverage probe; pack reads as empty.",
      error: err instanceof Error ? err.message : String(err),
    });
    runsPackBalance = null;
  }
  let codeRunsBalance: import("../data/referralCodePorts").CodeRunsBalancePort | null = null;
  try {
    const codes = createReferralCodeAdapters(dbEnv);
    if (codes) {
      await ensureReferralCodeSchema(codes.rules.db);
      codeRunsBalance = codes.balances;
    }
  } catch (err) {
    structuredLog.warn("paidScreenCoverageProbe.probe_code_runs_unavailable", {
      message: "[paid-screen-coverage-probe] Code-runs balance unavailable for coverage probe; code balance reads as empty.",
      error: err instanceof Error ? err.message : String(err),
    });
    codeRunsBalance = null;
  }
  const gate = new NativeMonetizationGate({
    monetizationEnabled: true,
    priceCatalogue,
    freeRunCounter,
    approvedFreeQuota,
    runsPackBalance,
    codeRunsBalance,
    checkout: null,
  });
  return gate.probeCoverage({ account, family: "stock", tenantId: account.tenantId, nowMs: Date.now() });
}
