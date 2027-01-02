// Generates .github/workflows/auto-merge-trusted.yml from the declaration
// in config/ci/enrollment.json (#8618/#8516). Do not hand-edit the YAML:
// change config, regenerate, drift test enforces equality in CI.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export function generateAutoMergeWorkflow(config) {
  const gates = (config.gatingWorkflows ?? []).filter((w) => w !== "Auto-merge trusted PRs");
  const timeout = config.enrollment?.timeoutMinutes ?? 15;
  const bootstrap = config.enrollment?.bootstrap ?? {};
  const declared = {
    pullRequestSameRepo: "head-sha",
    workflowRun: "default-branch",
    checkRun: "default-branch",
    workflowDispatch: "default-branch",
  };
  for (const [event, ref] of Object.entries(declared)) {
    if (bootstrap[event] !== ref) {
      throw new Error(
        `enrollment.bootstrap.${event} must declare "${ref}" (#8619 version-matched bootstrap)`,
      );
    }
  }
  const reviewTrigger = config.enrollment?.reviewGate?.reviewTriggerEvent;
  if (config.enrollment?.reviewGate?.required === true && !reviewTrigger) {
    throw new Error(
      "enrollment.reviewGate.reviewTriggerEvent must declare the review event that retriggers enrollment on PASS",
    );
  }
  return `# GENERATED from config/ci/enrollment.json by scripts/ci/enrollment/generate.mjs (#8618).
# Do not hand-edit. One enrollment mechanism: scripts/ci/enrollment/queue.mjs.
name: Auto-merge trusted PRs

on:
  workflow_run:
    workflows:
${gates.map((g) => `      - "${g}"`).join("\n")}
    types: [completed]
  check_run:
    types: [completed]
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
    branches: [main]
  ${reviewTrigger}:
    types: [submitted]
  workflow_dispatch:

permissions:
  pull-requests: write
  issues: write
  contents: read

concurrency:
  group: auto-merge-\${{ github.event.pull_request.head.ref || github.event.workflow_run.head_branch || github.event.check_run.check_suite.head_branch || 'sweep' }}
  cancel-in-progress: false

jobs:
  enroll:
    name: "auto-merge: enroll"
    if: |
      (github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository) ||
      (github.event_name == '${reviewTrigger}' && github.event.pull_request.head.repo.full_name == github.repository) ||
      (github.event_name == 'workflow_run' && github.event.workflow_run.event == 'pull_request') ||
      (github.event_name == 'check_run' && !startsWith(github.event.check_run.name, 'auto-merge:')) ||
      github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-24.04
    timeout-minutes: ${timeout}
    steps:
      - name: Create short-lived GitHub App token (queue API scope)
        id: app-token
        uses: actions/create-github-app-token@64ab729a6294000f5aa4a4bc0b73d1f32bc45510 # v3.3.0
        with:
          client-id: \${{ vars.AUTO_UPDATE_APP_CLIENT_ID }}
          private-key: \${{ secrets.AUTO_UPDATE_APP_PRIVATE_KEY }}
          owner: \${{ github.repository_owner }}
          repositories: cfagent
          permission-contents: write
          permission-pull-requests: write
      - name: Log enrollment actor (App identity, never token)
        run: echo "enrollment actor app-slug=\${{ steps.app-token.outputs.app-slug }} installation-id=\${{ steps.app-token.outputs.installation-id }}"
      - name: Enroll via the one mechanism (version-matched bootstrap, #8619)
        env:
          GH_TOKEN: \${{ steps.app-token.outputs.token }}
          EVENT_NAME: \${{ github.event_name }}
          PR_NUMBER: \${{ github.event.pull_request.number }}
          HEAD_BRANCH: \${{ github.event.workflow_run.head_branch || github.event.check_run.check_suite.head_branch }}
          MECHANISM_REF: \${{ github.event_name == 'pull_request' && github.event.pull_request.head.sha || '' }}
        run: |
          set -euo pipefail
          fetch() { if [ -n "$MECHANISM_REF" ]; then gh api -H "Accept: application/vnd.github.raw+json" "repos/$GITHUB_REPOSITORY/contents/$1?ref=$MECHANISM_REF"; else gh api -H "Accept: application/vnd.github.raw+json" "repos/$GITHUB_REPOSITORY/contents/$1"; fi; }
          export AUTO_MERGE_CONFIG="$(fetch config/ci/enrollment.json)"
          mkdir -p /tmp/enroll
          fetch scripts/ci/enrollment/verdict.mjs > /tmp/enroll/verdict.mjs
          fetch scripts/ci/enrollment/queue.mjs > /tmp/enroll/queue.mjs
          if [ "$EVENT_NAME" = "pull_request" ]; then
            node /tmp/enroll/queue.mjs label "$PR_NUMBER"
            node /tmp/enroll/queue.mjs pr "$PR_NUMBER"
          elif [ "$EVENT_NAME" = "${reviewTrigger}" ]; then
            node /tmp/enroll/queue.mjs pr "$PR_NUMBER"
          elif [ "$EVENT_NAME" = "workflow_dispatch" ]; then
            node /tmp/enroll/queue.mjs sweep
          else
            node /tmp/enroll/queue.mjs branch "$HEAD_BRANCH"
          fi
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = JSON.parse(readFileSync(join(REPO_ROOT, "config/ci/enrollment.json"), "utf-8"));
  const out = generateAutoMergeWorkflow(config);
  if (process.argv.includes("--write")) {
    writeFileSync(join(REPO_ROOT, ".github/workflows/auto-merge-trusted.yml"), out);
  } else process.stdout.write(out);
}
