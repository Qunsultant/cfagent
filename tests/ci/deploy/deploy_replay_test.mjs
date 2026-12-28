// Replay tests for scripts/supraops/release/deploy/ (#8758 slice 4): verdicts the
// embedded deploy.yml Bash produced, proven unchanged against the
// extracted modules + config/ci/deploy.json.
// Run: node tests/ci/deploy/deploy_replay_test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadDeployPolicy } from "../../../scripts/supraops/release/deploy/config.mjs";
import { evaluateEnvironment, GateError } from "../../../scripts/supraops/release/deploy/environment.mjs";
import { planSecrets, putSecret, syncGroup } from "../../../scripts/supraops/release/deploy/secrets.mjs";
import { computeTag } from "../../../scripts/supraops/release/deploy/release.mjs";
import {
  clientAssetFromIndex, deployWithRetry, isContainersForbiddenError,
  stampDeployVersion, stripContainersConfig,
} from "../../../scripts/supraops/release/deploy/worker.mjs";
import { LIVE_PROOF_SUITES, runLiveProof } from "../../../scripts/supraops/release/deploy/live-proof.mjs";

const policy = loadDeployPolicy();
const qualityGates = {
  ci: { runner: "ubuntu-24.04", timeoutsMinutes: { release: 15 },
    apiPageSizes: { workflowRuns: 40 },
    release: { deployEnabled: false, runtime: "docker-only", tagPrefix: "v0.1." } },
};
const SHA = "a".repeat(40);
const probe = { isAncestor: () => true, mainSha: () => SHA, greenCiRuns: () => 1 };
const base = { policy, qualityGates, environment: { environment: "PROD" },
  eventName: "workflow_run", releaseSha: SHA, probe };

// --- environment gate verdicts ---
const nightly = evaluateEnvironment(base);
assert.equal(nightly.release_mode, "nightly");
assert.equal(nightly.deploy_allowed, "false");
assert.equal(nightly.release_allowed, "true");
assert.equal(nightly.deploy_commit_short, "aaaaaaaa");
assert.equal(nightly.ci_tag_prefix, "v0.1.");
const hotfix = evaluateEnvironment({ ...base, eventName: "workflow_dispatch",
  hotfixReason: "urgent" });
assert.equal(hotfix.release_mode, "hotfix");
const rejects = [
  [{ qualityGates: { ci: { ...qualityGates.ci,
      release: { ...qualityGates.ci.release, deployEnabled: true } } } },
    /deployEnabled must remain false/],
  [{ releaseSha: "abc" }, /not a full commit SHA/],
  [{ probe: { ...probe, isAncestor: () => false } }, /not in current main history/],
  [{ environment: { environment: "DEV" } }, /Unknown environment/],
  [{ eventName: "workflow_dispatch" }, /requires hotfix_reason/],
  [{ eventName: "workflow_dispatch", hotfixReason: "x",
     probe: { ...probe, mainSha: () => "b".repeat(40) } }, /must tag current main/],
  [{ eventName: "workflow_dispatch", hotfixReason: "x",
     probe: { ...probe, greenCiRuns: () => 0 } }, /no successful CI run/],
  [{ eventName: "push" }, /Unsupported release event: push/],
];
for (const [over, pattern] of rejects)
  assert.throws(() => evaluateEnvironment({ ...base, ...over }),
    (e) => e instanceof GateError && pattern.test(e.message), String(pattern));

// --- secret plans: fallback order, required/optional, group shape ---
const core = planSecrets(policy, "core", { S_GITHUB_CLIENT_ID: "id2" });
assert.equal(core[0].name, "GITHUB_CLIENT_ID");
assert.equal(core[0].value, "id2"); // fallback source
assert.equal(core.filter((s) => s.required).length, 6);
assert.equal(core.length, 20);
const payments = planSecrets(policy, "payments", { STRIPE_TEST_SECRET_KEY: "sk_test" });
assert.equal(payments[0].name, "STRIPE_SECRET_KEY");
assert.equal(payments[0].value, "sk_test"); // #4708 fallback
const etProd = planSecrets(policy, "etrade",
  { ACTIVE_ENV_NAME: "PROD", S_ETRADE_CONSUMER_KEY: "k" });
assert.deepEqual(etProd.map((s) => s.name),
  ["ET_API_KEY", "ET_PROD_API_KEY", "ET_API_SECRET", "ET_PROD_API_SECRET",
   "ET_BASE_URL", "APP_ENV"]);
assert.equal(etProd[0].value, "k");
assert.equal(etProd[4].value, "https://api.etrade.com/v1");
const etTest = planSecrets(policy, "etrade", { ACTIVE_ENV_NAME: "TEST" });
assert.equal(etTest[1].name, "ET_SANDBOX_API_KEY");
assert.equal(etTest[4].value, "https://apisb.etrade.com/v1");
assert.equal(planSecrets(policy, "alpaca", {}).every((s) => s.required), true);
assert.equal(planSecrets(policy, "threads", {})[0].required, false);
assert.throws(() => planSecrets(policy, "nope", {}), /Unknown secret group/);

// --- putSecret: empty refused, direct API, wrangler fallback, retry ---
const noSleep = async () => {};
assert.equal(await putSecret(policy, {}, "X", "", { sleep: noSleep }), false);
let calls = 0;
assert.equal(await putSecret(policy,
  { CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t" }, "X", "v",
  { sleep: noSleep, fetchImpl: async () => { calls += 1; return { status: 201 }; } }), true);
assert.equal(calls, 1);
calls = 0;
assert.equal(await putSecret(policy,
  { CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t" }, "X", "v",
  { sleep: noSleep,
    fetchImpl: async () => { calls += 1; return { status: 500 }; },
    wranglerPut: async () => true }), true);
assert.equal(calls, policy.secrets.retry.attempts);
assert.equal(await putSecret(policy, {}, "X", "v",
  { sleep: noSleep, wranglerPut: async () => false }), false);
assert.equal(await syncGroup(policy, {}, "threads", { sleep: noSleep }), 0);
assert.equal(await syncGroup(policy, {}, "alpaca", { sleep: noSleep }), 1);

// --- release tag verdicts ---
assert.deepEqual(computeTag({ tagPrefix: "v0.1.", tags: [], tagsAtSha: [] }),
  { tag: "v0.1.0", previousTag: "", reuse: false });
assert.deepEqual(computeTag({ tagPrefix: "v0.1.",
    tags: ["v0.1.9", "v0.1.8"], tagsAtSha: [] }),
  { tag: "v0.1.10", previousTag: "v0.1.9", reuse: false });
assert.deepEqual(computeTag({ tagPrefix: "v0.1.",
    tags: ["v0.1.9", "v0.1.8"], tagsAtSha: ["v0.1.9"] }),
  { tag: "v0.1.9", previousTag: "v0.1.8", reuse: true });

// --- worker helpers ---
assert.equal(isContainersForbiddenError("403 containers/applications"), true);
assert.equal(isContainersForbiddenError("403 other"), false);
// Ported from retired tests/deploy_worker_3789.test.ts (#3789/#3814,
// #4112/#4234/#6796/#7882) on replay equivalence.
const fixture = ["{", '  "name": "ai-search-agent",',
  "  // a comment that must survive the strip", '  "containers": [',
  '    { "class_name": "SandboxAgent", "scheduling_policy": "durable_object" }',
  "  ],", '  "durable_objects": { "bindings": [',
  '    { "name": "SANDBOX_AGENT", "class_name": "SandboxAgent" },',
  '    { "name": "ORCHESTRATOR_AGENT", "class_name": "OrchestratorAgent" }',
  "  ] },", '  "ai_search_namespaces": []', "}"].join("\n");
const strippedFixture = stripContainersConfig(fixture);
assert.ok(!strippedFixture.includes('"containers"'));
assert.ok(strippedFixture.includes('"SANDBOX_AGENT"'));
assert.ok(strippedFixture.includes('"ai_search_namespaces"'));
const stripComments = (src) => src.replace(/\/\/[^\n]*/g, "");
const parsedFixture = JSON.parse(stripComments(strippedFixture));
assert.equal(parsedFixture.containers, undefined);
assert.equal(parsedFixture.name, "ai-search-agent");
const liveWrangler = JSON.parse(stripComments(readFileSync(
  new URL("../../../wrangler.jsonc", import.meta.url), "utf8")));
assert.equal(liveWrangler.containers, undefined);
assert.deepEqual(liveWrangler.triggers, { crons: [] });
assert.equal(isContainersForbiddenError(
  "ApiError: Forbidden url: 'https://api.cloudflare.com/client/v4/accounts/***/containers/applications/x' status: 403"), true);
assert.equal(isContainersForbiddenError("Could not resolve \"some-missing-module\""), false);
assert.equal(isContainersForbiddenError(""), false);
assert.equal(isContainersForbiddenError("KV namespace not found status: 404"), false);
assert.equal(stampDeployVersion('"<DEPLOY_VERSION>"', "<DEPLOY_VERSION>", SHA), `"${SHA}"`);
assert.equal(clientAssetFromIndex('<script src="/assets/index-abc.js">'),
  "/assets/index-abc.js");
assert.equal(clientAssetFromIndex("<html>"), "");
let attempts = 0;
assert.equal(await deployWithRetry(policy,
  async () => { attempts += 1; return attempts < 3 ? 1 : 0; }, noSleep), 0);
assert.equal(attempts, 3);
assert.equal(await deployWithRetry(policy, async () => 1, noSleep), 1);

// --- live-proof selection verdicts ---
assert.deepEqual(LIVE_PROOF_SUITES, policy.liveProof.suites);
const empty = await runLiveProof({ baseUrl: "http://x", suites: [] });
assert.equal(empty.verdict, "fail");
const unknown = await runLiveProof({ baseUrl: "http://x", suites: ["nope"] });
assert.equal(unknown.verdict, "fail");
assert.match(unknown.checks[0].actual, /unknown suite/);

// --- YAML bootstrap literals mirror deploy.json (census) ---
const yaml = readFileSync(
  new URL("../../../.github/workflows/deploy.yml", import.meta.url), "utf8");
assert.ok(yaml.includes(`runs-on: ${policy.runner}`));
assert.ok(yaml.includes(`timeout-minutes: ${policy.timeoutsMinutes.deploy}`));
assert.ok(yaml.includes(`timeout-minutes: ${policy.timeoutsMinutes.syncSecrets}`));
assert.ok(yaml.includes(`timeout-minutes: ${policy.timeoutsMinutes.qaSmoke}`));
assert.ok(yaml.includes(`group: ${policy.concurrency.deploy}`));
assert.ok(yaml.includes(`group: ${policy.concurrency.releaseTag}`));
assert.ok(yaml.includes(`BASE_URL: ${policy.qa.baseUrl}`));
assert.ok(!yaml.includes("put_secret"), "no embedded secret logic in YAML");
assert.ok(!yaml.includes("jq -r"), "no embedded JSON logic in YAML");

console.log("deploy replay: ok");
