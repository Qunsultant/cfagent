/* superseded-by: tests/ci/pr_closure/pr_closure_8843_mechanism_test.py
   Harvested: deploy secret-sync assertions (#590) preserved in the
   planted mechanism suite DeploySecretHarvestedTest, run in SupraOps QA
   ci-planted; Residue: none — manual flat test retired on planted
   equivalence (#9182). */
/**
 * Issue #590: secret sync is one implementation in its own
 * non-blocking job, fail-closed for secrets the deployment cannot
 * run without, optional absences reported never silent.
 * #8758 slice 4: the implementation moved from put-secret.sh +
 * embedded deploy.yml Bash to scripts/ci/deploy/secrets.mjs with
 * groups declared in config/ci/deploy.json; deploy.yml keeps only
 * env wiring + one entrypoint call per group step. Assertions below
 * pin the same shape at its new homes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf-8");
const helper = readFileSync(new URL("../scripts/ci/deploy/secrets.mjs", import.meta.url), "utf-8");
const worker = readFileSync(new URL("../scripts/ci/deploy/worker.mjs", import.meta.url), "utf-8");
const policy = JSON.parse(
  readFileSync(new URL("../config/ci/deploy.json", import.meta.url), "utf-8"),
);

type Entry = { name: string; sources: string[]; required: boolean };
const group = (name: string): Entry[] => policy.secrets.groups[name] ?? [];
const entry = (name: string): Entry | undefined =>
  Object.values(policy.secrets.groups)
    .flat()
    .find((e) => (e as Entry).name === name) as Entry | undefined;

/** Secret group steps in workflow order; an eighth fails by name. */
const SECRET_STEPS = [
  "Set core secrets",
  "Set E*TRADE secrets",
  "Set Alpaca secrets",
  "Set Public.com secrets",
  "Set Payment Gateway secrets",
  "Set Google OAuth secrets",
  "Set Threads secrets",
];
function stepsCallingHelper(): string[] {
  return workflow
    .split("\n      - ")
    .filter((b) => b.includes("secrets.mjs --group"))
    .map((b) =>
      (b.match(/^name:\s*(.+)$/m)?.[1] ?? "(unnamed step)")
        .replace(/\s+on Cloudflare Worker.*$/, "")
        .trim(),
    );
}
function section(start: string, end: string): string {
  const from = workflow.indexOf(start);
  const to = workflow.indexOf(end, from + start.length);
  expect(from, `missing section start: ${start}`).toBeGreaterThan(-1);
  expect(to, `missing section end: ${end}`).toBeGreaterThan(from);
  return workflow.slice(from, to);
}

describe("deploy.yml — secret sync (#590)", () => {
  it("keeps no inline wrapper: every secret step calls the shared module", () => {
    expect(workflow).not.toContain("put_secret");
    expect(workflow).not.toContain("require_secret");
    expect(stepsCallingHelper()).toEqual(SECRET_STEPS);
  });

  it("runs secrets in their own non-blocking job after the code deploy", () => {
    const job = section("\n  sync-secrets:", "\n  # ── Step 3:");
    expect(job).toContain("continue-on-error: true");
    expect(job).toContain("needs: [load-environment, deploy]");
    expect(job).toContain("timeout-minutes: 20");
  });

  it("keeps the code deploy job free of secret pushes", () => {
    const deploy = section("\n  deploy:", "\n  # ── Step 2b:");
    expect(deploy).toContain("node scripts/ci/deploy/worker.mjs deploy");
    expect(worker).toContain('wrangler", "deploy"');
    expect(deploy).not.toContain("secrets.mjs");
  });

  it("fails when an expected secret is empty and reports optional absences", () => {
    for (const name of ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "SESSION_SECRET"])
      expect(entry(name)?.required, name).toBe(true);
    expect(policy.secrets.etrade.keySources.length).toBeGreaterThan(0);
    expect(helper).toContain("ET_API_KEY");
    expect(entry("SCREENER_SLACK_CHANNEL")?.required).toBe(false);
    expect(entry("SCREENER_SLACK_CHANNEL")?.sources).toEqual(["S_SCREENER_SLACK_CHANNEL"]);
    expect(helper).toContain("not configured (skipped)");
    expect(helper).toContain("is not configured for this environment");
  });
});

describe("deploy.yml — Threads / email / Think secret sync", () => {
  it("pushes the Threads token the social publisher reads", () => {
    expect(workflow).toMatch(
      /S_THREADS_ACCESS_TOKEN:\s*\$\{\{\s*secrets\.THREADS_ACCESS_TOKEN\s*\}\}/,
    );
    expect(group("threads")).toEqual([
      { name: "THREADS_ACCESS_TOKEN", sources: ["S_THREADS_ACCESS_TOKEN"], required: false },
    ]);
  });
  it("pushes CHANNEL_EMAIL_PRINCIPALS for omnichannel email intake", () => {
    expect(workflow).toMatch(
      /S_CHANNEL_EMAIL_PRINCIPALS:\s*\$\{\{\s*secrets\.CHANNEL_EMAIL_PRINCIPALS\s*\}\}/,
    );
    expect(entry("CHANNEL_EMAIL_PRINCIPALS")?.required).toBe(false);
  });
  it("pushes THINK_WEBHOOK_SECRET for webhook channel ingress", () => {
    expect(workflow).toMatch(
      /S_THINK_WEBHOOK_SECRET:\s*\$\{\{\s*secrets\.THINK_WEBHOOK_SECRET\s*\}\}/,
    );
    expect(entry("THINK_WEBHOOK_SECRET")?.required).toBe(false);
  });
});

describe("deploy.yml — Alpaca secret sync (#3277)", () => {
  it("pushes the dual-mode paper and live Alpaca secrets, all required", () => {
    expect(group("alpaca").map((e) => e.name)).toEqual([
      "ALPACA_LIVE_API_KEY",
      "ALPACA_LIVE_SECRET_KEY",
      "ALPACA_LIVE_URL",
      "ALPACA_MARKET_URL",
      "ALPACA_PAPER_API_KEY",
      "ALPACA_PAPER_SECRET_KEY",
      "ALPACA_PAPER_URL",
    ]);
    expect(group("alpaca").every((e) => e.required)).toBe(true);
    for (const e of group("alpaca")) expect(workflow).toContain(`secrets.${e.name}`);
  });
});

describe("scripts/ci/deploy/secrets.mjs (#590)", () => {
  it("pushes through wrangler with a bounded, backed-off retry", () => {
    expect(helper).toContain('"wrangler", "secret", "put", name');
    expect(policy.secrets.retry).toEqual({
      attempts: 3,
      backoffSecondsPerAttempt: 10,
      wranglerTimeoutSeconds: 90,
    });
    expect(helper).toContain("attempt * backoffSecondsPerAttempt");
  });
  it("refuses an empty value instead of pushing one", () => {
    expect(helper).toContain("refusing to push an empty secret");
    expect(helper).toContain("empty — refused");
  });
  it("names the failing secret in the check annotation", () => {
    expect(helper).toMatch(/::error title=[^`]+::\$\{name\}/);
  });
  it("defines each helper exactly once", () => {
    for (const fn of [
      "export async function putSecret",
      "export function planSecrets",
      "export async function syncGroup",
      "export function summary",
    ])
      expect(helper.split(fn).length - 1, fn).toBe(1);
  });
  it("writes pushed, missing and skipped secrets to the job summary", () => {
    expect(helper).toContain("pushed");
    expect(helper).toContain("missing");
    expect(helper).toContain("not configured (skipped)");
    expect(helper).toContain("GITHUB_STEP_SUMMARY");
  });
});

describe("deploy.yml — Slack credentials (#3952)", () => {
  const WIRED = [
    "SLACK_APP_ID",
    "SLACK_APP_TOKEN",
    "SLACK_BOT_TOKEN",
    "SLACK_CLIENT_ID",
    "SLACK_CLIENT_SECRET",
    "SLACK_SIGNING_SECRET",
    "SLACK_VERIFICATION_TOKEN",
    "SLACK_WEBHOOK_URL",
    "SLACK_CHANNEL",
  ];
  it("syncs each Slack credential the code reads, as an optional push", () => {
    for (const name of WIRED) {
      expect(workflow, `${name}: no GitHub-secret source`).toContain(`secrets.${name}`);
      expect(entry(name)?.required, `${name}: must be optional`).toBe(false);
      expect(
        group("core").some((e) => e.name === name),
        name,
      ).toBe(true);
    }
  });
  it("keeps the staged names deployed rather than skipped", () => {
    const doc = readFileSync(
      new URL("../docs/architecture/domains/security/sechub-architecture.md", import.meta.url),
      "utf-8",
    );
    expect(doc).toContain("Staged: deployed, no reader yet");
    for (const name of ["SLACK_APP_ID", "SLACK_APP_TOKEN", "SLACK_VERIFICATION_TOKEN"])
      expect(doc, `${name} must be recorded as staged`).toContain(name);
  });
  it("keeps the Slack pushes in the core group, pushed once", () => {
    expect(stepsCallingHelper()[0]).toBe("Set core secrets");
    for (const name of WIRED)
      expect(
        group("core").filter((e) => e.name === name),
        name,
      ).toHaveLength(1);
  });
});

describe("deploy.yml — Grafana Cloud OTLP secrets (#5164)", () => {
  it("syncs the Grafana API key as an optional push from core", () => {
    expect(workflow).toContain("secrets.GRAFANA_CLOUD_API_KEY");
    expect(entry("GRAFANA_CLOUD_API_KEY")?.required).toBe(false);
    expect(group("core").filter((e) => e.name === "GRAFANA_CLOUD_API_KEY")).toHaveLength(1);
  });
  it("does not sync the endpoint or instance ID as secrets (config values)", () => {
    for (const name of ["GRAFANA_OTLP_ENDPOINT", "GRAFANA_CLOUD_INSTANCE_ID"]) {
      expect(workflow).not.toContain(`secrets.${name}`);
      expect(entry(name)).toBeUndefined();
    }
  });
});
