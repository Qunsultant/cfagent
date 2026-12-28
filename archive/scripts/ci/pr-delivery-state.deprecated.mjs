#!/usr/bin/env node
// @deprecated superseded-by: scripts/supraops/deliver/enrollment/delivery-state-cli.mjs (#8758 slice 5)
// DEPRECATED/ARCHIVED (#8758 slice 5/5): superseded by scripts/ci/enrollment/delivery-state-cli.mjs. No bridge; do not import or run.
/**
 * Issue #5569 / #5570 — print one pull request's delivery state, from the two
 * signals `mergeStateStatus` cannot give you.
 *
 * Usage (the JSON shape `gh` already returns):
 *
 *   gh pr view 123 --json number,state,isDraft,mergeStateStatus,autoMergeRequest \
 *     | node scripts/ci/pr-delivery-state.mjs
 *
 *   # or, with isInMergeQueue (GraphQL-only field):
 *   gh api graphql -F owner=OWNER -F name=REPO -F number=123 -f query='
 *     query($owner:String!,$name:String!,$number:Int!){
 *       repository(owner:$owner,name:$name){ pullRequest(number:$number){
 *         number state isDraft mergeStateStatus isInMergeQueue autoMergeRequest { mergeMethod }
 *       } }
 *     }' | jq '.data.repository.pullRequest' | node scripts/ci/pr-delivery-state.mjs
 *
 * The expected merge method comes from `config/auto-merge.json`
 * (`mergeMethod`), so a request whose method differs from the configured
 * one is reported dead. `MERGE_METHOD` in the environment overrides the
 * config for local runs; a missing or unreadable config falls back to
 * SQUASH (queue default; REBASE also allowed, #7712).
 *
 * Exit 0 when there is nothing to do (queued / closed), 1 when an action is
 * required (draft, red, not-queued, dead auto-merge request). The advice line
 * is the rule from docs/agents/gitops.md §9/§11.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_MERGE_METHOD,
  classifyDeliveryState,
  deliveryAdvice,
  deliveryExitCode,
  parseDeliveryPayload,
} from "./prDeliveryState.mjs";

/**
 * Read the configured merge method: `MERGE_METHOD` env first, then
 * `config/auto-merge.json` beside this script's repo root, then the
 * default. A missing/unparseable config is tolerated (default applies).
 */
function loadMergeConfig() {
  const fromEnv = process.env.MERGE_METHOD;
  if (typeof fromEnv === "string" && fromEnv.length > 0)
    return { expectedMethod: fromEnv, allowedMethods: [fromEnv] };
  try {
    const configPath = join(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "config",
      "auto-merge.json",
    );
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    if (typeof config?.mergeMethod === "string" && config.mergeMethod.length > 0) {
      return {
        expectedMethod: config.mergeMethod,
        allowedMethods: Array.isArray(config.allowedMergeMethods)
          ? config.allowedMergeMethods
          : [config.mergeMethod],
      };
    }
  } catch {
    // Tolerate a missing/unreadable config: the default below applies.
  }
  return { expectedMethod: DEFAULT_MERGE_METHOD, allowedMethods: ["SQUASH", "REBASE"] };
}

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

/** `checksGreen` is derived by the caller shape; accept a boolean if present. */
function normalize(raw) {
  const pr = raw?.data?.repository?.pullRequest ?? raw;
  if (!pr || typeof pr !== "object") return null;
  return {
    ...pr,
    checksGreen:
      typeof pr.checksGreen === "boolean"
        ? pr.checksGreen
        : pr.mergeStateStatus === "DIRTY" || pr.mergeStateStatus === "BLOCKED"
          ? false
          : true,
  };
}

const input =
  process.argv[2] && process.argv[2] !== "-" ? readFileSync(process.argv[2], "utf8") : readStdin();

const parsed = parseDeliveryPayload(input);
if (!parsed) {
  console.error(
    "pr-delivery-state: expected JSON (gh pr view --json … or the GraphQL pullRequest object)",
  );
  process.exit(2);
}

const pr = normalize(parsed);
if (!pr) {
  console.error("pr-delivery-state: no pull request object in the payload");
  process.exit(2);
}

const mergeConfig = loadMergeConfig();
const state = classifyDeliveryState(pr, mergeConfig);
console.log(
  `${pr.number ? `#${pr.number}: ` : ""}${state} — ${deliveryAdvice(state, pr.number, mergeConfig)}`,
);
process.exit(deliveryExitCode(state));
