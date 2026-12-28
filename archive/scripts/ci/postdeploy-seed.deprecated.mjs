#!/usr/bin/env node
// @deprecated superseded-by: scripts/supraops/release/deploy/postdeploy-seed.mjs (#8758 slice 5)
// DEPRECATED/ARCHIVED (#8758 slice 5/5): superseded by scripts/ci/deploy/postdeploy-seed.mjs. No bridge; do not import or run.
/**
 * scripts/ci/postdeploy-seed.mjs — Issue #7523.
 *
 * Post-deploy seeding: after "Deploy Worker", trigger the one
 * SupraFlo seeding job on the just-deployed Worker (POST
 * /api/data-providers/seed) so the providers, capability routes,
 * and the 13 parameterized feed definitions are in D1 BEFORE
 * serving traffic. The seeding job is idempotent, so re-running a
 * deploy re-seeds the same rows; a failed seed FAILS the deploy
 * job — a deploy without its seeds serves the empty "No data
 * providers configured" / "Feeds list unavailable" state #7523
 * fixes, so a silent skip would re-introduce it.
 *
 * Auth follows the qa-smoke precedent (scripts/qa/qa-smoke.mjs):
 * a service token in `Authorization: Bearer <token>` — the Worker
 * resolves it through `resolveApiCaller` to the token's
 * provisioned service identity, and the seed route admits only
 * platform admins and tenant admins. The token comes from the
 * `SEED_TRIGGER_TOKEN` GitHub secret.
 *
 * Owner action (before the first deploy after this lands):
 * provision a service token for a platform-admin service identity
 * and set it as the `SEED_TRIGGER_TOKEN` GitHub secret. Until then
 * this step fails closed with that message — it never skips.
 *
 * Env:
 *   APP_BASE_URL        the deployed Worker's public base URL
 *                       (the same `APP_BASE_URL` GitHub secret the
 *                       Worker itself receives).
 *   SEED_TRIGGER_TOKEN  the service token (required).
 *   SEED_MAX_ATTEMPTS   optional, default 3.
 */
const base = (process.env.APP_BASE_URL ?? "").replace(/\/+$/, "");
const token = process.env.SEED_TRIGGER_TOKEN ?? "";
const maxAttempts = Math.max(1, Number.parseInt(process.env.SEED_MAX_ATTEMPTS ?? "3", 10) || 3);

if (!base) {
  console.error(
    "::error::postdeploy-seed: APP_BASE_URL is not set — the deployed Worker's public base URL is required.",
  );
  process.exit(1);
}
if (!token) {
  console.error(
    "::error::postdeploy-seed: SEED_TRIGGER_TOKEN is not set. Owner action: provision a service token for a platform-admin service identity and set it as the SEED_TRIGGER_TOKEN GitHub secret (see scripts/ci/postdeploy-seed.mjs). Seeding before serving traffic is required, so this step fails closed rather than skipping.",
  );
  process.exit(1);
}

const url = `${base}/api/data-providers/seed`;
let lastError = "";
for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
    const text = await response.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    if (response.ok && body && typeof body === "object") {
      const state = body.state;
      const descriptor = typeof body.descriptor === "string" ? body.descriptor : "";
      console.log(
        `postdeploy-seed: run ${String(body.runId ?? "?")} ${String(state)}${descriptor ? ` — ${descriptor}` : ""}`,
      );
      if (state === "completed") {
        process.exit(0);
      }
      lastError = `seed run ended in state "${String(state)}" (expected "completed")`;
    } else {
      lastError = `HTTP ${response.status}: ${text.slice(0, 300)}`;
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
  }
  if (attempt < maxAttempts) {
    const backoffMs = attempt * 15_000;
    console.log(
      `postdeploy-seed: attempt ${attempt} failed (${lastError}); retrying in ${backoffMs / 1000}s...`,
    );
    await new Promise((resolve) => setTimeout(resolve, backoffMs));
  }
}
console.error(
  `::error::postdeploy-seed: seeding failed after ${maxAttempts} attempt(s): ${lastError}`,
);
process.exit(1);
