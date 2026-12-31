// Scorecard + OrgHub dashboard collection.
// GitHub API: merged PRs/checks, issues, workflow runs, main heads, ADR
// commits, open PRs. Local checkout: terminology/deprecated census,
// estate counts, door/NLQ artifacts, capability ownership, canonical
// terms. Render: markdown scorecard + exact OrgHub dashboard HTML +
// snapshot JSON + org-dashboard-archive index. Failure policy: any API
// error fails without posting or writing a partial archive.
import * as fs from "node:fs";
import { createRequire } from "node:module";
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
  medianHours,
  parseLedger,
  usesTemplate,
} from "./core.mjs";
import { SCORECARD_MEASURES, validateMeasureRegistry } from "./measures.mjs";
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
      throw new Error(
        `GitHub API rate limit exceeded for ${urlOrPath}; scorecard not posted.`,
      );
    }
    throw new Error(
      `GitHub API ${res.status} for ${urlOrPath}: ${text.slice(0, 300)}`,
    );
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
  let totalCount = null;
  let incomplete = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, link } = await api(url, token);
    if (Array.isArray(data)) items.push(...data);
    else if (Array.isArray(data.items)) {
      items.push(...data.items);
      totalCount ??= Number.isFinite(data.total_count)
        ? data.total_count
        : null;
      incomplete ||= data.incomplete_results === true;
    } else if (Array.isArray(data.workflow_runs)) {
      items.push(...data.workflow_runs);
      totalCount ??= Number.isFinite(data.total_count)
        ? data.total_count
        : null;
    }
    const next = nextPageUrl(link);
    if (!next) return { items, truncated: false, totalCount, incomplete };
    url = next;
  }
  return { items, truncated: true, totalCount, incomplete };
}
export function inWindow(iso, startIso, endIso) {
  return iso && iso >= startIso && iso <= endIso;
}

const DEPRECATED_TERMS = [
  ["door (retired surface concept)", /\bdoors?\b/gi],
  ["NLQ", /\bnlq\b/gi],
  ["grandfathered", /\bgrandfather\w*/gi],
  ["manual pin", /\bmanual pins?\b/gi],
  ["defineDoor etc.", /\b(?:defineDoor|registerDoors|handDoor)\b/g],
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
      else if (entry.isFile())
        out.push(path.relative(root, full).split(path.sep).join("/"));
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
      if (name === "SupraDoc" || name === "SupraPub")
        label = "COO — TekHub stewards runtime";
      if (name === "SupraSet" || name === "SupraReg")
        label = "CTO (substrate steward)";
      capabilities.push([name, hub, label || owners[hub]]);
    }
  }
  const onRecord = countMatch ? Number(countMatch[1]) : capabilities.length;
  return { capabilities, onRecord };
}
export function collectDashboard({
  repoRoot = process.cwd(),
  openPrs = null,
  openIssues = null,
  mergedPrs = null,
  asOf = null,
  liveProofEvidence = null,
  deliveryComplete = true,
  openWorkComplete = true,
} = {}) {
  const root = path.resolve(repoRoot);
  const sourceAvailability = {
    docs: fs.existsSync(path.join(root, "docs")),
    src: fs.existsSync(path.join(root, "src")),
    tests: fs.existsSync(path.join(root, "tests")),
    capabilityCatalogue: fs.existsSync(
      path.join(root, "docs/supra/suprahub.md"),
    ),
    capabilitySources: fs.existsSync(path.join(root, "src/supra")),
  };
  const docsAll = walkFiles(root, "docs");
  const docsMd = docsAll.filter((f) => f.endsWith(".md"));
  const liveDocs = docsMd.filter(
    (f) =>
      !f.startsWith("docs/architecture/survey/") &&
      !f.startsWith("docs/architecture/adr/"),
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
  const doorFileList = srcFiles.filter((f) =>
    /^src\/supra\/[^/]+\/doors\//.test(f),
  );
  const doorDirs = new Set(
    doorFileList.map((f) => f.split("/").slice(0, 4).join("/")),
  );
  const doorFiles = doorFileList.length;
  deprecated[0].note = `${doorDirs.size} directories · ${doorFiles} files in tree`;
  const nlqNamedSrc = srcFiles.filter((f) =>
    /nlq/i.test(path.posix.basename(f)),
  );
  const nlqNamedTests = testFiles.filter((f) =>
    /nlq/i.test(path.posix.basename(f)),
  );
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
  const terminologyFile = path.join(
    root,
    "docs/architecture/foundations/terminology/README.md",
  );
  let canonicalTerms = null;
  if (fs.existsSync(terminologyFile)) {
    const match = fs
      .readFileSync(terminologyFile, "utf8")
      .match(/\*\*(\d+) canonical terms\*\*/);
    if (match) canonicalTerms = Number(match[1]);
  }
  const { capabilities, onRecord } = parseCapabilities(root);
  const clo = (openPrs || []).filter((pr) =>
    (pr.labels || []).some(
      (l) => (typeof l === "string" ? l : l.name) === "lane:clo-arsi",
    ),
  );
  const residency = collectResidency(
    root,
    capabilities,
    srcFiles,
    sourceAvailability,
  );
  const deprecation = collectDeprecation(
    root,
    srcFiles,
    testFiles,
    sourceAvailability,
  );
  const generation = collectGeneration(root, srcFiles, sourceAvailability);
  const gateway = collectGateway(root, srcFiles, sourceAvailability);
  const capabilityScorecard = collectCapabilityScorecard({
    root,
    capabilities,
    srcFiles,
    openPrs,
    mergedPrs,
    evidenceComplete: deliveryComplete && openWorkComplete,
  });
  const backlog = collectBacklog(
    openIssues,
    openPrs,
    asOf,
    null,
    openWorkComplete,
  );
  const gapInventory = collectGapInventory({
    residency,
    deprecation,
    generation,
    gateway,
  });
  return {
    asOf,
    sourceAvailability,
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
    doorArtifacts: { files: doorFiles, directories: doorDirs.size },
    nlqArtifacts: {
      files: nlqUnionSrc.length,
      directories: nlqDirList.length,
      dirs: nlqDirList.length,
      filesUnderDirs: nlqFilesUnderDirs.length,
      namedFilesSrc: nlqNamedSrc.length,
      namedFilesTests: nlqNamedTests.length,
    },
    openPrsFleet:
      openWorkComplete && Array.isArray(openPrs) ? openPrs.length : null,
    openPrsClo: openWorkComplete && Array.isArray(openPrs) ? clo.length : null,
    openPrsCloNumbers:
      openWorkComplete && Array.isArray(openPrs)
        ? clo.map((pr) => pr.number).filter(Boolean)
        : null,
    capabilities,
    capabilitiesTotal: capabilities.length,
    capabilitiesOnRecord: onRecord,
    capabilityScorecard,
    capabilityDeliveryEvidenceComplete:
      deliveryComplete &&
      openWorkComplete &&
      Array.isArray(openPrs) &&
      Array.isArray(mergedPrs),
    residency,
    deprecation,
    generation,
    gateway,
    backlog,
    gapInventory,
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
        : {
            verdict: "not recorded",
            leg: "not recorded",
            counts: {},
            gaps: [],
          },
  };
}

const UNKNOWN = "not recorded";

function collectResidency(root, capabilities, srcFiles, sourceAvailability) {
  return {
    source: "src/supra/<capability>/",
    sourceAvailable: sourceAvailability.capabilitySources,
    capabilities: capabilities.map(([name, hub, owner]) => {
      const home = `src/supra/${name.toLowerCase()}/`;
      const residentSourceFiles = sourceAvailability.capabilitySources
        ? srcFiles.filter((file) => file.startsWith(home)).length
        : null;
      return {
        name,
        hub,
        owner,
        home,
        residentSourceFiles,
        ownedFiles: null,
        conformance: null,
        reason: sourceAvailability.capabilitySources
          ? "A complete machine-readable file-ownership inventory is not recorded; files in the home alone do not establish the denominator."
          : "The src/supra capability source tree is absent.",
      };
    }),
    conformance: null,
    reason:
      "The repository has no complete machine-readable capability file-ownership inventory.",
  };
}

function collectDeprecation(root, srcFiles, testFiles, sourceAvailability) {
  const complete = sourceAvailability.src && sourceAvailability.tests;
  const codeReferences = complete
    ? deprecatedTotalsForCollector(root, DEPRECATED_TERMS, srcFiles, testFiles)
        .code
    : null;
  const byTerm = DEPRECATED_TERMS.map(([term, pattern]) => {
    const src = sourceAvailability.src
      ? countMatchesFromFiles(root, srcFiles, pattern)
      : null;
    const tests = sourceAvailability.tests
      ? countMatchesFromFiles(root, testFiles, pattern)
      : null;
    return { term, src, tests };
  });
  return {
    source: "registered deprecated-term patterns scanned in src/ and tests/",
    sourceAvailable: complete,
    codeReferences,
    byTerm,
    reason: complete
      ? null
      : "The src/ and tests/ source trees are both required for a complete code-reference count.",
  };
}

function countMatchesFromFiles(root, files, pattern) {
  let occurrences = 0;
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    occurrences += [...text.matchAll(pattern)].length;
  }
  return occurrences;
}

function deprecatedTotalsForCollector(root, terms, srcFiles, testFiles) {
  const count = (files) =>
    terms.reduce(
      (sum, [, pattern]) => sum + countMatchesFromFiles(root, files, pattern),
      0,
    );
  return {
    code: count([...srcFiles, ...testFiles]),
  };
}

function collectGeneration(root, srcFiles, sourceAvailability) {
  const generatorPath = "scripts/generate/operations/generate-operations.mjs";
  const generatedCataloguePath = "src/supra/suprareg/operations.generated.ts";
  const generatedFiles = sourceAvailability.capabilitySources
    ? srcFiles.filter(
        (file) =>
          file.endsWith(".generated.ts") ||
          fs
            .readFileSync(path.join(root, file), "utf8")
            .startsWith("// @generated"),
      )
    : null;
  const definitionFiles = sourceAvailability.capabilitySources
    ? srcFiles.filter((file) => /\/definitions?\//i.test(file))
    : null;
  const generatorPresent = fs.existsSync(path.join(root, generatorPath));
  const cataloguePresent = fs.existsSync(
    path.join(root, generatedCataloguePath),
  );
  return {
    source: `${generatorPath} and ${generatedCataloguePath}`,
    generatorPresent,
    cataloguePresent,
    generatedArtifactFiles: generatedFiles?.length ?? null,
    definitionFiles: definitionFiles?.length ?? null,
    coverage: null,
    reason:
      generatorPresent && cataloguePresent
        ? "No complete machine-readable inventory joins capability definitions to all generated and hand-written surfaces."
        : `Generation evidence is incomplete: ${!generatorPresent ? "generator source absent" : ""}${!generatorPresent && !cataloguePresent ? "; " : ""}${!cataloguePresent ? "generated catalogue absent" : ""}.`,
  };
}

function collectGateway(root, srcFiles, sourceAvailability) {
  const gatewayPath = "src/supra/supravia/gateway/defineOperation.ts";
  const generatedCataloguePath = "src/supra/suprareg/operations.generated.ts";
  const gatewayPresent = fs.existsSync(path.join(root, gatewayPath));
  const cataloguePresent = fs.existsSync(
    path.join(root, generatedCataloguePath),
  );
  const handBuiltSurfaceFiles = sourceAvailability.capabilitySources
    ? srcFiles.filter((file) => /^src\/supra\/[^/]+\/doors\//.test(file)).length
    : null;
  return {
    source: `${gatewayPath}, ${generatedCataloguePath}, and src/supra/*/doors/`,
    gatewayPresent,
    cataloguePresent,
    handBuiltSurfaceFiles,
    operationCoverage: null,
    reason:
      gatewayPresent && cataloguePresent
        ? "The repository has no complete operation inventory joined to gateway registrations."
        : `Gateway evidence is incomplete: ${!gatewayPresent ? "gateway source absent" : ""}${!gatewayPresent && !cataloguePresent ? "; " : ""}${!cataloguePresent ? "generated operation catalogue absent" : ""}.`,
  };
}

function collectCapabilityScorecard({
  root,
  capabilities,
  srcFiles,
  openPrs,
  mergedPrs,
  evidenceComplete,
}) {
  const apiEvidenceAvailable =
    evidenceComplete && Array.isArray(openPrs) && Array.isArray(mergedPrs);
  const allPulls = [...(mergedPrs || []), ...(openPrs || [])];
  return capabilities.map(([name, hub, owner]) => {
    const home = `src/supra/${name.toLowerCase()}`;
    const docPath = `docs/supra/${name.toLowerCase()}.md`;
    const sourceHomeExists = fs.existsSync(path.join(root, home));
    const residentSourceFiles = sourceHomeExists
      ? srcFiles.filter((file) => file.startsWith(`${home}/`)).length
      : sourceAvailabilityForFiles(srcFiles, root)
        ? 0
        : null;
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const capabilityMention = new RegExp(`\\b${escapedName}\\b`, "i");
    const attributed = apiEvidenceAvailable
      ? allPulls.filter(
          (pull) =>
            capabilityMention.test(pull.title || "") ||
            new RegExp(`(?:capability\\s*:\\s*)${escapedName}\\b`, "i").test(
              pull.body || "",
            ),
        )
      : null;
    const mergedCount = apiEvidenceAvailable
      ? attributed.filter((pull) => Boolean(pull.merged_at)).length
      : null;
    const openCount = apiEvidenceAvailable
      ? attributed.filter((pull) => !pull.merged_at).length
      : null;
    return {
      name,
      hub,
      owner,
      capabilityDocument: fs.existsSync(path.join(root, docPath))
        ? docPath
        : UNKNOWN,
      sourceHome: sourceHomeExists ? home : UNKNOWN,
      residentSourceFiles,
      maturity: UNKNOWN,
      maturityReason:
        "No per-capability maturity assessment is recorded in the repository.",
      goals: UNKNOWN,
      goalsReason:
        "No per-capability target record is available in the measures registry.",
      delivery: apiEvidenceAvailable
        ? `${mergedCount} merged / ${openCount} open PR(s) with an exact capability name in the title or Capability field; this is explicit attribution, not a complete delivery outcome.`
        : UNKNOWN,
      mergedPullRequests: apiEvidenceAvailable ? mergedCount : null,
      openPullRequests: apiEvidenceAvailable ? openCount : null,
      deliveryEvidence: attributed
        ? attributed.map((pull) => ({
            number: pull.number,
            url: pull.url || pull.html_url || null,
          }))
        : null,
    };
  });
}

function sourceAvailabilityForFiles(files, root) {
  return fs.existsSync(path.join(root, "src/supra")) && Array.isArray(files);
}

export function collectBacklog(
  openIssues,
  openPrs,
  asOf = null,
  flow = null,
  sourceComplete = true,
) {
  if (
    !Array.isArray(openIssues) ||
    !Array.isArray(openPrs) ||
    !sourceComplete
  ) {
    return {
      openIssues: null,
      openPullRequests: null,
      total: null,
      ageBands: null,
      blocked: null,
      inflow: null,
      outflow: null,
      reason: sourceComplete
        ? "GitHub open issues and pull requests were not both supplied."
        : "GitHub pagination was incomplete for open issues or pull requests.",
      blockedReason: "Blocked-work labels were not supplied.",
      flowReason: "GitHub created/closed-window evidence was not supplied.",
    };
  }
  const items = [
    ...openIssues.map((item) => ({ ...item, kind: "issue" })),
    ...openPrs.map((item) => ({ ...item, kind: "pull request" })),
  ];
  const asOfMs = Date.parse(asOf || new Date().toISOString());
  const completeDates = items.every((item) =>
    Number.isFinite(Date.parse(item.created_at || "")),
  );
  const ageBands = completeDates
    ? { "0-6 days": 0, "7-30 days": 0, "31+ days": 0 }
    : null;
  if (ageBands) {
    for (const item of items) {
      const days = Math.max(
        0,
        Math.floor((asOfMs - Date.parse(item.created_at)) / 86400000),
      );
      if (days < 7) ageBands["0-6 days"] += 1;
      else if (days < 31) ageBands["7-30 days"] += 1;
      else ageBands["31+ days"] += 1;
    }
  }
  const labels = items.flatMap((item) =>
    (item.labels || []).map((label) =>
      typeof label === "string" ? label : label.name,
    ),
  );
  const hasBlockedLabel = labels.some(
    (label) => label?.toLowerCase() === "blocked",
  );
  const blocked = hasBlockedLabel
    ? items.filter((item) =>
        (item.labels || []).some(
          (label) =>
            (typeof label === "string" ? label : label.name)?.toLowerCase() ===
            "blocked",
        ),
      ).length
    : null;
  return {
    openIssues: openIssues.length,
    openPullRequests: openPrs.length,
    total: items.length,
    ageBands,
    blocked,
    inflow: flow?.complete ? flow.inflow : null,
    outflow: flow?.complete ? flow.outflow : null,
    reason: ageBands
      ? null
      : "At least one open item has no usable created_at timestamp.",
    blockedReason: hasBlockedLabel
      ? null
      : "No canonical blocked label appears in the fetched open work.",
    flowReason: flow?.complete
      ? null
      : flow?.reason ||
        "Complete created/closed-window evidence is not recorded.",
    source: "GitHub open issues and pull requests APIs",
  };
}

export function collectGapInventory({
  residency,
  deprecation,
  generation,
  gateway,
}) {
  return [
    {
      category: "Residency",
      measureId: "capability.residency-conformance",
      evidence: residency.reason,
      value: residency.conformance,
      reason: residency.reason,
      source: residency.source,
    },
    {
      category: "Deprecation",
      measureId: "convergence.deprecated-code-references",
      evidence: deprecation.sourceAvailable
        ? `${deprecation.codeReferences} deprecated code references found by the registered scan.`
        : UNKNOWN,
      value: deprecation.codeReferences,
      reason:
        deprecation.reason ||
        "The reported figure is the measured current scan.",
      source: deprecation.source,
    },
    {
      category: "Generation",
      measureId: "generation.definition-coverage",
      evidence: `${generation.generatedArtifactFiles ?? UNKNOWN} generated artifacts; ${generation.definitionFiles ?? UNKNOWN} definition-path files.`,
      value: null,
      reason: generation.reason,
      source: generation.source,
    },
    {
      category: "Gateway",
      measureId: "gateway.operation-coverage",
      evidence:
        gateway.handBuiltSurfaceFiles === null
          ? UNKNOWN
          : `${gateway.handBuiltSurfaceFiles} files remain under src/supra/*/doors/.`,
      value: gateway.handBuiltSurfaceFiles,
      reason: gateway.reason,
      source: gateway.source,
    },
    {
      category: "Conformance",
      measureId: "conformance.framework-process-gaps",
      evidence: UNKNOWN,
      value: null,
      reason:
        "No complete machine-readable framework/process conformance inventory is recorded.",
      source: "Framework and process evidence inventory",
    },
    {
      category: "Convergence",
      measureId: "convergence.duplicate-home-census",
      evidence: UNKNOWN,
      value: null,
      reason:
        "No complete machine-readable capability ownership and duplicate-home inventory is recorded.",
      source: "Capability ownership and home inventory",
    },
    {
      category: "Optimization",
      measureId: "optimization.before-after-evidence",
      evidence: UNKNOWN,
      value: null,
      reason:
        "No machine-readable optimization before/after evidence register is recorded.",
      source: "Optimization evidence register",
    },
  ];
}

export function collectRegisteredMeasures({
  asOf,
  prs = null,
  dashboard = {},
  medianMergeHours = null,
  deliveryComplete = true,
}) {
  validateMeasureRegistry(SCORECARD_MEASURES);
  const readings = [];
  const decisive = (prs || []).filter((pull) =>
    ["pass", "fail"].includes(pull.firstPass),
  );
  const passes = decisive.filter((pull) => pull.firstPass === "pass").length;
  const failures = decisive.length - passes;
  const mergeHours =
    medianMergeHours ??
    medianHours(
      (prs || [])
        .filter((pull) => pull.created_at && pull.merged_at)
        .map(
          (pull) =>
            (Date.parse(pull.merged_at) - Date.parse(pull.created_at)) /
            3600000,
        ),
    );
  const values = new Map([
    [
      "delivery.merged-prs",
      {
        value: Array.isArray(prs) && deliveryComplete ? prs.length : null,
        reason: deliveryComplete
          ? null
          : "GitHub pull request pagination or cap was incomplete.",
      },
    ],
    [
      "delivery.first-pass-rate",
      {
        value:
          deliveryComplete && decisive.length
            ? (passes * 100) / decisive.length
            : null,
        numerator: passes,
        denominator: deliveryComplete ? decisive.length || null : null,
        reason: !deliveryComplete
          ? "GitHub pull request evidence was incomplete."
          : decisive.length
            ? null
            : "No decisive first-pass check result was collected.",
      },
    ],
    [
      "delivery.first-pass-pass-count",
      { value: Array.isArray(prs) && deliveryComplete ? passes : null },
    ],
    [
      "delivery.first-pass-fail-count",
      { value: Array.isArray(prs) && deliveryComplete ? failures : null },
    ],
    [
      "delivery.first-pass-unknown-count",
      {
        value:
          Array.isArray(prs) && deliveryComplete
            ? prs.length - decisive.length
            : null,
      },
    ],
    [
      "delivery.median-time-to-merge",
      {
        value: deliveryComplete ? mergeHours : null,
        reason: deliveryComplete
          ? null
          : "GitHub pull request evidence was incomplete.",
      },
    ],
    [
      "backlog.open-work",
      {
        value: dashboard.backlog?.total ?? null,
        reason: dashboard.backlog?.reason,
      },
    ],
    [
      "backlog.open-issues",
      {
        value: dashboard.backlog?.openIssues ?? null,
        reason: dashboard.backlog?.reason,
      },
    ],
    [
      "backlog.open-pull-requests",
      {
        value: dashboard.backlog?.openPullRequests ?? null,
        reason: dashboard.backlog?.reason,
      },
    ],
    [
      "backlog.inflow",
      {
        value: dashboard.backlog?.inflow ?? null,
        reason: dashboard.backlog?.flowReason,
      },
    ],
    [
      "backlog.outflow",
      {
        value: dashboard.backlog?.outflow ?? null,
        reason: dashboard.backlog?.flowReason,
      },
    ],
    [
      "backlog.age-distribution",
      {
        value: dashboard.backlog?.ageBands ?? null,
        reason: dashboard.backlog?.reason,
        evidence: dashboard.backlog?.source,
      },
    ],
    [
      "backlog.blocked-work",
      {
        value: dashboard.backlog?.blocked ?? null,
        reason: dashboard.backlog?.blockedReason,
        evidence: dashboard.backlog?.source,
      },
    ],
    [
      "convergence.deprecated-code-references",
      {
        value: dashboard.deprecation?.codeReferences ?? null,
        reason: dashboard.deprecation?.reason,
        evidence: dashboard.deprecation?.source,
      },
    ],
    [
      "capability.residency-conformance",
      {
        value: dashboard.residency?.conformance ?? null,
        reason: dashboard.residency?.reason,
      },
    ],
    [
      "capability.resident-source-files",
      {
        value: null,
        reason:
          "Per-capability file counts are evidence only; a summed total is not a conformance measure.",
        evidence: dashboard.residency?.capabilities || null,
      },
    ],
    [
      "generation.definition-coverage",
      {
        value: dashboard.generation?.coverage ?? null,
        reason: dashboard.generation?.reason,
      },
    ],
    [
      "gateway.operation-coverage",
      {
        value: dashboard.gateway?.operationCoverage ?? null,
        reason: dashboard.gateway?.reason,
      },
    ],
    [
      "agentic.capability-proof",
      {
        value: null,
        reason:
          "No joined per-capability agentic identity and live-proof inventory is recorded.",
      },
    ],
    [
      "conformance.framework-process-gaps",
      {
        value: null,
        reason:
          "No complete machine-readable framework/process conformance inventory is recorded.",
      },
    ],
    [
      "convergence.duplicate-home-census",
      {
        value: null,
        reason: "No complete owned-file and duplicate-home census is recorded.",
      },
    ],
    [
      "optimization.before-after-evidence",
      {
        value: null,
        reason:
          "No machine-readable optimization before/after evidence register is recorded.",
      },
    ],
    [
      "delivery.capability-attributed-prs",
      {
        value: dashboard.capabilityDeliveryEvidenceComplete
          ? new Set(
              (dashboard.capabilityScorecard || []).flatMap((capability) =>
                (capability.deliveryEvidence || []).map((pull) => pull.number),
              ),
            ).size
          : null,
        reason: dashboard.capabilityDeliveryEvidenceComplete
          ? "Exact title/Capability-field attribution; not a complete delivery outcome."
          : "Complete GitHub pull request evidence was not available for capability attribution.",
        evidence: dashboard.capabilityScorecard || null,
      },
    ],
    [
      "framework.registered-measures",
      {
        value: SCORECARD_MEASURES.filter(
          (measure) => measure.frameworkRefs.length > 0,
        ).length,
        numerator: SCORECARD_MEASURES.filter(
          (measure) => measure.frameworkRefs.length > 0,
        ).length,
        denominator: SCORECARD_MEASURES.length,
      },
    ],
  ]);
  for (const measure of SCORECARD_MEASURES) {
    const collected = values.get(measure.id) || { value: null };
    const value = collected.value ?? null;
    readings.push({
      id: measure.id,
      value,
      numerator: collected.numerator ?? (value === null ? null : value),
      denominator: collected.denominator ?? (value === null ? null : 1),
      reason:
        collected.reason ||
        (value === null ? "Source evidence is not recorded." : null),
      collectedAt: asOf || new Date().toISOString(),
      evidence: collected.evidence || measure.source,
    });
  }
  return readings;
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
      const snapshotPath = path.join(archiveDir, json);
      const snapshot =
        files.includes(json) && fs.existsSync(snapshotPath)
          ? JSON.parse(fs.readFileSync(snapshotPath, "utf8"))
          : null;
      return {
        file,
        json: files.includes(json) ? json : null,
        date: file.slice(14, 24),
        measures: Array.isArray(snapshot?.measures) ? snapshot.measures : null,
      };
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
  const closedPrs = prList.items.filter(
    (pr) =>
      pr.closed_at &&
      inWindow(pr.closed_at, startIso, endIso) &&
      pr.base &&
      pr.base.ref === "main",
  );
  const closedPullsInWindow = prList.items.filter((pr) =>
    inWindow(pr.closed_at, startIso, endIso),
  );
  const mergedPrs = closedPrs.filter(
    (pr) => pr.merged_at && inWindow(pr.merged_at, startIso, endIso),
  );
  if (mergedPrs.length > MAX_PRS)
    truncated.push(`merged PRs (capped at ${MAX_PRS})`);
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
      const verdict = classifyCheckRuns(
        commitRuns[commitRuns.length - 1].runs,
        required,
      );
      if (verdict === "pass" || verdict === "fail") break;
    }
    prs.push({
      number: pr.number,
      title: pr.title || "",
      url: pr.html_url,
      firstPass: firstPassForCommits(commitRuns, required),
      created_at: pr.created_at,
      merged_at: pr.merged_at,
      closed_at: pr.closed_at,
      body: pr.body || "",
    });
  }

  const closedList = await listAll(
    `/repos/${repo}/issues?state=closed&per_page=100`,
    token,
  );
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
      created_at: i.created_at,
      closed_at: i.closed_at,
    }));

  const openList = await listAll(
    `/repos/${repo}/issues?state=open&per_page=100`,
    token,
  );
  if (openList.truncated) truncated.push("open issue list");
  const openIssues = openList.items
    .filter((i) => !i.pull_request)
    .map((i) => ({
      number: i.number,
      title: i.title || "",
      url: i.html_url,
      labels: (i.labels || []).map((l) => l.name),
      created_at: i.created_at,
    }));

  const openPrList = await listAll(
    `/repos/${repo}/pulls?state=open&per_page=100`,
    token,
  );
  if (openPrList.truncated) truncated.push("open PR list");
  const createdInWindow = await listAll(
    `/search/issues?q=${encodeURIComponent(`repo:${repo} created:${windowStart}..${windowEnd}`)}&per_page=100`,
    token,
  );
  if (createdInWindow.truncated || createdInWindow.incomplete) {
    truncated.push("created work item search");
  }

  const runList = await listAll(
    `/repos/${repo}/actions/runs?created=%3E${encodeURIComponent(startIso)}&per_page=100`,
    token,
  );
  if (runList.truncated) truncated.push("workflow run list");
  let minutes = 0;
  let completeRunTimings = true;
  for (const run of runList.items) {
    if (run.status === "completed") {
      const startedAt = Date.parse(run.run_started_at || "");
      const endedAt = Date.parse(run.updated_at || "");
      if (
        !Number.isFinite(startedAt) ||
        !Number.isFinite(endedAt) ||
        endedAt < startedAt
      ) {
        completeRunTimings = false;
      } else {
        minutes += (endedAt - startedAt) / 60000;
      }
    }
  }
  const ciMinutes =
    runList.truncated || !completeRunTimings ? null : Math.round(minutes);

  const mainList = await listAll(
    `/repos/${repo}/commits?sha=main&since=${encodeURIComponent(startIso)}&until=${encodeURIComponent(endIso)}&per_page=100`,
    token,
  );
  if (mainList.truncated) truncated.push("main commit list");
  if (mainList.items.length > MAX_MAIN_COMMITS) {
    truncated.push(`main commits (capped at ${MAX_MAIN_COMMITS})`);
  }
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
  const postMerge =
    mainList.truncated || mainList.items.length > MAX_MAIN_COMMITS
      ? null
      : mainPass + mainFail > 0
        ? { total: mainPass + mainFail, red: mainFail }
        : null;

  const adrList = await listAll(
    `/repos/${repo}/commits?path=docs/architecture/adr/&since=${encodeURIComponent(startIso)}&until=${encodeURIComponent(endIso)}&per_page=100`,
    token,
  );
  if (adrList.truncated) truncated.push("ADR commit list");

  const dashboard = collectDashboard({
    repoRoot,
    openPrs: openPrList.items,
    openIssues,
    mergedPrs: prs,
    asOf: windowEnd,
    deliveryComplete: !prList.truncated && mergedPrs.length <= MAX_PRS,
    openWorkComplete: !openList.truncated && !openPrList.truncated,
  });
  const history = archiveHistory(archiveDir);
  const flowComplete =
    !prList.truncated &&
    !closedList.truncated &&
    !openList.truncated &&
    !openPrList.truncated &&
    !createdInWindow.truncated &&
    !createdInWindow.incomplete &&
    createdInWindow.totalCount !== null;
  dashboard.backlog = collectBacklog(openIssues, openPrList.items, endIso, {
    complete: flowComplete,
    inflow: createdInWindow.totalCount,
    outflow: closedPullsInWindow.length + issues.length,
    reason: flowComplete
      ? null
      : "GitHub pagination was incomplete for the reporting window's created or closed work.",
  });
  const timeToMergeMedianHours = medianHours(
    prs
      .filter((pr) => pr.created_at && pr.merged_at)
      .map(
        (pr) =>
          (Date.parse(pr.merged_at) - Date.parse(pr.created_at)) / 3600000,
      ),
  );
  dashboard.measures = collectRegisteredMeasures({
    asOf: endIso,
    prs,
    dashboard,
    medianMergeHours: timeToMergeMedianHours,
    deliveryComplete: !prList.truncated && mergedPrs.length <= MAX_PRS,
  });
  dashboard.trend = history.flatMap((entry) =>
    (entry.measures || [])
      .filter(
        (measure) => measure.id === "convergence.deprecated-code-references",
      )
      .map((measure) => ({
        asOf: entry.date,
        label: measure.label,
        value: measure.value ?? null,
        source: measure.source,
      })),
  );
  dashboard.trend.push({
    asOf: windowEnd,
    label: "Deprecated code references",
    value:
      dashboard.measures.find(
        (measure) => measure.id === "convergence.deprecated-code-references",
      )?.value ?? null,
    source: "Current repository scan",
  });
  let dated = `org-dashboard-${windowEnd}.html`;
  if (history.some((h) => h.file === dated)) {
    dated = `org-dashboard-${windowEnd}-${endIso.replace(/[:.]/g, "-")}.html`;
  }
  const datedJson = dated.replace(/\.html$/, ".json");
  dashboard.history = [
    ...history,
    { file: dated, json: datedJson, date: windowEnd },
  ];
  const input = {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated,
    ciMinutes,
    postMerge,
    adrCommits: adrList.truncated ? null : adrList.items.length,
    templateAdoption:
      !prList.truncated && mergedPrs.length <= MAX_PRS
        ? {
            adopted: prs.filter((p) => usesTemplate(p.body)).length,
            total: prs.length,
          }
        : null,
    journeyCoverage: closedList.truncated
      ? null
      : {
          withJourney: issues.filter((i) => hasJourney(i.body)).length,
          total: issues.length,
        },
    dashboard,
    history: dashboard.history,
    measures: dashboard.measures,
    timeToMergeMedianHours,
  };
  dashboard.history = [
    ...history,
    {
      file: dated,
      json: datedJson,
      date: windowEnd,
      measures: dashboard.measures,
    },
  ];
  input.history = dashboard.history;
  const dashboardResult = {
    markdown: buildScorecard(input),
    html: buildOrgDashboardHtml(input),
    snapshot: buildOrgDashboardSnapshot(input),
    index: buildScorecardIndex({
      history: dashboard.history,
      windowStart,
      windowEnd,
      generatedAt: endIso,
    }),
  };
  return {
    ...dashboardResult,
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
    const value = () =>
      arg.includes("=") ? arg.split("=").slice(1).join("=") : argv[++i];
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
    console.error(
      "GH_TOKEN (or GITHUB_TOKEN) is required; scorecard not posted.",
    );
    process.exit(1);
  }
  const repo = args.repo || process.env.REPO || "Qunsultant/cfagent";
  const epic = args.epic || process.env.EPIC || "1872";
  const post = args.post || process.env.POST === "true";
  const repoRoot = path.resolve(
    args.repoRoot || process.env.REPO_ROOT || process.cwd(),
  );
  const archiveDir = args.htmlDir ? path.resolve(args.htmlDir) : null;
  const result = await collect({
    repo,
    token,
    windowDays: args.windowDays,
    repoRoot,
    archiveDir,
  });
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
    const require = createRequire(import.meta.url);
    const echartsBundle = require.resolve("echarts/dist/echarts.min.js");
    fs.copyFileSync(echartsBundle, path.join(archiveDir, "echarts.min.js"));
    fs.writeFileSync(path.join(archiveDir, result.dated), result.html, {
      flag: "wx",
    });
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
