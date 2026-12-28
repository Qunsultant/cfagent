// Scorecard collection (#1893, #8758 slice 5): extracted from governance-scorecard.mjs.
import * as fs from "node:fs";
import * as path from "node:path";
import { buildScorecard, buildScorecardHtml, buildScorecardIndex } from "./render.mjs";
export async function api(urlOrPath, token, options = {}) {
  const url = urlOrPath.startsWith("http") ? urlOrPath : API_BASE + urlOrPath;
  const res = await fetch(url, {
    method: options.method || "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "cfagent-governance-scorecard",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 403 && /rate limit/i.test(text)) {
      throw new Error(`GitHub API rate limit exceeded for ${urlOrPath}; scorecard not posted.`);
    }
    throw new Error(`GitHub API ${res.status} for ${urlOrPath}: ${text.slice(0, 300)}`);
  }
  const data = text ? JSON.parse(text) : {};
  return { data, link: res.headers.get("link") || "" };
}

export function nextPageUrl(linkHeader) {
  if (!linkHeader) return null;
  const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
  return match ? match[1] : null;
}

export async function listAll(path, token) {
  const items = [];
  let url = path;
  let truncated = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, link } = await api(url, token);
    if (Array.isArray(data)) items.push(...data);
    const next = nextPageUrl(link);
    if (!next) return { items, truncated };
    url = next;
  }
  return { items, truncated: true };
}

export function inWindow(iso, startIso, endIso) {
  return iso && iso >= startIso && iso <= endIso;
}

export async function collect({ repo, token, windowDays }) {
  const end = new Date();
  const start = new Date(end.getTime() - windowDays * 86400000);
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const windowStart = startIso.slice(0, 10);
  const windowEnd = endIso.slice(0, 10);
  const truncated = [];

  const prList = await listAll(
    `/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`,
    token,
  );
  if (prList.truncated) truncated.push("merged PR list");
  const mergedPrs = prList.items.filter(
    (pr) =>
      pr.merged_at && inWindow(pr.merged_at, startIso, endIso) && pr.base && pr.base.ref === "main",
  );
  const prsCapped = mergedPrs.length > MAX_PRS;
  if (prsCapped) truncated.push(`merged PRs (capped at ${MAX_PRS})`);
  const prs = [];
  for (const pr of mergedPrs.slice(0, MAX_PRS)) {
    const commitList = await listAll(
      `/repos/${repo}/pulls/${pr.number}/commits?per_page=100`,
      token,
    );
    const commitRuns = [];
    for (const commit of commitList.items.slice(0, MAX_COMMITS_PER_PR)) {
      const { data } = await api(
        `/repos/${repo}/commits/${commit.sha}/check-runs?per_page=100`,
        token,
      );
      commitRuns.push({ sha: commit.sha, runs: data.check_runs || [] });
      if (
        classifyCheckRuns(commitRuns[commitRuns.length - 1].runs) === "pass" ||
        classifyCheckRuns(commitRuns[commitRuns.length - 1].runs) === "fail"
      ) {
        break;
      }
    }
    prs.push({
      number: pr.number,
      title: pr.title || "",
      url: pr.html_url,
      firstPass: firstPassForCommits(commitRuns),
      created_at: pr.created_at,
      merged_at: pr.merged_at,
      body: pr.body || "",
    });
  }

  const closedList = await listAll(`/repos/${repo}/issues?state=closed&per_page=100`, token);
  if (closedList.truncated) truncated.push("closed issue list");
  const issues = closedList.items
    .filter((i) => !i.pull_request && inWindow(i.closed_at, startIso, endIso))
    .map((i) => ({
      number: i.number,
      title: i.title || "",
      url: i.html_url,
      ledger: parseLedger(i.body),
      labels: (i.labels || []).map((l) => l.name),
      body: i.body || "",
    }));

  const openList = await listAll(`/repos/${repo}/issues?state=open&per_page=100`, token);
  if (openList.truncated) truncated.push("open issue list");
  const openIssues = openList.items
    .filter((i) => !i.pull_request)
    .map((i) => ({ number: i.number, labels: (i.labels || []).map((l) => l.name) }));

  // Financial: CI minutes (approx wall-clock across completed workflow
  // runs in window). New API group, pages capped like the others.
  let ciMinutes = null;
  const runList = await listAll(
    `/repos/${repo}/actions/runs?created=%3E${encodeURIComponent(startIso)}&per_page=100`,
    token,
  );
  if (runList.truncated) truncated.push("workflow run list");
  let minutes = 0;
  for (const run of runList.items) {
    if (run.status === "completed" && run.run_started_at && run.updated_at) {
      minutes += (Date.parse(run.updated_at) - Date.parse(run.run_started_at)) / 60000;
    }
  }
  ciMinutes = Math.round(minutes);

  // Internal process: post-merge red rate from main heads in window.
  let postMerge = null;
  const mainList = await listAll(
    `/repos/${repo}/commits?sha=main&since=${encodeURIComponent(startIso)}&until=${encodeURIComponent(endIso)}&per_page=100`,
    token,
  );
  if (mainList.truncated) truncated.push("main commit list");
  let mainPass = 0;
  let mainFail = 0;
  for (const commit of mainList.items.slice(0, MAX_MAIN_COMMITS)) {
    const { data } = await api(
      `/repos/${repo}/commits/${commit.sha}/check-runs?per_page=100`,
      token,
    );
    const verdict = classifyCheckRuns(data.check_runs || []);
    if (verdict === "pass") mainPass += 1;
    else if (verdict === "fail") mainFail += 1;
  }
  if (mainPass + mainFail > 0) postMerge = { total: mainPass + mainFail, red: mainFail };

  // Learning & growth: ADR commits in window.
  let adrCommits = null;
  const adrList = await listAll(
    `/repos/${repo}/commits?path=docs/architecture/adr/&since=${encodeURIComponent(startIso)}&until=${encodeURIComponent(endIso)}&per_page=100`,
    token,
  );
  if (adrList.truncated) truncated.push("ADR commit list");
  adrCommits = adrList.items.length;

  // Customer / Learning: derived from already-fetched bodies, no new calls.
  const templateAdoption = {
    adopted: prs.filter((p) => usesTemplate(p.body)).length,
    total: prs.length,
  };
  const journeyCoverage = {
    withJourney: issues.filter((i) => hasJourney(i.body)).length,
    total: issues.length,
  };

  const input = {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated,
    ciMinutes,
    postMerge,
    adrCommits,
    templateAdoption,
    journeyCoverage,
  };
  return { markdown: buildScorecard(input), html: buildScorecardHtml(input), windowEnd };
}

export function parseArgs(argv) {
  const out = { windowDays: 30, post: false, repo: null, epic: null, htmlDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--post") out.post = true;
    else if (arg.startsWith("--window-days=")) out.windowDays = Number(arg.split("=")[1]);
    else if (arg === "--window-days") out.windowDays = Number(argv[i + 1]);
    else if (arg.startsWith("--repo=")) out.repo = arg.split("=")[1];
    else if (arg === "--repo") out.repo = argv[i + 1];
    else if (arg.startsWith("--epic=")) out.epic = arg.split("=")[1];
    else if (arg === "--epic") out.epic = argv[i + 1];
    else if (arg.startsWith("--html-dir=")) out.htmlDir = arg.split("=")[1];
    else if (arg === "--html-dir") out.htmlDir = argv[i + 1];
  }
  return out;
}

export async function main() {
  const args = parseArgs(process.argv.slice(2));
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    console.error("GH_TOKEN (or GITHUB_TOKEN) is required; scorecard not posted.");
    process.exit(1);
  }
  const repo = args.repo || process.env.REPO || "OpenAIMP/cfagent";
  const epic = args.epic || process.env.EPIC || "1872";
  const post = args.post || process.env.POST === "true";
  const { markdown, html, windowEnd } = await collect({ repo, token, windowDays: args.windowDays });
  process.stdout.write(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  }
  if (post) {
    await api(`/repos/${repo}/issues/${epic}/comments`, token, {
      method: "POST",
      body: { body: markdown },
    });
    console.error(`Posted scorecard comment on ${repo}#${epic}.`);
  }
  // HTML history is written only after a successful collect (and after a
  // successful post, when --post is set), so a failed run writes nothing.
  if (args.htmlDir) {
    fs.mkdirSync(args.htmlDir, { recursive: true });
    let dated = `org-dashboard-${windowEnd}.html`;
    if (fs.existsSync(path.join(args.htmlDir, dated))) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      dated = `org-dashboard-${windowEnd}-${stamp}.html`;
    }
    fs.writeFileSync(path.join(args.htmlDir, dated), html, { flag: "wx" });
    fs.writeFileSync(path.join(args.htmlDir, "org-dashboard.html"), html);
    const existing = fs
      .readdirSync(args.htmlDir)
      .filter((f) => /^org-dashboard-\d{4}-\d{2}-\d{2}.*\.html$/.test(f));
    fs.writeFileSync(path.join(args.htmlDir, "index.html"), buildScorecardIndex(existing));
    console.error(`Wrote org dashboard archive to ${args.htmlDir} (${dated}, org-dashboard.html, index.html).`);
  }
}
