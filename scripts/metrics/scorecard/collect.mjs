// Scorecard + OrgHub dashboard collection.
// GitHub API: merged PRs/checks, issues, workflow runs, main heads, ADR
// commits, open PRs. Local checkout: terminology/deprecated census,
// estate counts, gateway/NLQ artifacts, capability ownership, canonical
// terms. Render: markdown scorecard + exact OrgHub dashboard HTML +
// snapshot JSON + org-dashboard-archive index. Failure policy: any API
// error fails without posting or writing a partial archive.
import * as fs from "node:fs";
import * as path from "node:path";
import {
  API_BASE,
  MAX_COMMITS_PER_PR,
  MAX_MAIN_COMMITS,
  MAX_PAGES,
  MAX_PRS,
  REQUIRED_CHECKS,
  classifyCheckRuns,
  firstPassForCommits,
  hasJourney,
  parseLedger,
  usesTemplate,
} from "./core.mjs";
import {
  buildOrgDashboardHtml,
  buildOrgDashboardSnapshot,
  buildScorecard,
  buildScorecardIndex,
} from "./render.mjs";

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
export async function listAll(pathname, token) {
  const items = [];
  let url = pathname;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, link } = await api(url, token);
    if (Array.isArray(data)) items.push(...data);
    const next = nextPageUrl(link);
    if (!next) return { items, truncated: false };
    url = next;
  }
  return { items, truncated: true };
}
export function inWindow(iso, startIso, endIso) {
  return iso && iso >= startIso && iso <= endIso;
}

const DEPRECATED_TERMS = [
  ["gateway (retired surface concept)", /\bgateway?\b/gi],
  ["NLQ", /\bnlq\b/gi],
  ["grandfathered", /\bgrandfather\w*/gi],
  ["manual pin", /\bmanual pins?\b/gi],
  ["defineGateway etc.", /\b(?:defineGateway|registerGateways|handGateway)\b/g],
  ["StockHub", /\bstockhub\b/gi],
  ["merge window", /\bmerge windows?\b/gi],
  ["command registry", /\bcommand registry\b/gi],
];
const VENDOR_TERMS = [
  ["D1", /\bD1\b/gi],
  ["R2", /\bR2\b/gi],
  ["Workers", /\bworkers\b/gi],
  ["Durable Object", /\bdurable objects?\b/gi],
  ["Wrangler", /\bwrangler\b/gi],
];
function walkFiles(root, relative) {
  const start = path.join(root, relative);
  if (!fs.existsSync(start)) return [];
  const out = [];
  const stack = [start];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) out.push(path.relative(root, full).split(path.sep).join("/"));
    }
  }
  return out.sort();
}
function countMatches(root, files, pattern) {
  let count = 0;
  let matchedFiles = 0;
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    const matches = [...text.matchAll(pattern)].length;
    count += matches;
    if (matches) matchedFiles += 1;
  }
  return { occurrences: count, files: matchedFiles };
}
function parseCapabilities(root) {
  const file = path.join(root, "docs/supra/suprahub.md");
  if (!fs.existsSync(file)) return { capabilities: [], onRecord: 0 };
  const text = fs.readFileSync(file, "utf8");
  const countMatch = text.match(/Ownable capability count:\s*(\d+)/);
  const owners = {
    OrgHub: "CEO",
    BizHub: "CBO",
    ExpHub: "CPO",
    OpsHub: "COO",
    TekHub: "CTO",
    WisHub: "CDO",
    RSIHub: "CAIO",
    FinHub: "CFO",
    GRCHub: "CLO",
    InvHub: "CIO",
    SecHub: "CISO",
  };
  const capabilities = [];
  const seen = new Set();
  for (const line of text.split("\n")) {
    const row = line.match(
      /^\|\s*(?:\[)?(OrgHub|BizHub|ExpHub|OpsHub|TekHub|WisHub|RSIHub|FinHub|GRCHub|InvHub|SecHub)(?:\][^|]*)?\s*\|\s*(CEO|CBO|CPO|COO|CTO|CDO|CAIO|CFO|CLO|CIO|CISO)\s*\|[^|]*\|([^|]*)\|/,
    );
    if (!row) continue;
    const [, hub, owner, cell] = row;
    for (const match of cell.matchAll(/\bSupra[A-Z][A-Za-z]+\b/g)) {
      const name = match[0];
      if (seen.has(name)) continue;
      seen.add(name);
      let label = owner;
      if (name === "SupraDoc" || name === "SupraPub") label = "COO — TekHub stewards runtime";
      if (name === "SupraSet" || name === "SupraReg") label = "CTO (substrate steward)";
      capabilities.push([name, hub, label || owners[hub]]);
    }
  }
  const onRecord = countMatch ? Number(countMatch[1]) : capabilities.length;
  for (const name of ["SupraOps", "SupraKit"]) {
    if (!seen.has(name)) {
      capabilities.push([name, "TekHub", "CTO/TekHub (not yet in suprahub.md)"]);
    }
  }
  return { capabilities, onRecord };
}
export function collectDashboard({
  repoRoot = process.cwd(),
  openPrs = [],
  asOf = null,
  liveProofEvidence = null,
} = {}) {
  const root = path.resolve(repoRoot);
  const docsAll = walkFiles(root, "docs");
  const docsMd = docsAll.filter((f) => f.endsWith(".md"));
  const liveDocs = docsMd.filter(
    (f) => !f.startsWith("docs/architecture/survey/") && !f.startsWith("docs/architecture/adr/"),
  );
  const srcFiles = walkFiles(root, "src");
  const testFiles = walkFiles(root, "tests");
  const deprecated = DEPRECATED_TERMS.map(([term, pattern]) => {
    const docs = countMatches(root, liveDocs, pattern);
    const src = countMatches(root, srcFiles, pattern);
    const tests = countMatches(root, testFiles, pattern);
    return {
      term,
      pattern: pattern.source,
      docs: docs.occurrences,
      docsFiles: docs.files,
      src: src.occurrences,
      srcFiles: src.files,
      tests: tests.occurrences,
      testsFiles: tests.files,
    };
  });
  const deprecatedAdditional = [
    ["chatbot", /\bchatbots?\b/gi],
    ["DevOps", /\bDevOps\b/gi],
  ].map(([term, pattern]) => {
    const docs = countMatches(root, liveDocs, pattern);
    const src = countMatches(root, srcFiles, pattern);
    const tests = countMatches(root, testFiles, pattern);
    return {
      term,
      pattern: pattern.source,
      docs: docs.occurrences,
      docsFiles: docs.files,
      src: src.occurrences,
      srcFiles: src.files,
      tests: tests.occurrences,
      testsFiles: tests.files,
    };
  });
  const gatewayFileList = srcFiles.filter((f) => /^src\/supra\/[^/]+\/gateway\//.test(f));
  const gatewayDirs = new Set(gatewayFileList.map((f) => f.split("/").slice(0, 4).join("/")));
  const gatewayFiles = gatewayFileList.length;
  deprecated[0].note = `${gatewayDirs.size} directories · ${gatewayFiles} files in tree`;
  const nlqNamedSrc = srcFiles.filter((f) => /nlq/i.test(path.posix.basename(f)));
  const nlqNamedTests = testFiles.filter((f) => /nlq/i.test(path.posix.basename(f)));
  const nlqDirList = [
    ...new Set(
      srcFiles
        .filter((f) => f.split("/").some((part) => /^nlq$/i.test(part)))
        .map((f) => f.slice(0, f.toLowerCase().indexOf("/nlq/") + 4)),
    ),
  ];
  const nlqFilesUnderDirs = srcFiles.filter((f) =>
    nlqDirList.some((dir) => f.startsWith(`${dir}/`)),
  );
  const nlqUnionSrc = [...new Set([...nlqNamedSrc, ...nlqFilesUnderDirs])];
  const vendorCounts = VENDOR_TERMS.map(([term, pattern]) => [
    term,
    countMatches(root, liveDocs, pattern),
  ]);
  const vendorMentions = Object.fromEntries(
    vendorCounts.map(([term, count]) => [term, count.occurrences]),
  );
  const vendorMentionFiles = Object.fromEntries(
    vendorCounts.map(([term, count]) => [term, count.files]),
  );
  const terminologyFile = path.join(root, "docs/architecture/foundations/terminology/README.md");
  let canonicalTerms = null;
  if (fs.existsSync(terminologyFile)) {
    const match = fs.readFileSync(terminologyFile, "utf8").match(/\*\*(\d+) canonical terms\*\*/);
    if (match) canonicalTerms = Number(match[1]);
  }
  const { capabilities, onRecord } = parseCapabilities(root);
  const clo = openPrs.filter((pr) =>
    (pr.labels || []).some((l) => (typeof l === "string" ? l : l.name) === "lane:clo-arsi"),
  );
  return {
    asOf,
    estate: {
      docs: docsMd.length,
      liveDocs: liveDocs.length,
      srcFiles: srcFiles.length,
      testFiles: testFiles.length,
    },
    canonicalTerms,
    deprecated,
    deprecatedAdditional,
    vendorMentions,
    vendorMentionFiles,
    gatewayArtifacts: { files: gatewayFiles, directories: gatewayDirs.size },
    nlqArtifacts: {
      files: nlqUnionSrc.length,
      directories: nlqDirList.length,
      dirs: nlqDirList.length,
      filesUnderDirs: nlqFilesUnderDirs.length,
      namedFilesSrc: nlqNamedSrc.length,
      namedFilesTests: nlqNamedTests.length,
    },
    openPrsFleet: openPrs.length,
    openPrsClo: clo.length,
    openPrsCloNumbers: clo.map((pr) => pr.number).filter(Boolean),
    capabilities,
    capabilitiesTotal: capabilities.length,
    capabilitiesOnRecord: onRecord,
    // P0 (#9061): OrgHub trend consumes the SupraIVV live-proof
    // verdict from its evidence artifact; absent evidence is
    // "not recorded", never estimated. Canonical specification:
    // docs/supra/supraivv.md.
    liveProof:
      liveProofEvidence?.schema === "supraivv-live-proof/1"
        ? {
            verdict: liveProofEvidence.verdict ?? "not recorded",
            leg: liveProofEvidence.leg ?? "not recorded",
            counts: liveProofEvidence.counts ?? {},
            gaps: liveProofEvidence.gaps ?? [],
            startedAt: liveProofEvidence.startedAt ?? null,
          }
        : { verdict: "not recorded", leg: "not recorded", counts: {}, gaps: [] },
  };
}
function requiredChecks(repoRoot) {
  try {
    const config = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "config/ci/enrollment.json"), "utf8"),
    );
    if (Array.isArray(config.requiredChecks) && config.requiredChecks.length) {
      return config.requiredChecks;
    }
  } catch {
    /* fallback below */
  }
  return REQUIRED_CHECKS;
}
function archiveHistory(archiveDir) {
  if (!archiveDir || !fs.existsSync(archiveDir)) return [];
  const files = fs.readdirSync(archiveDir);
  return files
    .filter((f) => /^org-dashboard-\d{4}-\d{2}-\d{2}.*\.html$/.test(f))
    .sort()
    .map((file) => {
      const json = file.replace(/\.html$/, ".json");
      return { file, json: files.includes(json) ? json : null, date: file.slice(14, 24) };
    });
}

export async function collect({
  repo,
  token,
  windowDays,
  repoRoot = process.cwd(),
  archiveDir = null,
}) {
  const end = new Date();
  const start = new Date(end.getTime() - windowDays * 86400000);
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const windowStart = startIso.slice(0, 10);
  const windowEnd = endIso.slice(0, 10);
  const truncated = [];
  const required = requiredChecks(repoRoot);

  const prList = await listAll(
    `/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100`,
    token,
  );
  if (prList.truncated) truncated.push("merged PR list");
  const mergedPrs = prList.items.filter(
    (pr) =>
      pr.merged_at && inWindow(pr.merged_at, startIso, endIso) && pr.base && pr.base.ref === "main",
  );
  if (mergedPrs.length > MAX_PRS) truncated.push(`merged PRs (capped at ${MAX_PRS})`);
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
      const verdict = classifyCheckRuns(commitRuns[commitRuns.length - 1].runs, required);
      if (verdict === "pass" || verdict === "fail") break;
    }
    prs.push({
      number: pr.number,
      title: pr.title || "",
      url: pr.html_url,
      firstPass: firstPassForCommits(commitRuns, required),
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

  const openPrList = await listAll(`/repos/${repo}/pulls?state=open&per_page=100`, token);
  if (openPrList.truncated) truncated.push("open PR list");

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
  const ciMinutes = Math.round(minutes);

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
    const verdict = classifyCheckRuns(data.check_runs || [], required);
    if (verdict === "pass") mainPass += 1;
    else if (verdict === "fail") mainFail += 1;
  }
  const postMerge = mainPass + mainFail > 0 ? { total: mainPass + mainFail, red: mainFail } : null;

  const adrList = await listAll(
    `/repos/${repo}/commits?path=docs/architecture/adr/&since=${encodeURIComponent(startIso)}&until=${encodeURIComponent(endIso)}&per_page=100`,
    token,
  );
  if (adrList.truncated) truncated.push("ADR commit list");

  const dashboard = collectDashboard({ repoRoot, openPrs: openPrList.items, asOf: windowEnd });
  const history = archiveHistory(archiveDir);
  let dated = `org-dashboard-${windowEnd}.html`;
  if (history.some((h) => h.file === dated)) {
    dated = `org-dashboard-${windowEnd}-${endIso.replace(/[:.]/g, "-")}.html`;
  }
  const datedJson = dated.replace(/\.html$/, ".json");
  dashboard.history = [...history, { file: dated, json: datedJson, date: windowEnd }];
  const input = {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated,
    ciMinutes,
    postMerge,
    adrCommits: adrList.items.length,
    templateAdoption: {
      adopted: prs.filter((p) => usesTemplate(p.body)).length,
      total: prs.length,
    },
    journeyCoverage: {
      withJourney: issues.filter((i) => hasJourney(i.body)).length,
      total: issues.length,
    },
    dashboard,
    history: dashboard.history,
  };
  return {
    markdown: buildScorecard(input),
    html: buildOrgDashboardHtml(input),
    snapshot: buildOrgDashboardSnapshot(input),
    index: buildScorecardIndex({
      history: dashboard.history,
      windowStart,
      windowEnd,
      generatedAt: endIso,
    }),
    windowStart,
    windowEnd,
    dated,
    datedJson,
    input,
  };
}

export function parseArgs(argv) {
  const out = {
    windowDays: 30,
    post: false,
    repo: null,
    epic: null,
    htmlDir: null,
    repoRoot: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => (arg.includes("=") ? arg.split("=").slice(1).join("=") : argv[++i]);
    if (arg === "--post") out.post = true;
    else if (arg.startsWith("--window-days")) out.windowDays = Number(value());
    else if (arg.startsWith("--repo-root")) out.repoRoot = value();
    else if (arg.startsWith("--repo")) out.repo = value();
    else if (arg.startsWith("--epic")) out.epic = value();
    else if (arg.startsWith("--html-dir")) out.htmlDir = value();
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
  const repo = args.repo || process.env.REPO || "Qunsultant/cfagent";
  const epic = args.epic || process.env.EPIC || "1872";
  const post = args.post || process.env.POST === "true";
  const repoRoot = path.resolve(args.repoRoot || process.env.REPO_ROOT || process.cwd());
  const archiveDir = args.htmlDir ? path.resolve(args.htmlDir) : null;
  const result = await collect({ repo, token, windowDays: args.windowDays, repoRoot, archiveDir });
  process.stdout.write(result.markdown);
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.markdown);
  if (post) {
    await api(`/repos/${repo}/issues/${epic}/comments`, token, {
      method: "POST",
      body: { body: result.markdown },
    });
    console.error(`Posted scorecard comment on ${repo}#${epic}.`);
  }
  if (archiveDir) {
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(path.join(archiveDir, result.dated), result.html, { flag: "wx" });
    fs.writeFileSync(
      path.join(archiveDir, result.datedJson),
      `${JSON.stringify(result.snapshot, null, 2)}\n`,
      { flag: "wx" },
    );
    fs.writeFileSync(path.join(archiveDir, "org-dashboard.html"), result.html);
    fs.writeFileSync(path.join(archiveDir, "index.html"), result.index);
    console.error(
      `Wrote org-dashboard-archive to ${archiveDir} (${result.dated}, ${result.datedJson}, org-dashboard.html, index.html).`,
    );
  }
}
