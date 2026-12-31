// Scorecard rendering (#1893, #8758 slice 5): extracted from governance-scorecard.mjs.
import { escapeHtml, medianHours, TYPE_LABELS } from "./core.mjs";
import {
  buildExecutiveChartOptions,
  buildOrgDashboardHtml as buildExecutiveDashboardHtml,
  buildOrgDashboardSnapshot as buildExecutiveDashboardSnapshot,
} from "./executive-render.mjs";
export function countByLabel(items, labels) {
  const counts = {};
  for (const label of labels) counts[label] = 0;
  for (const item of items || []) {
    for (const label of item.labels || []) {
      if (label in counts) counts[label] += 1;
    }
  }
  return counts;
}

export function pct(n, d) {
  if (!d) return "not recorded";
  return `${((100 * n) / d).toFixed(1)}%`;
}

// Structured scorecard data: one source of truth for the markdown and
// HTML renderers. Optional inputs (ciMinutes, postMerge, adrCommits,
// templateAdoption, journeyCoverage) render as "not recorded" when
// absent, so older callers still produce a valid scorecard.
export function buildScorecardData(input) {
  const {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated,
    ciMinutes = null,
    postMerge = null,
    adrCommits = null,
    templateAdoption = null,
    journeyCoverage = null,
    dashboard = null,
    history = [],
  } = input;
  const pass = prs.filter((p) => p.firstPass === "pass").length;
  const fail = prs.filter((p) => p.firstPass === "fail").length;
  const unknown = prs.filter((p) => p.firstPass === "unknown").length;
  const decisive = pass + fail;
  const ledgerCount = issues.filter((i) => i.ledger).length;
  const closedCounts = countByLabel(issues, TYPE_LABELS);
  const openCounts = countByLabel(openIssues, TYPE_LABELS);
  const failedPrs = prs.filter((p) => p.firstPass === "fail");
  const unknownPrs = prs.filter((p) => p.firstPass === "unknown");
  const noLedger = issues.filter((i) => !i.ledger).slice(0, 20);
  const noLedgerExtra =
    issues.filter((i) => !i.ledger).length - noLedger.length;
  const mergeHours = prs
    .filter((p) => p.created_at && p.merged_at)
    .map((p) => (Date.parse(p.merged_at) - Date.parse(p.created_at)) / 3600000);
  return {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated: truncated || [],
    pass,
    fail,
    unknown,
    decisive,
    ledgerCount,
    closedCounts,
    openCounts,
    failedPrs,
    unknownPrs,
    noLedger,
    noLedgerExtra,
    timeToMergeMedianHours: medianHours(mergeHours),
    ciMinutes,
    postMerge,
    adrCommits,
    templateAdoption,
    journeyCoverage,
    dashboard,
    history,
  };
}

export function buildScorecard(input) {
  const d = buildScorecardData(input);
  const lines = [];
  lines.push("<!-- governance-scorecard -->");
  lines.push("# Governance scorecard (COBIT balanced scorecard)");
  lines.push("");
  lines.push(
    `Window: ${d.windowStart} to ${d.windowEnd} (merged/closed in window, base main).`,
  );
  lines.push(
    "Mapping: docs/operations/cobit-balanced-scorecard.md. Every number traces to a link; gaps are stated, not filled.",
  );
  lines.push("");
  lines.push("## Financial — value for governance effort (EDM02, EDM04, APO)");
  lines.push("");
  lines.push(`- Delivery volume: ${d.prs.length} merged PRs in window.`);
  lines.push(
    `- Closed in window: ${TYPE_LABELS.map((l) => `${l} ${d.closedCounts[l]}`).join(", ")}.`,
  );
  lines.push(
    `- Open backlog: ${TYPE_LABELS.map((l) => `${l} ${d.openCounts[l]}`).join(", ")} (open issues: ${d.openIssues.length}).`,
  );
  lines.push(
    d.ciMinutes === null
      ? "- CI minutes in window: not recorded."
      : `- CI minutes in window: ${d.ciMinutes} (approx wall-clock across completed workflow runs).`,
  );
  lines.push(
    "- Paid-service costs: not recorded (costs live outside the repo).",
  );
  lines.push("");
  lines.push("## Customer — delivery serving users (DSS, EDM05)");
  lines.push("");
  lines.push("- Merged value: see Financial delivery volume.");
  lines.push(
    d.journeyCoverage === null
      ? "- User-journey coverage: not recorded."
      : `- User-journey coverage: ${d.journeyCoverage.withJourney} of ${d.journeyCoverage.total} closed issues carry a non-empty User journey section (${pct(d.journeyCoverage.withJourney, d.journeyCoverage.total)}).`,
  );
  lines.push("");
  lines.push("## Internal process — how well the machine runs (BAI, MEA01)");
  lines.push("");
  lines.push(
    `- Merged PRs: ${d.prs.length} (first-pass pass ${d.pass}, fail ${d.fail}, unknown ${d.unknown}).`,
  );
  lines.push(
    `- First-pass rate: ${pct(d.pass, d.prs.length)} of all PRs; ${pct(d.pass, d.decisive)} of decisive PRs (pass + fail).`,
  );
  lines.push(
    "- Classification: a cancelled-only or incomplete first head is skipped, never counted as a failure; unknown PRs are listed below, not hidden in either rate.",
  );
  if (d.failedPrs.length) {
    lines.push("- First-pass failures:");
    for (const p of d.failedPrs)
      lines.push(`  - [#${p.number}](${p.url}) ${p.title}`);
  }
  if (d.unknownPrs.length) {
    lines.push(
      "- First-pass unknown (no decisive head found within the examined commits):",
    );
    for (const p of d.unknownPrs)
      lines.push(`  - [#${p.number}](${p.url}) ${p.title}`);
  }
  lines.push(
    `- Closed issues in window: ${d.issues.length}; with a Follow-ups ledger: ${d.ledgerCount} (${pct(d.ledgerCount, d.issues.length)}).`,
  );
  if (d.noLedger.length) {
    lines.push("- Closed without a ledger:");
    for (const i of d.noLedger)
      lines.push(`  - [#${i.number}](${i.url}) ${i.title}`);
    if (d.noLedgerExtra > 0) lines.push(`  - ...and ${d.noLedgerExtra} more.`);
  }
  lines.push(
    d.postMerge === null
      ? "- Post-merge red rate: not recorded."
      : `- Post-merge red rate: ${d.postMerge.red} of ${d.postMerge.total} decisive main heads red (${pct(d.postMerge.red, d.postMerge.total)}).`,
  );
  lines.push(
    d.timeToMergeMedianHours === null
      ? "- Time-to-merge: not recorded."
      : `- Time-to-merge: median ${d.timeToMergeMedianHours} hours (issue open to merge).`,
  );
  lines.push("");
  lines.push(
    "## Learning & growth — is the system improving (MEA, BAI08, EDM01)",
  );
  lines.push("");
  lines.push(
    d.adrCommits === null
      ? "- ADRs added in window: not recorded."
      : `- ADRs added in window: ${d.adrCommits} commits touched docs/architecture/adr/.`,
  );
  lines.push(
    d.templateAdoption === null
      ? "- Template adoption: not recorded."
      : `- Template adoption: ${d.templateAdoption.adopted} of ${d.templateAdoption.total} merged PRs use the v2 template shape (${pct(d.templateAdoption.adopted, d.templateAdoption.total)}).`,
  );
  lines.push(
    "- Audit closure: ledger compliance above; backfill count reported when the manual audit runs (not estimated).",
  );
  lines.push("");
  lines.push("## Limits");
  lines.push("");
  lines.push(
    "- Metrics do not prove causation; PR mix is not classified here, so read the failed/unknown lists alongside the rates.",
  );
  lines.push("- Numbers are small; counts always accompany percentages.");
  if (d.truncated.length) {
    lines.push(
      `- Truncated collections (counts are lower bounds): ${d.truncated.join(", ")}.`,
    );
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Historical dashboard helpers are private. The exported dashboard below
// uses only registry definitions and collected evidence.
// ---------------------------------------------------------------------------
const ORG_DASHBOARD_BASELINE = {
  asOf: "2026-12-28",
  estate: { docs: 957, srcFiles: 3221, testFiles: 2822 },
  canonicalTerms: 98,
  deprecated: [
    {
      term: "door (retired surface concept)",
      docs: 2568,
      src: 3400,
      tests: 2478,
      note: "32 directories · 154 files in tree",
    },
    { term: "NLQ", docs: 492, src: 1202, tests: 1084 },
    { term: "grandfathered", docs: 59, src: 44, tests: 47 },
    { term: "manual pin", docs: 27, src: 3, tests: 64 },
    { term: "defineDoor etc.", docs: 70, src: 5, tests: 8 },
    { term: "StockHub", docs: 26, src: 11, tests: 30 },
    { term: "merge window", docs: 53, src: null, tests: null },
    { term: "command registry", docs: 11, src: 6, tests: 9 },
  ],
  vendorMentions: {
    D1: 2362,
    R2: 930,
    Workers: 604,
    "Durable Object": 482,
    Wrangler: 447,
  },
  doorArtifacts: { files: 154, directories: 32 },
  nlqArtifacts: { files: null, directories: null },
  openPrsFleet: 65,
  openPrsClo: 1,
  openPrsCloNumbers: [8027],
  capabilitiesTotal: 34,
  capabilitiesOnRecord: 32,
  capabilities: [
    ["SupraSoc", "BizHub", "CBO"],
    ["SupraMkt", "BizHub", "CBO"],
    ["SupraSku", "BizHub", "CBO"],
    ["SupraExp", "ExpHub", "CPO"],
    ["SupraTik", "OpsHub", "COO"],
    ["SupraExe", "OpsHub", "COO"],
    ["SupraSrv", "OpsHub", "COO"],
    ["SupraDoc", "OpsHub", "COO — TekHub stewards runtime"],
    ["SupraPub", "OpsHub", "COO — TekHub stewards runtime"],
    ["SupraFlo", "TekHub", "CTO"],
    ["SupraQue", "TekHub", "CTO"],
    ["SupraVia", "TekHub", "CTO"],
    ["SupraSet", "TekHub", "CTO (substrate steward)"],
    ["SupraReg", "TekHub", "CTO (substrate steward)"],
    ["SupraTap", "WisHub", "CDO"],
    ["SupraKno", "WisHub", "CDO"],
    ["SupraLin", "WisHub", "CDO"],
    ["SupraRec", "WisHub", "CDO"],
    ["SupraSyn", "RSIHub", "CAIO"],
    ["SupraRSI", "RSIHub", "CAIO"],
    ["SupraPay", "FinHub", "CFO"],
    ["SupraRev", "FinHub", "CFO"],
    ["SupraSub", "FinHub", "CFO"],
    ["SupraPre", "GRCHub", "CLO"],
    ["SupraAud", "GRCHub", "CLO"],
    ["SupraIVV", "GRCHub", "CLO"],
    ["SupraCap", "InvHub", "CIO"],
    ["SupraRes", "InvHub", "CIO"],
    ["SupraSim", "InvHub", "CIO"],
    ["SupraBox", "InvHub", "CIO"],
    ["SupraSec", "SecHub", "CISO"],
    ["SupraWho", "SecHub", "CISO"],
    ["SupraOps", "TekHub", "CTO/TekHub (not yet in suprahub.md)"],
    ["SupraKit", "TekHub", "CTO/TekHub (not yet in suprahub.md)"],
  ],
};

function fmt(n) {
  return n === null || n === undefined
    ? "not recorded"
    : Number(n).toLocaleString("en-US");
}
function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
function deprecatedTotals(rows) {
  const code = rows.reduce((s, d) => s + (d.src || 0) + (d.tests || 0), 0);
  const docs = rows.reduce((s, d) => s + (d.docs || 0), 0);
  return { code, docs, total: code + docs };
}
function normalizeDashboard(input, d) {
  const given = (input && input.dashboard) || {};
  const base = ORG_DASHBOARD_BASELINE;
  const deprecated = given.deprecated || base.deprecated;
  const capabilities = given.capabilities || base.capabilities;
  return {
    asOf: given.asOf || d.windowEnd || base.asOf,
    estate: given.estate || base.estate,
    canonicalTerms: given.canonicalTerms ?? base.canonicalTerms,
    deprecated,
    vendorMentions: given.vendorMentions || base.vendorMentions,
    doorArtifacts: given.doorArtifacts || base.doorArtifacts,
    nlqArtifacts: given.nlqArtifacts || base.nlqArtifacts,
    openPrsFleet: given.openPrsFleet ?? base.openPrsFleet,
    openPrsClo: given.openPrsClo ?? base.openPrsClo,
    openPrsCloNumbers: given.openPrsCloNumbers || base.openPrsCloNumbers,
    capabilities,
    capabilitiesTotal: given.capabilitiesTotal ?? capabilities.length,
    capabilitiesOnRecord:
      given.capabilitiesOnRecord ?? base.capabilitiesOnRecord,
    history: given.history || d.history || [],
    totals: deprecatedTotals(deprecated),
    baselineTotals: deprecatedTotals(base.deprecated),
  };
}
function csuiteRows(dash) {
  const counts = {};
  for (const [, hub] of dash.capabilities) counts[hub] = (counts[hub] || 0) + 1;
  const names = (hub) =>
    dash.capabilities
      .filter((c) => c[1] === hub)
      .map((c) => c[0].replace(/^Supra/, ""))
      .join(" · ");
  return [
    [
      "CEO",
      "OrgHub",
      "0 owned · stewards SupraWay + this dashboard",
      "CSF-0 primary outcome (fully agentic, RSI, eventually ASI platform), platform reading, OKRs, archive, PR-zero, terminology",
      `${fmt(dash.openPrsFleet)} open PRs fleet-wide; ${fmt(dash.doorArtifacts.files)} door artifacts · ${fmt(dash.totals.code)} code refs`,
    ],
    [
      "CBO",
      "BizHub",
      `${counts.BizHub || 0} — ${names("BizHub")}`,
      "Customer & market outcomes",
      "not recorded",
    ],
    [
      "CPO",
      "ExpHub",
      `${counts.ExpHub || 0} — ${names("ExpHub")}`,
      "Schema-generated UI conformance",
      "not recorded",
    ],
    [
      "COO",
      "OpsHub",
      `${counts.OpsHub || 0} — ${names("OpsHub")}`,
      "Execution, scheduling, serve, report generation, delivery; reliability operation",
      "SLO/DORA not recorded; Doc/Pub COO-owned, TekHub stewards runtime",
    ],
    [
      "CTO",
      "TekHub",
      `${counts.TekHub || 0} owned — ${names("TekHub")}`,
      "Fully generated + automated SDLC (CSF-0), gateway-only generation, shared runtime, SupraOps/SupraKit, convergence of retired surfaces",
      `${fmt(dash.doorArtifacts.files)} door artifacts · ${fmt(dash.doorArtifacts.directories)} dirs to zero; Ops/Kit to reconcile into suprahub.md`,
    ],
    [
      "CDO",
      "WisHub",
      `${counts.WisHub || 0} — ${names("WisHub")}`,
      "Data, knowledge, lineage, records",
      "not recorded",
    ],
    [
      "CAIO",
      "RSIHub",
      `${counts.RSIHub || 0} — ${names("RSIHub")}`,
      "Meta-agents generating, coordinating, collaborating, communicating, optimizing daily; reasoning / RSI capability outcomes",
      "not recorded",
    ],
    [
      "CFO",
      "FinHub",
      `${counts.FinHub || 0} — ${names("FinHub")}`,
      "Metering, revenue, unit cost",
      "Financials not recorded",
    ],
    [
      "CLO",
      "GRCHub",
      `${counts.GRCHub || 0} — ${names("GRCHub")}`,
      "Governance, risk, compliance; assurance triad, proof & closure integrity",
      `${fmt(dash.openPrsClo)} open PRs${dash.openPrsCloNumbers.length ? ` (${dash.openPrsCloNumbers.map((n) => `#${n}`).join(", ")})` : ""}`,
    ],
    [
      "CIO",
      "InvHub",
      `${counts.InvHub || 0} — ${names("InvHub")}`,
      "Capital, research, simulation outcomes",
      "not recorded",
    ],
    [
      "CISO",
      "SecHub",
      `${counts.SecHub || 0} — ${names("SecHub")} only`,
      "Security, identity, trust",
      "not recorded",
    ],
  ];
}
function buildLegacyOrgDashboardSnapshot(input) {
  const d = buildScorecardData(input);
  const dash = normalizeDashboard(input, d);
  const door = dash.deprecated.find((x) => x.term.startsWith("door")) || {};
  const nlq = dash.deprecated.find((x) => x.term === "NLQ") || {};
  return {
    dashboard: "OrgHub Operational Excellence Dashboard",
    owner: "CEO / OrgHub",
    version: "baseline v0.1",
    baselineAsOf: ORG_DASHBOARD_BASELINE.asOf,
    asOf: dash.asOf,
    window: { start: d.windowStart, end: d.windowEnd },
    estate: dash.estate,
    canonicalTerms: dash.canonicalTerms,
    canonicalTermsSeed: 9,
    deprecatedLiveReferences: dash.deprecated.map((x) => ({
      term: x.term,
      docs: x.docs,
      src: x.src,
      tests: x.tests,
      code: (x.src || 0) + (x.tests || 0),
      total: (x.docs || 0) + (x.src || 0) + (x.tests || 0),
    })),
    deprecatedTotalMentions: dash.totals.total,
    deprecatedCodeReferences: dash.totals.code,
    deprecatedDocMentions: dash.totals.docs,
    baselineDeprecatedCodeReferences: dash.baselineTotals.code,
    baselineDeprecatedDocMentions: dash.baselineTotals.docs,
    doorActualArtifacts: {
      files: dash.doorArtifacts.files,
      directories: dash.doorArtifacts.directories,
      codeReferences: (door.src || 0) + (door.tests || 0),
      docMentions: door.docs || 0,
    },
    nlq: {
      actualArtifacts: dash.nlqArtifacts,
      codeReferences: (nlq.src || 0) + (nlq.tests || 0),
      docMentions: nlq.docs || 0,
    },
    models: [
      "McKinsey 7S",
      "McKinsey OHI",
      "BCG Bionic Organization",
      "Deloitte Human Capital / Operating Model",
    ],
    csf: {
      anchor: "#csf",
      primary: "#csf-0",
      items: [
        "#csf-0",
        "#csf-1",
        "#csf-2",
        "#csf-3",
        "#csf-4",
        "#csf-5",
        "#csf-6",
      ],
      csf0: "Fully generated, automated, AI-driven SDLC; conforming, converging, adaptive, autonomous agentic platform; Meta agents generating, coordinating, collaborating, communicating, and optimizing daily toward the best investment research, trading, and wealth platform; RSI, eventually ASI",
    },
    industryStandardsModel: {
      anchor: "#standards",
      finding:
        "No single industry standard carries conforming-complying-converging-optimizing as one model; composite adopted, own model not invented",
      spine:
        "COBIT 2019 / CMMI capability-maturity 0-5 (Optimizing = level 5, gated by level 4 measuring/predicting)",
      vocabulary:
        "ISO conformity (adopted requirements) vs compliance (law/regulation/contract); TOGAF conformance levels + architecture compliance reviews",
      converging:
        "EA rationalise-standardise-consolidate; Silos to Standardized Technology to Optimized Core to Business Modularity",
      factors: [
        "value & outcomes",
        "risk, assurance & resilience",
        "people, culture & continual improvement",
        "stakeholders & sustainability",
      ],
      claimed:
        "No certification, maturity level, or proprietary score claimed; platform maturity not assessed",
    },
    anchorIndex: "#anchor-index",
    bsc: {
      anchor: "#bsc",
      perspectives: [
        "#bsc-financial",
        "#bsc-customer",
        "#bsc-internal",
        "#bsc-learning",
      ],
      mergedPrs: d.prs.length,
      firstPassPass: d.pass,
      firstPassFail: d.fail,
      firstPassUnknown: d.unknown,
      closedIssues: d.issues.length,
      ledgerIssues: d.ledgerCount,
      openIssues: d.openIssues.length,
      ciMinutes: d.ciMinutes,
      postMerge: d.postMerge,
      adrCommits: d.adrCommits,
      templateAdoption: d.templateAdoption,
      journeyCoverage: d.journeyCoverage,
      timeToMergeMedianHours: d.timeToMergeMedianHours,
      truncated: d.truncated,
    },
    ownershipVerified:
      "docs/supra/suprahub.md — OpsHub/COO: Exe Tik Srv Doc Pub; TekHub/CTO: Flo Que Via Set Reg + SupraOps/SupraKit; GRCHub/CLO: Pre Aud IVV; SecHub/CISO: Sec Who only",
    supraOne:
      "operating model, docs/supra/supraone.md, effective 2026-12-23 — not a capability, no count change",
    retiredSurfaceDirectories: dash.doorArtifacts.directories,
    retiredSurfaceFiles: dash.doorArtifacts.files,
    vendorDocMentions: dash.vendorMentions,
    capabilities: dash.capabilities,
    capabilitiesTotal: dash.capabilitiesTotal,
    capabilitiesOnRecord: dash.capabilitiesOnRecord,
    capabilityReconciliation:
      dash.capabilitiesTotal === dash.capabilitiesOnRecord
        ? "reconciled"
        : "open",
    openPRsFleet: dash.openPrsFleet,
    openPRsCLO: dash.openPrsClo,
    openPRsCLONumbers: dash.openPrsCloNumbers,
    history: dash.history,
    mechanism: {
      doc: "docs/operations/cobit-balanced-scorecard.md",
      definition: "docs/supra/hubs/orghub.md §6",
      terminology: "docs/architecture/foundations/terminology/README.md",
      workflow: ".github/workflows/cobit-scorecard.yml",
      script: "scripts/metrics/scorecard/governance-scorecard.mjs",
      archive: "org-dashboard-archive",
      outputs: [
        "markdown",
        "step summary",
        "epic #1872 comment",
        "dated HTML",
        "latest HTML",
        "snapshot JSON",
        "archive index",
      ],
      htmlArchiveWired: true,
    },
    notRecorded: [
      "financials",
      "customer outcomes",
      "SLI/SLO",
      "DORA",
      "capability identity completion",
    ],
  };
}
function execSummary(input, d, dash) {
  const door = dash.deprecated.find((x) => x.term.startsWith("door")) || {};
  const nlq = dash.deprecated.find((x) => x.term === "NLQ") || {};
  return (
    `OrgHub Operational Excellence — baseline ${ORG_DASHBOARD_BASELINE.asOf}, current reading ${dash.asOf} (CEO/OrgHub). ` +
    `Code first: ${fmt(dash.doorArtifacts.files)} actual door artifacts in ${fmt(dash.doorArtifacts.directories)} directories (${fmt((door.src || 0) + (door.tests || 0))} code references) and NLQ ${fmt((nlq.src || 0) + (nlq.tests || 0))} code references; ` +
    `${fmt(dash.totals.code)} deprecated code references in total to burn to zero (baseline ${fmt(dash.baselineTotals.code)}), with ${fmt(dash.totals.docs)} documentation mentions kept in sync behind the code. ` +
    `${fmt(dash.openPrsFleet)} open PRs fleet-wide (CLO ${fmt(dash.openPrsClo)}). Capabilities: ${fmt(dash.capabilitiesOnRecord)} assigned in suprahub.md vs ${fmt(dash.capabilitiesTotal)} in total — SupraOps/SupraKit owner CTO/TekHub; SupraPub/SupraDoc = OpsHub/COO; CLO Pre/Aud/IVV; CISO Sec/Who only. ` +
    `SupraOne operating model included (not a capability). Industry standards (§2B, #standards): composite COBIT/CMMI spine, ISO/TOGAF vocabulary, EA rationalisation, ITIL/EFQM/Baldrige/Shingo factors; no maturity level claimed unassessed. ` +
    `CSF-0 (#csf-0) is primary: fully generated, automated, AI-driven SDLC and a conforming, converging, adaptive, autonomous agentic platform, with Meta agents generating, coordinating, collaborating, communicating, and optimizing daily toward the best investment research, trading, and wealth platform (RSI, eventually ASI). BSC (#bsc) × COBIT with McKinsey, BCG, and Deloitte lenses (§2A); CSFs (§2.2, #csf), KGIs (§5) distinct from KPIs (§5A), KRIs (§6). ${fmt(dash.canonicalTerms)} canonical terms defined. ` +
    `Scorecard window ${d.windowStart} to ${d.windowEnd}: ${d.prs.length} merged PRs, first-pass pass ${d.pass}, fail ${d.fail}, unknown ${d.unknown}. ` +
    `Generated by cobit-scorecard.yml → scripts/metrics/scorecard/governance-scorecard.mjs into org-dashboard-archive; document ↔ dashboard sync register §13.`
  );
}
function currentReading(input, d, dash) {
  const deltaCode = dash.totals.code - dash.baselineTotals.code;
  const deltaDocs = dash.totals.docs - dash.baselineTotals.docs;
  const sign = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));
  const linkList = (items) =>
    items.length
      ? `<ul>${items.map((i) => `<li><a href="${escapeHtml(i.url)}">#${i.number}</a> ${escapeHtml(i.title)}</li>`).join("")}</ul>`
      : "";
  const rows = [
    [
      "Current reading",
      `${escapeHtml(dash.asOf)} · scorecard window ${escapeHtml(d.windowStart)} to ${escapeHtml(d.windowEnd)}`,
    ],
    [
      "Deprecated code references",
      `${fmt(dash.totals.code)} (baseline ${fmt(dash.baselineTotals.code)}, ${sign(deltaCode)})`,
    ],
    [
      "Documentation mentions in sync",
      `${fmt(dash.totals.docs)} (baseline ${fmt(dash.baselineTotals.docs)}, ${sign(deltaDocs)})`,
    ],
    [
      "Actual door artifacts",
      `${fmt(dash.doorArtifacts.files)} files · ${fmt(dash.doorArtifacts.directories)} directories`,
    ],
    [
      "Actual NLQ artifacts",
      dash.nlqArtifacts.files === null
        ? "not recorded"
        : `${fmt(dash.nlqArtifacts.files)} files · ${fmt(dash.nlqArtifacts.directories)} directories`,
    ],
    [
      "Open PRs",
      `${fmt(dash.openPrsFleet)} fleet-wide · CLO ${fmt(dash.openPrsClo)}${dash.openPrsCloNumbers.length ? ` (${dash.openPrsCloNumbers.map((n) => `#${n}`).join(", ")})` : ""}`,
    ],
    [
      "Capabilities",
      `${fmt(dash.capabilitiesTotal)} in total · ${fmt(dash.capabilitiesOnRecord)} on record in suprahub.md`,
    ],
    ["Canonical terms", fmt(dash.canonicalTerms)],
    [
      "Estate",
      `${fmt(dash.estate.docs)} docs · ${fmt(dash.estate.srcFiles)} source files · ${fmt(dash.estate.testFiles)} test files`,
    ],
    [
      "BSC merged PRs",
      `${d.prs.length} (first-pass pass ${d.pass}, fail ${d.fail}, unknown ${d.unknown}; ${pct(d.pass, d.decisive)} of decisive)`,
    ],
    [
      "BSC closed issues / ledger",
      `${d.issues.length} closed · ${d.ledgerCount} with Follow-ups ledger (${pct(d.ledgerCount, d.issues.length)}) · ${d.openIssues.length} open issues`,
    ],
    ["CI minutes", d.ciMinutes === null ? "not recorded" : fmt(d.ciMinutes)],
    [
      "Post-merge red",
      d.postMerge === null
        ? "not recorded"
        : `${d.postMerge.red} of ${d.postMerge.total} (${pct(d.postMerge.red, d.postMerge.total)})`,
    ],
    [
      "Time to merge",
      d.timeToMergeMedianHours === null
        ? "not recorded"
        : `median ${d.timeToMergeMedianHours} hours`,
    ],
    [
      "Template adoption",
      d.templateAdoption === null
        ? "not recorded"
        : `${d.templateAdoption.adopted} of ${d.templateAdoption.total} (${pct(d.templateAdoption.adopted, d.templateAdoption.total)})`,
    ],
    [
      "Journey coverage",
      d.journeyCoverage === null
        ? "not recorded"
        : `${d.journeyCoverage.withJourney} of ${d.journeyCoverage.total} (${pct(d.journeyCoverage.withJourney, d.journeyCoverage.total)})`,
    ],
    ["ADR commits", d.adrCommits === null ? "not recorded" : fmt(d.adrCommits)],
    [
      "Archive history",
      `${dash.history.length} snapshot(s) in org-dashboard-archive`,
    ],
  ];
  return (
    `<div class="callout teal" id="current-reading"><b>Generated current reading — ${escapeHtml(dash.asOf)}.</b> ` +
    `Baseline targets below remain the ${ORG_DASHBOARD_BASELINE.asOf} baseline; this panel is the collected actual for daily / monthly / quarterly / annual comparison.` +
    `<table><tbody>${rows.map(([k, v]) => `<tr><td data-l="Measure"><b>${escapeHtml(k)}</b></td><td data-l="Current">${v}</td></tr>`).join("")}</tbody></table>` +
    (d.failedPrs.length
      ? `<h3>First-pass failures</h3>${linkList(d.failedPrs)}`
      : "") +
    (d.unknownPrs.length
      ? `<h3>First-pass unknown</h3>${linkList(d.unknownPrs)}`
      : "") +
    (d.noLedger.length
      ? `<h3>Closed without a ledger</h3>${linkList(d.noLedger)}${d.noLedgerExtra > 0 ? `<p>…and ${d.noLedgerExtra} more.</p>` : ""}`
      : "") +
    (d.truncated.length
      ? `<p>Truncated collections (counts are lower bounds): ${escapeHtml(d.truncated.join(", "))}.</p>`
      : "") +
    `</div>`
  );
}
function archiveHistory(dash) {
  const items = [...dash.history].sort((a, b) =>
    String(b.date || b.file || "").localeCompare(
      String(a.date || a.file || ""),
    ),
  );
  const list = items.length
    ? `<ul>${items
        .map((h) => {
          const file = typeof h === "string" ? h : h.file;
          const label = typeof h === "string" ? h : h.date || h.file;
          const json =
            typeof h === "object" && h.json
              ? ` · <a href="${escapeHtml(h.json)}">JSON</a>`
              : "";
          return `<li><a href="${escapeHtml(file)}">${escapeHtml(label)}</a>${json}</li>`;
        })
        .join("")}</ul>`
    : "<p>No prior dated snapshot in this archive directory yet; this run creates the first.</p>";
  return `<h3>12.0 Archive history — org-dashboard-archive</h3><p class="small">Latest: <a href="org-dashboard.html">org-dashboard.html</a> · Index: <a href="index.html">index.html</a> · Dated HTML/JSON snapshots are immutable and listed newest first for daily, monthly, quarterly, and annual comparison.</p>${list}`;
}
function buildLegacyOrgDashboardHtml(input) {
  const d = buildScorecardData(input);
  const dash = normalizeDashboard(input, d);
  const snapshot = buildOrgDashboardSnapshot(input);
  const vendor = Object.entries(dash.vendorMentions).map(([l, v]) => ({
    l,
    v,
  }));
  return ORG_DASHBOARD_TEMPLATE.replace(
    "__CURRENT_READING__",
    currentReading(input, d, dash),
  )
    .replace("__ARCHIVE_HISTORY__", archiveHistory(dash))
    .replace("__DEPRECATED_JSON__", jsonForScript(dash.deprecated))
    .replace("__VENDOR_JSON__", jsonForScript(vendor))
    .replace("__CAPS_JSON__", jsonForScript(dash.capabilities))
    .replace("__CSUITE_JSON__", jsonForScript(csuiteRows(dash)))
    .replace("__SNAPSHOT_JSON__", jsonForScript(snapshot))
    .replace(
      "__EXEC_SUMMARY_JSON__",
      jsonForScript(execSummary(input, d, dash)),
    );
}
export function buildOrgDashboardSnapshot(input) {
  return buildExecutiveDashboardSnapshot(input);
}
export function buildOrgDashboardHtml(input) {
  return buildExecutiveDashboardHtml(input);
}
export { buildExecutiveChartOptions };
// Backwards-compatible name: the scorecard HTML is now the OrgHub dashboard.
export function buildScorecardHtml(input) {
  return buildOrgDashboardHtml(input);
}
export function buildScorecardIndex(inputOrFiles) {
  const input = Array.isArray(inputOrFiles)
    ? { history: inputOrFiles }
    : inputOrFiles || {};
  const history = input.history || input.files || [];
  const dated = [
    ...new Map(
      history.map((h) => {
        const file = typeof h === "string" ? h : h.file;
        return [file, typeof h === "string" ? { file } : h];
      }),
    ).values(),
  ]
    .filter((h) =>
      /^org-dashboard-\d{4}-\d{2}-\d{2}.*\.html$/.test(h.file || ""),
    )
    .sort((a, b) => String(b.file).localeCompare(String(a.file)));
  const items = dated
    .map((h) => {
      const label =
        h.date || h.file.replace(/^org-dashboard-/, "").replace(/\.html$/, "");
      const json = h.json
        ? ` · <a href="${escapeHtml(h.json)}">snapshot JSON</a>`
        : "";
      return `      <li><a href="${escapeHtml(h.file)}">${escapeHtml(label)}</a>${json}</li>`;
    })
    .join("\n");
  const window =
    input.windowStart && input.windowEnd
      ? `<p>Latest scorecard window: ${escapeHtml(input.windowStart)} to ${escapeHtml(input.windowEnd)}${input.generatedAt ? ` · generated ${escapeHtml(input.generatedAt)}` : ""}.</p>`
      : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OrgHub dashboard archive — org-dashboard-archive</title>
<style>body{font-family:system-ui,sans-serif;max-width:72ch;margin:2rem auto;padding:0 1rem;line-height:1.5}nav a{margin-right:1rem}</style>
</head>
<body>
<nav aria-label="OrgHub dashboard archive"><a href="org-dashboard.html">⌂ Latest dashboard</a><a href="org-dashboard.html#bsc">BSC</a><a href="org-dashboard.html#csf">CSF</a><a href="org-dashboard.html#standards">Standards</a><a href="org-dashboard.html#s12">Archive</a></nav>
<h1>OrgHub dashboard archive</h1>
<p><a href="org-dashboard.html">Latest OrgHub Operational Excellence Dashboard</a> — daily census, monthly COBIT balanced scorecard, quarterly OKR review, annual assessment. Dated snapshots below are immutable, newest first; compare daily, monthly, quarterly, and annual readings from the snapshot JSON.</p>
${window}
<ul>
${items}
</ul>
<p><a href="org-dashboard.html#home">Back to dashboard home</a></p>
</body>
</html>
`;
}

const ORG_DASHBOARD_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="data:,">
<title>OrgHub Operational Excellence Dashboard</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Serif:wght@600;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#eef1f5; --panel:#ffffff; --panel2:#f6f8fa; --ink:#14202e; --muted:#5b6b7c;
  --line:#d7dee7; --navy:#10283f; --navy2:#173a5c; --teal:#0e7c7b; --teal-soft:#e0f2f1;
  --amber:#b7791f; --amber-soft:#fbf0d9; --red:#b42318; --red-soft:#fdecea;
  --green:#18794e; --green-soft:#e3f4ea; --blue-soft:#e4edf7; --radius:14px;
  --shadow:0 1px 2px rgba(16,40,63,.06),0 8px 24px rgba(16,40,63,.06);
}
@media (prefers-color-scheme:dark){
  :root{--bg:#0c141d;--panel:#13202e;--panel2:#182839;--ink:#e8eff6;--muted:#9db0c3;--line:#2a3d52;
  --navy:#0a1c2e;--navy2:#12304e;--teal:#2bb3a3;--teal-soft:#123a38;--amber:#e0a83e;--amber-soft:#3d2f12;
  --red:#f0857d;--red-soft:#40201d;--green:#5cc98d;--green-soft:#17382a;--blue-soft:#1b334d;
  --shadow:0 1px 2px rgba(0,0,0,.4),0 8px 24px rgba(0,0,0,.35);}
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"IBM Plex Sans",system-ui,sans-serif;
  font-size:15.5px;line-height:1.55;padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px))}
button,select,input{min-height:2.25rem;font:inherit}
a{color:var(--teal)}
.wrap{max-width:1220px;margin:0 auto;padding:0 18px 64px}
/* Masthead */
.mast{background:linear-gradient(135deg,var(--navy),var(--navy2));color:#eef4fa;border-radius:20px;
  padding:30px 30px 24px;margin:14px -18px 20px}
.mast .kicker{font-family:"IBM Plex Mono",monospace;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#9fd8d2}
.mast h1{font-family:"IBM Plex Serif",serif;font-size:clamp(26px,4.4vw,40px);line-height:1.15;margin:8px 0 8px;font-weight:700}
.mast p{margin:0;max-width:860px;color:#c9d8e6}
.mast-meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}
.chip{font-family:"IBM Plex Mono",monospace;font-size:12.5px;border:1px solid rgba(255,255,255,.35);
  border-radius:999px;padding:5px 12px;color:#eef4fa}
.chip b{color:#9fd8d2;font-weight:600}
.verdict{margin-top:18px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.22);
  border-radius:12px;padding:14px 16px}
.verdict strong{color:#ffd98a}
/* KPI strip */
.kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin-bottom:20px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px;box-shadow:var(--shadow)}
.kpi .n{font-family:"IBM Plex Mono",monospace;font-size:27px;font-weight:600;line-height:1.1}
.kpi .l{font-size:12.5px;color:var(--muted);margin-top:4px}
.kpi.bad .n{color:var(--red)} .kpi.warn .n{color:var(--amber)} .kpi.good .n{color:var(--green)}
/* Top menu */
.topmenu{position:sticky;top:0;z-index:30;background:var(--navy);border-radius:0 0 14px 14px;
  margin:0 -18px;padding:10px 14px;display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.topmenu a{color:#dbe7f2;text-decoration:none;font-size:13.5px;font-weight:600;border-radius:8px;
  padding:8px 11px;min-height:38px;display:inline-flex;align-items:center}
.topmenu a:hover{background:rgba(255,255,255,.14);color:#fff}
.topmenu a.home{color:#9fd8d2;font-family:"IBM Plex Mono",monospace;letter-spacing:.06em}
.topmenu .sep{width:1px;height:22px;background:rgba(255,255,255,.3);margin:0 4px}
/* Nav */
nav.toc{position:sticky;top:58px;z-index:20;background:var(--bg);padding:10px 0;margin-bottom:8px}
nav.toc .row{display:flex;flex-wrap:wrap;gap:6px}
nav.toc a{font-size:13px;font-weight:600;text-decoration:none;color:var(--ink);background:var(--panel);
  border:1px solid var(--line);border-radius:999px;padding:7px 13px;min-height:36px;display:inline-flex;align-items:center}
nav.toc a:hover{border-color:var(--teal);color:var(--teal)}
/* Sections */
section{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:26px 28px;margin:18px 0;box-shadow:var(--shadow);min-width:0;max-width:100%}
section>h2{font-family:"IBM Plex Serif",serif;font-size:23px;margin:0 0 6px;line-height:1.25}
section>h2 .no{color:var(--teal);font-family:"IBM Plex Mono",monospace;font-size:17px;margin-right:8px}
.lede{color:var(--muted);margin:0 0 18px;max-width:920px}
h3{font-size:16.5px;margin:24px 0 10px}
h3:first-of-type{margin-top:6px}
p{margin:0 0 12px}
.small{font-size:13px;color:var(--muted)}
.mono{font-family:"IBM Plex Mono",monospace;font-size:.92em;overflow-wrap:anywhere;word-break:break-word}
.src{font-size:12.5px;color:var(--muted);border-top:1px dashed var(--line);padding-top:10px;margin-top:18px}
/* Tables */
table{width:100%;max-width:100%;border-collapse:collapse;font-size:14px;margin:10px 0 16px}
th{text-align:left;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);
  border-bottom:2px solid var(--line);padding:8px 10px;vertical-align:bottom;min-width:0;overflow-wrap:anywhere;word-break:break-word}
td{border-bottom:1px solid var(--line);padding:9px 10px;vertical-align:top;min-width:0;overflow-wrap:anywhere;word-break:break-word}
tr:last-child td{border-bottom:none}
td.num,th.num{text-align:right;font-family:"IBM Plex Mono",monospace;white-space:normal}
tr.total td{font-weight:700;background:var(--panel2)}
/* Wide tables (KGI §5, burn-down §10): fixed layout with set column widths,
   values wrap instead of forcing the table past the page edge */
#s5 table,#s10 table{table-layout:fixed;width:100%;max-width:100%}
/* Badges */
.b{display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.04em;border-radius:999px;padding:2px 9px;white-space:normal;max-width:100%;text-align:center;overflow-wrap:anywhere}
.b.red{background:var(--red-soft);color:var(--red)} .b.amber{background:var(--amber-soft);color:var(--amber)}
.b.green{background:var(--green-soft);color:var(--green)} .b.blue{background:var(--blue-soft);color:var(--navy2)}
@media (prefers-color-scheme:dark){.b.blue{color:#a9c8e8}}
.b.grey{background:var(--panel2);color:var(--muted);border:1px solid var(--line)}
.nr{color:var(--muted);font-style:italic}
/* Grids & cards */
.grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}
.grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.card{background:var(--panel2);border:1px solid var(--line);border-radius:var(--radius);padding:16px 18px;min-width:0;overflow-wrap:anywhere}
.card h4{margin:0 0 6px;font-size:15.5px}
.card p{font-size:14px;color:var(--muted);margin:0 0 8px}
.card ul{margin:6px 0 0;padding-left:18px;font-size:14px}
.card li{margin:4px 0}
.bsc{border-top:4px solid var(--teal)}
.bsc.fin{border-top-color:#7a5af8}.bsc.cus{border-top-color:var(--teal)}
.bsc.int{border-top-color:var(--amber)}.bsc.lrn{border-top-color:#2e7cd6}
.big{font-family:"IBM Plex Mono",monospace;font-size:22px;font-weight:600;overflow-wrap:anywhere}
/* Tabs & controls */
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 16px}
.tabs button{border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:999px;
  padding:8px 18px;font-weight:600;cursor:pointer;min-height:40px}
.tabs button[aria-selected="true"]{background:var(--navy2);color:#fff;border-color:var(--navy2)}
.controls{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 14px}
.controls input,.controls select{background:var(--panel2);border:1px solid var(--line);border-radius:10px;
  padding:8px 12px;color:var(--ink);min-height:42px;min-width:0;max-width:100%}
.controls input{flex:1 1 220px}
.controls select{flex:1 1 160px}
.btn{background:var(--navy2);color:#fff;border:1px solid var(--navy2);border-radius:10px;padding:9px 18px;
  font-weight:600;cursor:pointer;min-height:42px}
.btn.alt{background:var(--panel2);color:var(--ink);border-color:var(--line)}
.btnrow{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0 4px}
/* Bars */
.bar-row{display:grid;grid-template-columns:170px minmax(0,1fr) 92px;gap:12px;align-items:center;margin:7px 0;font-size:13.5px}
.bar-row>*{min-width:0;overflow-wrap:anywhere}
.bar-track{background:var(--panel2);border:1px solid var(--line);border-radius:6px;height:18px;overflow:hidden}
.bar-fill{height:100%;background:var(--red)}
.bar-fill.amber{background:var(--amber)} .bar-fill.blue{background:#2e7cd6}
.bar-row .v{font-family:"IBM Plex Mono",monospace;text-align:right}
/* Hierarchy */
.hier{display:flex;flex-direction:column;gap:0;margin:14px 0}
.hier div{display:grid;grid-template-columns:210px minmax(0,1fr);gap:14px;padding:11px 16px;border:1px solid var(--line);
  background:var(--panel2);margin-top:-1px}
.hier div:first-child{border-radius:12px 12px 0 0}.hier div:last-child{border-radius:0 0 12px 12px}
.hier b{font-size:14px;min-width:0;overflow-wrap:anywhere}.hier span{color:var(--muted);font-size:14px;min-width:0;overflow-wrap:anywhere}
.callout{border:1px solid var(--amber);background:var(--amber-soft);border-radius:12px;padding:14px 16px;margin:16px 0;font-size:14.5px}
.callout.red{border-color:var(--red);background:var(--red-soft)}
.callout.teal{border-color:var(--teal);background:var(--teal-soft)}
svg.chart{width:100%;max-width:100%;height:auto;display:block}
.legend{display:flex;flex-wrap:wrap;gap:16px;font-size:13px;color:var(--muted);margin-top:6px}
.legend i{display:inline-block;width:22px;height:3px;vertical-align:middle;margin-right:6px}
footer{color:var(--muted);font-size:13px;padding:8px 4px 0}
section,[id]{scroll-margin-top:128px}
:target{outline:2px solid var(--teal);outline-offset:3px}
.anchor-link{font-family:"IBM Plex Mono",monospace;font-size:12.5px;font-weight:600;text-decoration:none;white-space:normal;overflow-wrap:anywhere}
.anchor-link:hover{text-decoration:underline}
.mast-links{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
.mast-links a{font-size:13px;font-weight:600;text-decoration:none;color:#eef4fa;border:1px solid rgba(255,255,255,.4);
  border-radius:999px;padding:7px 13px;min-height:36px;display:inline-flex;align-items:center}
.mast-links a:hover{background:rgba(255,255,255,.16);color:#fff}
.mast p a{color:#9fd8d2;font-weight:600}
.quick-index{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 4px}
.quick-index a{font-size:13px;font-weight:600;text-decoration:none;background:var(--teal-soft);color:var(--ink);
  border:1px solid var(--line);border-radius:999px;padding:7px 13px;min-height:36px;display:inline-flex;align-items:center}
.quick-index a:hover{border-color:var(--teal);color:var(--teal)}
.anchor-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 18px;font-size:13.5px;margin:10px 0}
.anchor-grid>*{min-width:0;overflow-wrap:anywhere}
.anchor-grid a{text-decoration:none;font-weight:600}
.anchor-grid .mono{color:var(--muted);font-weight:400}
@media (max-width:980px){.anchor-grid{grid-template-columns:1fr 1fr}}
@media (max-width:700px){.anchor-grid{grid-template-columns:1fr}}
.btn.light{background:#fff;color:var(--navy);border-color:#fff}
.mast .btnrow{align-items:center}
.copy-msg{font-size:13.5px;font-weight:600}
.mast .copy-msg{color:#9fd8d2}
details.summary-text{margin-top:10px}
details.summary-text summary{cursor:pointer;font-size:13.5px;font-weight:600;color:#9fd8d2;min-height:36px;display:flex;align-items:center}
details.summary-text textarea{width:100%;max-width:100%;min-height:96px;border-radius:10px;border:1px solid rgba(255,255,255,.35);
  background:rgba(255,255,255,.08);color:#eef4fa;padding:12px;font:inherit;font-size:14px}
.dimchips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.dimchips span{font-size:12.5px;font-weight:600;background:var(--blue-soft);border-radius:999px;padding:3px 10px;max-width:100%;overflow-wrap:anywhere}
.model h4 .firm{color:var(--teal)}
.persp-links{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 16px}
.persp-links a{font-size:13px;font-weight:600;text-decoration:none;background:var(--panel2);
  border:1px solid var(--line);border-radius:999px;padding:7px 13px;min-height:36px;display:inline-flex;align-items:center}
@media (max-width:700px){section,[id]{scroll-margin-top:16px}}
@media (max-width:980px){.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.grid4{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  section{padding:22px 20px}table{font-size:13px}th,td{padding:7px 6px}}
@media (max-width:700px){nav.toc{position:static}.topmenu{position:static}
  section{padding:20px 16px}.mast{padding:24px 18px 20px}
  .kpis{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.grid2,.grid4{grid-template-columns:minmax(0,1fr)}
  .bar-row{grid-template-columns:104px minmax(0,1fr) 72px;gap:8px}
  .hier div{grid-template-columns:1fr;gap:2px}
  table,thead,tbody,tr,td{display:block;width:100%}
  thead{display:none}
  tr{border:1px solid var(--line);border-radius:12px;padding:8px 12px;margin:0 0 10px;background:var(--panel2)}
  td{border:none;padding:4px 0;display:block;text-align:left;
    overflow-wrap:anywhere;word-break:break-word;min-width:0;max-width:100%}
  td>*{min-width:0;overflow-wrap:anywhere}
  .b{white-space:normal;text-align:center}
  .mono{overflow-wrap:anywhere;word-break:break-all}
  td::before{content:attr(data-l);display:block;margin-bottom:2px;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;
    color:var(--muted);text-align:left;padding-top:2px}
  td[data-l=""]::before{display:none}
  td.num{text-align:left;white-space:normal}
  colgroup{display:none}
  section>h2,h3{overflow-wrap:anywhere}
  tr.total td{background:transparent}
}
td a,.chip,.mast-links a,.quick-index a,.persp-links a,nav.toc a,.topmenu a{overflow-wrap:anywhere;max-width:100%}
.chip{max-width:100%}
.kpi{min-width:0}.kpi .n{overflow-wrap:anywhere}
@media (max-width:700px){.chip{max-width:100%}}
@media print{nav.toc,.controls,.btnrow{display:none}body{background:#fff}section{box-shadow:none;break-inside:avoid}}
</style>
</head>
<body>
<div class="wrap">

<nav class="topmenu" aria-label="Dashboard menu">
  <a class="home" href="#home">⌂ ORGHUB</a><span class="sep"></span>
  <a href="#home">Executive</a>
  <a href="#s4" data-period-link="monthly">Monthly</a>
  <a href="#s4" data-period-link="quarterly">Quarterly</a>
  <a href="#s4" data-period-link="annual">Annual</a><span class="sep"></span>
  <a href="#csf">CSF</a><a href="#bsc">BSC</a><a href="#models">Models</a><a href="#standards">Standards</a>
  <a href="#s4">OKRs</a><a href="#s5">KGIs</a><a href="#s5a">KPIs</a><a href="#s6">KRIs</a><span class="sep"></span>
  <a href="#s8">Capability</a><a href="#s7">Four states</a><a href="#s9">C-suite</a>
  <a href="#s11">Reliability</a><a href="#s12">Archive</a>
</nav>
<header class="mast" id="home">
  <div class="kicker">OrgHub · CEO-owned · Operational Excellence</div>
  <h1>Operational Excellence Dashboard</h1>
  <p>The single executive view of whether the platform is <a href="#conforming">conforming</a> to its standards,
  <a href="#complying">complying</a> with its obligations and gates, <a href="#converging">converging</a> on singularity, and <a href="#optimizing">optimizing</a> once converged —
  read through the <a href="#standards">industry-standards model (§2B)</a> and the
  <a href="#csf">Critical Success Factors (§2.2)</a>, led by the primary
  <a href="#csf-0"><b>CSF-0: a fully generated, automated, AI-driven SDLC — conforming, converging, adaptive,
  autonomous, recursively self-improving (RSI) — a fully agentic platform, eventually an artificially
  superintelligent (ASI) platform</b></a>, run by <a href="#meta-agents"><b>meta-agents</b></a> generating,
  coordinating, collaborating, communicating, and optimizing daily toward the
  <b>world's best investment research, trading, and wealth platform</b> —
  by capability, for the platform as a whole, and for each C-suite. Monthly, quarterly, and annual
  OKRs, KGIs, and KRIs, from solid baselines that reduce every day.</p>
  <div class="mast-meta">
    <span class="chip">Owner <b>CEO / OrgHub</b></span>
    <span class="chip">Baseline as of <b>2026-12-28</b></span>
    <span class="chip">Cadence <b>daily burn-down · monthly · quarterly · annual</b></span>
    <span class="chip">Model <b><a href="#bsc" style="color:#9fd8d2">BSC</a> × <a href="#std-cobit" style="color:#9fd8d2">COBIT 2019 / CMMI</a> × <a href="#std-iso" style="color:#9fd8d2">ISO</a> · <a href="#std-togaf" style="color:#9fd8d2">TOGAF</a> · <a href="#std-itil" style="color:#9fd8d2">ITIL</a> × <a href="#models" style="color:#9fd8d2">McKinsey · BCG · Deloitte</a></b></span>
    <span class="chip"><a href="#csf" style="color:#9fd8d2">CSF-0 (primary)…CSF-6 →</a></span>
    <span class="chip"><a href="#standards" style="color:#9fd8d2">Industry standards §2B →</a></span>
    <span class="chip">Status <b>baseline v0.1 — initial published version</b></span>
  </div>
  <div class="verdict"><strong>Executive verdict, 2026-12-28:</strong> the platform is not yet converged, and
  code is the count that matters. <b>154 actual door code artifacts in 32 directories</b> are still in the tree,
  carrying <b>5,878 code references</b> (src 3,400 + tests 2,478); NLQ carries <b>2,286 code references</b>
  (src 1,202 + tests 1,084), its actual file/directory count not yet recorded. Across all deprecated terms:
  <b>8,391 code references</b> to burn to zero, with <b>3,306 documentation mentions</b> kept in sync behind the
  code — 11,697 mentions in total, a secondary figure, never the headline. <b>65</b> pull requests are open
  fleet-wide, the capability count is unreconciled (<b>34</b> capabilities in total vs <b>32</b> on record in suprahub.md), and reliability,
  financial, and customer outcomes are <b>not recorded</b> — so they cannot yet be managed. The first job of
  this dashboard is to make the code numbers move down daily, the docs follow in sync, and every
  “not recorded” become a recorded baseline within one quarter. The primary thing being built is
  <a href="#csf-0" style="color:#ffd98a"><b>CSF-0</b></a>: a fully generated, automated, AI-driven SDLC that
  conforms and converges, then becomes adaptive, autonomous, and recursively self-improving (RSI) — a fully
  agentic platform, eventually an ASI platform, operated by meta-agents optimizing daily toward the world's
  best investment research, trading, and wealth platform. Its generation coverage, agent-executed SDLC share, and
  self-improvement gains are <b>not recorded yet</b>, so no agentic, RSI, or ASI level is claimed today;
  defining and recording them is the first key result. No single industry standard carries the exact
  conforming → complying → converging → optimizing sequence, so §2B adopts the industry models that do carry
  each part — and the extra factors they add — instead of inventing our own.
    <nav class="mast-links" aria-label="Important items — jump straight there">
      <a href="#csf-0">CSF-0 Primary — agentic SDLC · RSI · ASI</a><a href="#csf">CSF — Critical Success Factors</a><a href="#standards">Industry standards model</a>
      <a href="#bsc">Balanced Scorecard</a><a href="#models">McKinsey · BCG · Deloitte</a>
      <a href="#s4">OKRs</a><a href="#s5">KGIs</a><a href="#s5a">KPIs</a><a href="#s6">KRIs</a>
      <a href="#s7">Four states</a><a href="#s8">Capabilities</a><a href="#s9">C-suite</a>
      <a href="#s10">Burn-down</a><a href="#s11">Reliability</a><a href="#s12">Archive</a><a href="#s13">Sync</a>
    </nav>
    <div class="btnrow">
      <button class="btn light copy-summary" type="button">Copy executive summary</button>
      <span class="copy-msg" role="status" aria-live="polite"></span>
    </div>
    <details class="summary-text" id="summaryDetails">
      <summary>Executive summary as text (select and copy manually if needed)</summary>
      <textarea id="execSummaryText" readonly aria-label="Executive summary text"></textarea>
    </details>
  </div>
</header>

<div class="kpis" aria-label="Headline baselines">
  <div class="kpi bad"><div class="n">154 files · 32 dirs</div><div class="l">Actual door code artifacts still in tree — the real count, target 0</div></div>
  <div class="kpi bad"><div class="n">8,391</div><div class="l">Deprecated code references (src + tests) — target 0; 3,306 doc mentions follow in sync</div></div>
  <div class="kpi bad"><div class="n">65</div><div class="l">Open PRs, fleet-wide at check — CLO lane: 1 (#8027)</div></div>
  <div class="kpi warn"><div class="n">34 vs 32</div><div class="l">Capabilities: total vs suprahub.md on record — reconciliation open</div></div>
  <div class="kpi good"><div class="n">98</div><div class="l">Canonical terms defined (seed was 9) — adoption is the gap</div></div>
  <div class="kpi"><div class="n">957 · 3,221 · 2,822</div><div class="l">Docs · source files · test files under management</div></div>
</div>


<!-- Home / executive overview -->
<section id="overview">
  <h2><span class="no">⌂</span>Home — executive overview</h2>
  <p class="lede">Start here. One screen: where the platform stands, what must reduce daily, and where to go next.
  Everything below is numbered, owned, and archived by period.</p>
  __CURRENT_READING__
  <div class="grid4">
    <a class="card" href="#s4" data-period-link="monthly" style="text-decoration:none;color:inherit">
      <h4>Monthly →</h4><p class="big">≤ 7,701 code</p><p>Deprecated code references by end of Jan 2027 (from 8,391; docs in sync ≤ 3,035); PRs 65 → ≤ 32; capability count reconciled.</p></a>
    <a class="card" href="#s4" data-period-link="quarterly" style="text-decoration:none;color:inherit">
      <h4>Quarterly →</h4><p class="big">≤ 6,322 code</p><p>Q1 2027: six small terms at zero, door artifacts halved, identity recorded 34/34, reliability &amp; financials on record.</p></a>
    <a class="card" href="#s4" data-period-link="annual" style="text-decoration:none;color:inherit">
      <h4>Annual →</h4><p class="big">0</p><p>2027: singularity achieved — 154 door artifacts gone, code census zero, docs in sync, PR-zero sustained.</p></a>
    <a class="card" href="#s10" style="text-decoration:none;color:inherit">
      <h4>Daily burn-down →</h4><p class="big">≈23 code / day</p><p>Plus ≈9 doc mentions/day in sync. Shrink-only; any rise is a KRI breach (§6).</p></a>
  </div>
  <h3>Important — jump straight there</h3>
  <p class="small">Every important item on this dashboard has its own linkable anchor. The full anchor index,
  for mirroring into the governing document, is <a href="#anchor-index">§13.3</a>.</p>
  <nav class="quick-index" aria-label="Important items">
    <a href="#csf">CSF — Critical Success Factors</a><a href="#csf-0">CSF-0 Primary · agentic SDLC · RSI · ASI</a><a href="#meta-agents">Meta-agents · daily optimizing · investment research/trading/wealth</a><a href="#csf-1">CSF-1</a><a href="#csf-2">CSF-2</a>
    <a href="#csf-3">CSF-3</a><a href="#csf-4">CSF-4</a><a href="#csf-5">CSF-5</a><a href="#csf-6">CSF-6</a>
    <a href="#standards">Industry standards (§2B)</a><a href="#conforming">Conforming</a>
    <a href="#complying">Complying</a><a href="#converging">Converging</a><a href="#optimizing">Optimizing</a>
    <a href="#factor-value">Value &amp; outcomes</a><a href="#factor-risk">Risk &amp; assurance</a>
    <a href="#factor-people">People &amp; continual improvement</a>
    <a href="#bsc">BSC</a><a href="#models">Models</a><a href="#s4">OKRs</a><a href="#s5">KGIs</a>
    <a href="#s5a">KPIs</a><a href="#s6">KRIs</a><a href="#s8">Capabilities</a><a href="#s9">C-suite</a>
    <a href="#s10">Burn-down</a><a href="#s11">Reliability</a><a href="#s12">Archive</a><a href="#s13">Doc ↔ dashboard sync</a>
  </nav>
  <h3>Go to</h3>
  <div class="grid4">
    <div class="card"><h4><a href="#bsc">Balanced Scorecard (BSC) →</a></h4><p>BSC × COBIT (§3): <a href="#bsc-financial">Financial</a> · <a href="#bsc-customer">Customer</a> · <a href="#bsc-internal">Internal</a> · <a href="#bsc-learning">Learning</a>.</p></div>
    <div class="card"><h4><a href="#models">Organizational models →</a></h4><p><a href="#model-mckinsey">McKinsey</a> · <a href="#model-bcg">BCG</a> · <a href="#model-deloitte">Deloitte</a> — diagnostic lenses feeding the one scorecard (§2A).</p></div>
    <div class="card"><h4><a href="#csf">Critical Success Factors (CSF) →</a></h4><p>The primary condition plus six supporting conditions (§2.2), each linkable:
      <a href="#csf-0"><b>CSF-0 Primary — fully generated, automated, AI-driven SDLC; conforming, converging,
      adaptive, autonomous, recursively self-improving (RSI); fully agentic, eventually ASI platform</b></a> ·
      <a href="#csf-1">CSF-1</a> · <a href="#csf-2">CSF-2</a> · <a href="#csf-3">CSF-3</a> · <a href="#csf-4">CSF-4</a> · <a href="#csf-5">CSF-5</a> · <a href="#csf-6">CSF-6</a>.</p></div>
    <div class="card"><h4><a href="#standards">Industry standards model →</a></h4><p>COBIT/CMMI, ISO, TOGAF, ITIL, EFQM/Baldrige/Shingo mapped to <a href="#s7">the four states</a> (§2B) — adopted, not invented.</p></div>
    <div class="card"><h4><a href="#s5">KGIs</a> · <a href="#s5a">KPIs</a> · <a href="#s6">KRIs</a></h4><p>Outcome proof, process performance, and leading risk warnings, each with an owner.</p></div>
    <div class="card"><h4><a href="#s8">Capability</a> · <a href="#s7">Platform</a> · <a href="#s9">C-suite</a></h4>
      <p>Conforming, complying, converging, optimizing — at every level.</p></div>
    <div class="card"><h4><a href="#s11">Reliability</a> · <a href="#s12">Archive</a></h4>
      <p>SLI/SLO, error budget, DORA — and every report kept.</p></div>
  </div>
</section>

<nav class="toc" aria-label="Sections"><div class="row">
  <a href="#s1">1 · Homes &amp; ownership</a><a href="#s2">2 · Measures hierarchy</a>
  <a href="#csf">2.2 · CSF — Critical Success Factors</a>
  <a href="#models">2A · McKinsey · BCG · Deloitte</a>
  <a href="#standards">2B · Industry standards model</a>
  <a href="#bsc">3 · Balanced Scorecard (BSC × COBIT)</a><a href="#s4">4 · OKRs by period</a>
  <a href="#s5">5 · KGIs</a><a href="#s5a">5A · KPIs (≠ KGI)</a><a href="#s6">6 · KRIs</a>
  <a href="#s7">7 · Four states (industry-mapped)</a><a href="#s8">8 · Capabilities</a>
  <a href="#s9">9 · C-suite</a><a href="#s10">10 · Daily burn-down</a>
  <a href="#s11">11 · Reliability</a><a href="#s12">12 · Archive</a><a href="#s13">13 · Doc ↔ dashboard sync</a>
</div></nav>

<!-- 1 -->
<section id="s1">
  <h2><span class="no">1</span>Where these documents live, and who owns them</h2>
  <p class="lede">Dashboarding, reporting, and organizational performance belong to <b>OrgHub</b>, owned by the
  <b>CEO</b>. Terminology is a platform standard. Each artifact has exactly one home; everything else links to it.</p>
  <table>
    <thead><tr><th>Artifact</th><th>Home</th><th>Owner</th><th>State</th></tr></thead>
    <tbody>
      <tr><td data-l="Artifact"><b>OrgHub dashboard definition</b> — this dashboard’s governing definition: measures, cadence, archive rule</td>
        <td data-l="Home" class="mono">docs/supra/hubs/orghub.md §6 <span class="b green">published home</span></td>
        <td data-l="Owner">CEO / OrgHub</td><td data-l="State"><span class="b amber">Initial version</span></td></tr>
      <tr><td data-l="Artifact"><b>Platform terminology</b> — canonical terms, deprecated terms, census and shrink-only rule</td>
        <td data-l="Home" class="mono">docs/architecture/foundations/terminology/README.md <span class="b green">published home</span><br>
        <span class="small">Beside the existing naming standard, <span class="mono">docs/architecture/standards/naming-standard.md</span></span></td>
        <td data-l="Owner">GRCHub / CLO consistency · SupraIVV proof</td>
        <td data-l="State"><span class="b amber">Initial version</span></td></tr>
      <tr><td data-l="Artifact"><b>Existing scorecard mechanism</b> — already built; this dashboard consumes and extends it, never duplicates it</td>
        <td data-l="Home" class="mono">docs/operations/cobit-balanced-scorecard.md<br>
        .github/workflows/cobit-scorecard.yml (daily archive · monthly scorecard)<br>
        scripts/metrics/scorecard/governance-scorecard.mjs</td>
        <td data-l="Owner">OrgHub (definition) · COO/OpsHub (operation)</td>
        <td data-l="State"><span class="b green">Live mechanism</span></td></tr>
      <tr><td data-l="Artifact"><b>Archived dashboard snapshots</b> — one immutable snapshot per period (§12)</td>
        <td data-l="Home" class="mono">org-dashboard-archive/ <span class="b green">wired — dated HTML/JSON + latest + index</span></td>
        <td data-l="Owner">CEO / OrgHub</td><td data-l="State"><span class="b green">Wired</span></td></tr>
    </tbody>
  </table>
  <div class="callout teal"><b>One surface rule.</b> The gateway is the only live surface: one capability definition
  registers through the one Hono gateway and generates API, MCP, OpenAPI, client, registry, UI, and tests.
  Retired surface concepts appear in this dashboard only as deprecated baselines to be burned to zero (§10) —
  never as a live path.</div>
  <p class="src">Mechanism: the daily workflow archives this exact dashboard format in
  org-dashboard-archive; monthly/manual runs also post the COBIT scorecard to epic #1872. Anyone regenerates it with
  node scripts/metrics/scorecard/governance-scorecard.mjs --html-dir org-dashboard-archive.</p>
</section>

<!-- 2 -->
<section id="s2">
  <h2><span class="no">2</span>Measures hierarchy — how every number connects</h2>
  <p class="lede">One cascade, so no metric floats free. COBIT 2019 supplies the governance frame; the Balanced
  Scorecard supplies the four executive perspectives; OKRs carry the period ambition; KGIs prove outcomes,
  KRIs warn before outcomes fail, and SLI/SLO/SLA carry reliability.</p>
  <div class="hier">
    <div><b>Goal</b><span>Singularity of everything: one of each capability, surface, term, and home — most optimized platform, built and operated as a <a href="#csf-0">fully agentic, recursively self-improving (RSI) platform, eventually ASI</a> (CSF-0, primary).</span></div>
    <div id="supraone"><b>Operating model — SupraOne</b> <a class="anchor-link" href="#supraone">#supraone</a><span>One implementation, proven not asserted (<span class="mono">docs/supra/supraone.md</span>, effective 2026-12-23): Create on reuse proof · Survivor on evidence · Deprecate on proof better-or-equivalent · Archive on evidence. SupraOne is the operating model, <b>not a capability</b>, and changes no capability count. Every issue/PR carries its SupraOne identification; the daily generated SupraOne proof census names survivors and fails on rising gap counts — gap baseline <span class="nr">not recorded on this dashboard yet</span>.</span></div>
    <div><b><a href="#csf">Critical Success Factors (CSFs)</a></b><span>The few conditions that must hold or the goal fails — stated before any target (<a href="#csf">§2.2, #csf</a>). A CSF is a condition, not a number.</span></div>
    <div><b><a href="#s4">OKRs</a></b><span>Monthly / quarterly / annual objectives with key results stated as baseline → target (§4).</span></div>
    <div><b><a href="#s5">KGIs — Key Goal Indicators</a></b><span>Did the outcome happen? Lagging, goal-level proof, reviewed monthly (§5). Example: door artifacts 154 files → 0.</span></div>
    <div><b><a href="#s5a">KPIs — Key Performance Indicators</a></b><span>Is the process performing, day to day? Leading/process measures that move before the KGI does (§5A). Example: code references removed per day. <b>A KPI is not a KGI</b>: a process can perform while the goal still fails, and the goal can be hit once by heroics while the process is broken — both are reported, never merged.</span></div>
    <div><b><a href="#s6">KRIs</a></b><span>Key Risk Indicators: leading warnings with thresholds and a named response (§6).</span></div>
    <div><b><a href="#s11">SLI → SLO → SLA</a></b><span>Measured service level → internal objective with error budget → external commitment. No SLA without a recorded SLI (§11).</span></div>
  </div>
  <h3 id="csf">2.2 Critical Success Factors (CSF) — conditions that must hold
    <a class="anchor-link" href="#csf">#csf</a></h3>
  <p class="small"><b>CSF-0 is the primary Critical Success Factor</b> — the platform being built. CSF-1…CSF-6
  are the supporting conditions that make CSF-0 true; they are not substitutes for it, and “code converges”
  (CSF-1) alone does not satisfy it. Each CSF names the condition, why the goal fails without it, the <a href="#s5">KGI</a> that proves it, and the
  <a href="#s5a">KPI</a> that shows it working day to day. CSFs are owned and reviewed quarterly; they change only by CEO decision,
  recorded in both the governing document and this dashboard (<a href="#s13">§13</a>). The CSF method is itself an
  industry standard practice — Daniel (1961), popularised by Rockart (1979), and carried in COBIT management
  guidance: the few areas where satisfactory results ensure successful performance. A CSF is a condition;
  a KPI measures whether it holds; a KGI proves the goal landed — three different things, linked below.</p>
  <div class="persp-links">
    <a href="#csf-0">CSF-0 Primary — agentic SDLC · RSI · ASI</a><a href="#csf-1">CSF-1 Code converges</a><a href="#csf-2">CSF-2 One gateway</a>
    <a href="#csf-3">CSF-3 Work flows to zero</a><a href="#csf-4">CSF-4 Complete identity</a>
    <a href="#csf-5">CSF-5 Outcomes recorded</a><a href="#csf-6">CSF-6 Doc ↔ dashboard sync</a>
    <a href="#standards">Industry standards (§2B)</a><a href="#home">⌂ Home</a>
  </div>
  <table>
    <thead><tr><th>#</th><th>Critical Success Factor</th><th>Without it</th><th>Proved by (<a href="#s5">KGI, §5</a>)</th><th>Worked daily by (<a href="#s5a">KPI, §5A</a>)</th><th>Owner</th></tr></thead>
    <tbody>
      <tr id="csf-0"><td data-l="#"><a href="#csf-0"><b>CSF-0</b></a><br><span class="b amber">Primary</span><br><span class="mono small">#csf-0</span></td>
        <td data-l="CSF"><b>Fully generated, automated, AI-driven SDLC — conforming and converging, eventually adaptive,
        autonomous, and recursively self-improving (RSI): a fully agentic platform, eventually an artificially
        superintelligent (ASI) platform.</b> The software development lifecycle itself — define → generate →
        test → gate → merge → operate → observe → improve — is generated from one definition per capability,
        automated end to end, and driven by AI agents under named human accountability, until the platform
        adapts, operates autonomously within delegated authority, and improves its own definitions, generators,
        agents, and policies through measured, gated loops. <b>Meta-agents</b> generate, coordinate, collaborate,
        communicate, and optimize daily toward the <b>world's best investment research, trading, and wealth
        platform</b> (§2.2.2). Full definition: <a href="#agentic-sdlc">§2.2.1</a> · <a href="#meta-agents">§2.2.2</a>.</td>
        <td data-l="Without it">The platform is merely software built by agents, not a fully agentic platform; convergence without generation, automation, adaptation, autonomy, and recursive self-improvement does not reach the goal</td>
        <td data-l="KGI">Capabilities fully generated from one definition 34/34 with parity; routine SDLC completed autonomously by agents under gates; RSI loops closed with measured gain and no regression (<a href="#s5">§5, CSF-0 KGIs</a>)</td>
        <td data-l="KPI">Generated-surface coverage; agent-executed SDLC step share; human interventions per run; adaptation / RSI cycle time and measured gain (<a href="#s5a">§5A, CSF-0 KPIs</a>)</td>
        <td data-l="Owner">CEO / OrgHub (outcome) · CTO / TekHub (generation) · CAIO / RSIHub (agents, RSI)</td></tr>
      <tr id="csf-1"><td data-l="#"><a href="#csf-1"><b>CSF-1</b></a><br><span class="mono small">#csf-1</span></td><td data-l="CSF"><b>Code converges to singularity</b> — actual deprecated code artifacts reach zero; docs follow in sync</td>
        <td data-l="Without it">Every other measure optimizes a duplicated platform</td>
        <td data-l="KGI">Door artifacts 154 → 0; code references 8,391 → 0</td>
        <td data-l="KPI">Code references removed/day (≈23 required); census shrink-only days</td><td data-l="Owner">CTO / TekHub</td></tr>
      <tr id="csf-2"><td data-l="#"><a href="#csf-2"><b>CSF-2</b></a><br><span class="mono small">#csf-2</span></td><td data-l="CSF"><b>One gateway registration generates every surface</b> — API, MCP, OpenAPI, client, registry, UI, tests from one definition</td>
        <td data-l="Without it">Surfaces drift; parity failures reach users</td>
        <td data-l="KGI">Gateway-only conformance 34/34 capabilities</td>
        <td data-l="KPI">Generation parity pass rate per release</td><td data-l="Owner">CTO / TekHub</td></tr>
      <tr id="csf-3"><td data-l="#"><a href="#csf-3"><b>CSF-3</b></a><br><span class="mono small">#csf-3</span></td><td data-l="CSF"><b>Work flows to zero queue</b> — PRs merge through the queue, proof from exact CI inputs</td>
        <td data-l="Without it">Convergence work stalls behind 65 open PRs</td>
        <td data-l="KGI">Open PRs 65 → 0 sustained</td>
        <td data-l="KPI">PR lead time; merges/week; queue age</td><td data-l="Owner">CEO / OrgHub</td></tr>
      <tr id="csf-4"><td data-l="#"><a href="#csf-4"><b>CSF-4</b></a><br><span class="mono small">#csf-4</span></td><td data-l="CSF"><b>Every capability has a complete identity</b> — definition, owner, hub, registration, terminology, document, tests, SLO</td>
        <td data-l="Without it">SupraOps and SupraKit (owner CTO/TekHub) stay outside the one count in suprahub.md</td>
        <td data-l="KGI">Identity completion 34/34; count single-sourced</td>
        <td data-l="KPI">Identities completed/week</td><td data-l="Owner">Capability owners</td></tr>
      <tr id="csf-5"><td data-l="#"><a href="#csf-5"><b>CSF-5</b></a><br><span class="mono small">#csf-5</span></td><td data-l="CSF"><b>Reliability, financial, and customer outcomes are recorded</b> — SLI/SLO, metering, unit cost on record</td>
        <td data-l="Without it">“Optimizing” is a claim with no evidence</td>
        <td data-l="KGI">SLO attainment; metered revenue &amp; cost/run on dashboard</td>
        <td data-l="KPI">SLI recording coverage; error-budget burn rate</td><td data-l="Owner">COO · CFO · CBO</td></tr>
      <tr id="csf-6"><td data-l="#"><a href="#csf-6"><b>CSF-6</b></a><br><span class="mono small">#csf-6</span></td><td data-l="CSF"><b>Document and dashboard stay in sync, both ways</b> — one definition, generated view, archived snapshots</td>
        <td data-l="Without it">Two versions of the truth; decisions made on stale numbers</td>
        <td data-l="KGI">Archived snapshots 12 + 4 + 1; sync register (§13) zero stale rows</td>
        <td data-l="KPI">Doc↔dashboard sync lag (days); stale rows open</td><td data-l="Owner">CEO / OrgHub</td></tr>
    </tbody>
  </table>
  <h3 id="agentic-sdlc">2.2.1 CSF-0 defined — fully generated, automated, AI-driven SDLC; adaptive, autonomous, RSI, ASI
    <a class="anchor-link" href="#agentic-sdlc">#agentic-sdlc</a> <a class="anchor-link" href="#csf-0">#csf-0</a></h3>
  <p class="small">Terminology, defined once here and used with exactly these meanings everywhere on this
  dashboard. <b>SDLC</b> = software development lifecycle. <b>RSI</b> = recursive self-improvement.
  <b>ASI</b> = artificial superintelligence. “Eventually” is part of the definition: adaptive, autonomous,
  RSI, and ASI are staged outcomes proven by the <a href="#s5">KGIs (§5)</a> and worked daily by the
  <a href="#s5a">KPIs (§5A)</a> — none of them is claimed at the 2026-12-28 baseline, where their measures
  are <span class="nr">not recorded</span>.</p>
  <table>
    <thead><tr><th>Term</th><th>Definition (this platform)</th><th>Proof it holds</th></tr></thead>
    <tbody>
      <tr><td data-l="Term"><b>Fully generated</b></td>
        <td data-l="Definition">One definition per capability/operation (with its one schema) generates every surface:
        API, MCP, OpenAPI, client, registry, UI, tests, and documentation/dashboard views. Generated artifacts are
        regenerated, never hand-edited; hand-written code is the definition and the domain logic only. No parallel
        hand-built surface exists beside the generated one.</td>
        <td data-l="Proof">Generated-surface coverage 34/34; generation parity 100%; hand-edited generated artifacts = 0 (KPI §5A, KGI §5)</td></tr>
      <tr><td data-l="Term"><b>Automated</b></td>
        <td data-l="Definition">The SDLC runs end to end without manual handoffs: define → generate → test → gate →
        merge queue → operate → observe → archive → improve. Logic lives in modular, externalized, parameterized
        scripts/generators; a workflow only calls the script, it does not contain the logic.</td>
        <td data-l="Proof">SDLC steps automated end to end; manual handoffs per run falling to exceptions only</td></tr>
      <tr><td data-l="Term"><b>AI-driven SDLC</b></td>
        <td data-l="Definition">AI agents do the SDLC work — analysis, design, definition, code, tests, documentation,
        review preparation, remediation, reporting — consuming capabilities through MCP over the one gateway.
        Agents hold no capability themselves and pass the same gates as any contributor; a named human owner
        remains accountable for every capability and decision.</td>
        <td data-l="Proof">Agent-executed SDLC step share recorded and rising; gate first-pass rate; zero gate bypasses</td></tr>
      <tr><td data-l="Term"><a href="#conforming"><b>Conforming</b></a> · <a href="#complying"><b>Complying</b></a></td>
        <td data-l="Definition">The generated platform conforms to its adopted definitions and standards, and complies
        with mandatory external obligations — industry meanings in <a href="#standards">§2B</a>, read in <a href="#s7">§7</a>.
        Generation is how conformance is achieved by construction, not by inspection after the fact.</td>
        <td data-l="Proof">Identity complete 34/34; parity and gates green on current main; no undeclared weakening</td></tr>
      <tr><td data-l="Term"><a href="#converging"><b>Converging</b></a></td>
        <td data-l="Definition">Singularity in motion toward one of everything: duplicated and deprecated paths are
        archived zero-live, consumers rerouted to the one generated surface (<a href="#csf-1">CSF-1</a>,
        <a href="#supraone">SupraOne</a>). Convergence is necessary for CSF-0 and not sufficient for it.</td>
        <td data-l="Proof">Actual code first: 154 door artifacts → 0; 8,391 code references → 0, docs in sync (§10)</td></tr>
      <tr><td data-l="Term"><b>Adaptive</b></td>
        <td data-l="Definition">The platform changes itself in response to measured signals — telemetry, proof
        failures, outcomes, feedback — by adjusting definitions, parameters, or policies within governed bounds,
        regenerating, and measuring whether the change actually improved the outcome.</td>
        <td data-l="Proof">Adaptation cycles closed with measured gain; cycle time signal → regenerated → measured</td></tr>
      <tr><td data-l="Term"><b>Autonomous</b></td>
        <td data-l="Definition">Agents initiate, execute, verify, and remediate routine SDLC and platform work
        end to end without human prompting at each step, inside explicitly delegated authority. Exceptions,
        irreversible actions, and anything outside delegated authority escalate to the named human owner.
        Autonomy never removes accountability and never bypasses a gate.</td>
        <td data-l="Proof">Routine runs completed autonomously; human interventions per run; escalations correct; unauthorized actions = 0 (KRI §6)</td></tr>
      <tr id="rsi-asi"><td data-l="Term"><b>Recursively self-improving (RSI)</b>
        <a class="anchor-link" href="#rsi-asi">#rsi-asi</a></td>
        <td data-l="Definition">The platform improves the machinery that improves the platform: its definitions,
        generators, agents, skills, policies, and measures. Each RSI loop is itself generated, tested, gated,
        merged through the queue, and archived, and the next loop starts from the improved machinery — so
        capability gains compound instead of resetting. Self-improvement is never uncontrolled self-modification:
        every loop carries proof, a named owner, and a regression check.</td>
        <td data-l="Proof">RSI loops closed per period; measured gain per loop (lead time, first-pass rate, cost, quality); regression rate = 0 tolerated unremediated</td></tr>
      <tr><td data-l="Term"><b>Fully agentic platform</b></td>
        <td data-l="Definition">Every capability is agent-operable through MCP from its one generated definition,
        and the platform is built, operated, and improved by agents under human accountability — the combined
        state of fully generated + automated + AI-driven + conforming + converging + adaptive + autonomous.</td>
        <td data-l="Proof">All CSF-0 KGIs green together (§5); no capability reachable only by hand</td></tr>
      <tr><td data-l="Term"><b>Artificially superintelligent (ASI) platform</b></td>
        <td data-l="Definition">The eventual term for the fully agentic, recursively self-improving platform when
        its compounded capability — reasoning, generation, adaptation, and autonomous execution across every
        hub — demonstrably exceeds what any single human team or single agent could do, proven on recorded
        measures. ASI is a defined destination in this terminology, <b>not a current claim</b>: no ASI level,
        score, or benchmark is asserted until the CSF-0 KGIs and RSI gains are recorded and sustained.</td>
        <td data-l="Proof">Sustained CSF-0 KGI attainment + compounding RSI gains on record; assessed, never asserted</td></tr>
    </tbody>
  </table>
  <div class="hier">
    <div><b>Stage 1 · Generated</b><span>One definition generates every surface, parity proven (CSF-2).</span></div>
    <div><b>Stage 2 · Automated + AI-driven</b><span>Agents run the SDLC end to end through gates; humans own outcomes and exceptions.</span></div>
    <div><b>Stage 3 · Conforming + converging</b><span>Singularity achieved in code, docs in sync; measuring/predicting recorded (level 4, §2B).</span></div>
    <div><b>Stage 4 · Adaptive</b><span>Measured signals change definitions/parameters; gains verified, regressions reverted.</span></div>
    <div><b>Stage 5 · Autonomous</b><span>Routine work initiates and completes without prompting, inside delegated authority; exceptions escalate.</span></div>
    <div><b>Stage 6 · RSI → ASI platform</b><span>Recursive self-improvement compounds across definitions, generators, agents, and policies; ASI claimed only on sustained recorded proof.</span></div>
  </div>
  <p class="small"><b>Ownership:</b> CEO / OrgHub owns CSF-0 as the platform outcome; CTO / TekHub owns
  generation and automation; CAIO / RSIHub owns agent capability and RSI loops; CLO / GRCHub owns gates,
  proof, and delegated-authority limits; every capability owner answers for their capability reaching each stage.</p>
  <h3 id="meta-agents">2.2.2 Meta-agents — generating, coordinating, collaborating, communicating, optimizing daily:
  the world's best investment research, trading, and wealth platform
    <a class="anchor-link" href="#meta-agents">#meta-agents</a> <a class="anchor-link" href="#csf-0">#csf-0</a></h3>
  <p class="small">CSF-0's operating layer and purpose. A <b>meta-agent</b> is an agent whose work is other
  agents and the platform itself: it generates agents, definitions, and surfaces; coordinates their work across
  hubs; collaborates with peer agents and human owners; communicates decisions with provenance; and optimizes
  the whole system daily. The purpose all of it serves is the <b>world's best investment research, trading, and
  wealth platform</b>. “World's best” is the defined goal, <b>not a claimed ranking</b>: it is proven only by
  recorded research quality, trading outcomes, and wealth outcomes against named benchmarks (§5), none of which
  is recorded at the 2026-12-28 baseline — so no best-in-world, return, or performance claim is made today.</p>
  <table>
    <thead><tr><th>Meta-agent function</th><th>Definition (this platform)</th><th>Proof it holds (KPI §5A / KGI §5)</th></tr></thead>
    <tbody>
      <tr><td data-l="Function"><b>Generating</b></td>
        <td data-l="Definition">Meta-agents generate capability/operation definitions, specialist agents, skills,
        tests, documentation, research, and reports from one definition each — regenerated, never hand-edited
        copies (§2.2.1, fully generated).</td>
        <td data-l="Proof">Definitions/agents generated per period; generated-surface coverage; hand-edited generated artifacts = 0</td></tr>
      <tr><td data-l="Function"><b>Coordinating</b></td>
        <td data-l="Definition">Meta-agents plan, schedule, sequence, and deconflict work across the 11 hubs and
        34 capabilities — one scheduler, one engine, one gate — so no two agents build the same thing and no
        work waits unowned.</td>
        <td data-l="Proof">Coordinated runs completed; duplicate/parallel work detected = 0 tolerated; queue age falling</td></tr>
      <tr><td data-l="Function"><b>Collaborating</b></td>
        <td data-l="Definition">Agents and human owners work as one fleet: shared definitions and terminology,
        review and proof passed between lanes, disagreement resolved by evidence and named ownership — never by
        parallel forks of the truth.</td>
        <td data-l="Proof">Cross-lane handoffs completed first-pass; proof accepted without rework; forks/duplicates = 0</td></tr>
      <tr><td data-l="Function"><b>Communicating</b></td>
        <td data-l="Definition">Every material decision, research finding, trade rationale, and status is
        communicated with provenance — source, definition, evidence, owner, and outcome — through the generated
        surfaces (API/MCP/UI/reports), in canonical terminology, honest about what is unknown.</td>
        <td data-l="Proof">Communications with complete provenance; status-unavailable never reported as success</td></tr>
      <tr><td data-l="Function"><b>Optimizing daily</b></td>
        <td data-l="Definition">A daily optimization cycle over the whole platform: observe outcomes and signals,
        identify the largest measured gap, generate the improvement, gate and merge it, measure the gain, archive
        the day. Daily optimizing is the operating rhythm of adaptive + autonomous + RSI (§2.2.1), not a
        periodic project.</td>
        <td data-l="Proof">Daily cycles completed / days elapsed; measured gain per cycle; burn-down falling daily (§10)</td></tr>
    </tbody>
  </table>
  <div class="grid2">
    <div class="card"><h4>Investment research</h4>
      <p>Meta-agents generate and coordinate research across markets, instruments, and strategies; every finding
      carries sources, method, and confidence, and is scored against what actually happened.</p>
      <ul><li>Coverage &amp; freshness of research: <span class="nr">not recorded</span></li>
      <li>Research accuracy vs outcome (scored, benchmarked): <span class="nr">not recorded</span></li>
      <li>Time from signal to communicated, provenanced finding: <span class="nr">not recorded</span></li></ul></div>
    <div class="card"><h4>Trading</h4>
      <p>Research becomes governed trading decisions. Honesty contract stands: filled/executed only on an
      explicit success signal; queued is queued; unavailable is unknown. <b>Paper-first</b> — no live trading
      and no automatic order placement or promotion without separate human authorization.</p>
      <ul><li>Paper-trading outcomes vs named benchmark, risk-adjusted: <span class="nr">not recorded</span></li>
      <li>Decision-to-execution latency &amp; slippage: <span class="nr">not recorded</span></li>
      <li>Status-unavailable rate: <span class="nr">not recorded</span></li></ul></div>
    <div class="card"><h4>Wealth</h4>
      <p>Trading and research compound into wealth outcomes for the people the platform serves: goals,
      portfolios, risk, cost, and after-cost results, communicated plainly.</p>
      <ul><li>Wealth outcomes vs goal/benchmark, after cost: <span class="nr">not recorded</span></li>
      <li>Risk taken per unit of return: <span class="nr">not recorded</span></li>
      <li>Cost per account / per run: <span class="nr">not recorded</span> (CSF-5)</li></ul></div>
    <div class="card"><h4>“World's best” — how it would be proven</h4>
      <p>Only by sustained, recorded evidence, assessed never asserted: research accuracy, risk-adjusted
      trading outcomes, and after-cost wealth outcomes against named external benchmarks, plus the CSF-0
      generation/autonomy/RSI KGIs — held over rolling periods and archived (§12). Until those baselines exist,
      the honest reading is <span class="nr">not recorded</span>.</p></div>
  </div>
  <p class="small"><b>Ownership:</b> CEO / OrgHub owns the goal; CAIO / RSIHub owns meta-agent capability;
  CIO / InvHub owns research, trading, and wealth outcomes; CLO / GRCHub owns trading/legal authorization
  limits and proof; CTO / TekHub owns the generated platform meta-agents run on.</p>
  <h3 id="standards-summary">2.3 Standards this dashboard conforms to <a class="anchor-link" href="#standards">#standards §2B</a></h3>
  <div class="grid2">
    <div class="card"><h4><a href="#supraone">SupraOne (operating model)</a></h4><p>One implementation, proven not asserted — Create on reuse proof, Survivor/Deprecate/Archive on evidence (<span class="mono">docs/supra/supraone.md</span>). Included in every reading below: a duplicated path is a SupraOne gap, counted by the generated proof census. Not a capability; no count change.</p></div>
    <div class="card"><h4><a href="#std-cobit">COBIT 2019</a></h4><p>Governance <b>EDM</b> (Evaluate, Direct, Monitor) over management
      <b>APO</b> (Align, Plan, Organize), <b>BAI</b> (Build, Acquire, Implement), <b>DSS</b> (Deliver, Service, Support),
      <b>MEA</b> (Monitor, Evaluate, Assess). Goals cascade, capability/maturity levels, RACI, information quality.</p></div>
    <div class="card"><h4><a href="#bsc">Balanced Scorecard</a></h4><p>Financial · Customer · Internal Process · Learning &amp; Growth —
      the four executive perspectives in §3, each mapped to its COBIT domains.</p></div>
    <div class="card"><h4><a href="#s11">Reliability practice</a></h4><p>SLI/SLO with error budgets, plus DORA delivery measures
      (deployment frequency, lead time, change-failure rate, time to restore) in §11.</p></div>
    <div class="card"><h4>Organizational models</h4><p><a href="#model-mckinsey">McKinsey 7S &amp; OHI</a>,
      <a href="#model-bcg">BCG Bionic Organization</a>, <a href="#model-deloitte">Deloitte human capital /
      operating model</a> — set out in full in <a href="#models">§2A</a>. Adopted only where they add a measure
      COBIT + BSC do not already carry — no parallel scorecard.</p></div>
    <div class="card"><h4><a href="#standards">Industry-standards model for the four states (§2B) →</a></h4>
      <p>No single standard carries conforming → complying → converging → optimizing as one model.
      <a href="#std-cobit">COBIT 2019 / CMMI</a> carry the maturity spine ending in Optimizing;
      <a href="#std-iso">ISO</a> and <a href="#std-togaf">TOGAF</a> define conforming vs complying;
      architecture rationalisation carries converging; <a href="#std-itil">ITIL</a> and
      <a href="#std-excellence">EFQM / Baldrige / Shingo</a> add value, people, and continual improvement.
      §2B adopts that composite — we do not build our own.</p></div>
  </div>
</section>

<!-- 2A Models -->
<section id="models">
  <h2><span class="no">2A</span>Organizational models — McKinsey · BCG · Deloitte</h2>
  <p class="lede">The consulting models discussed for this dashboard, included as <b>diagnostic lenses</b> that
  feed the one scorecard (<a href="#bsc">BSC × COBIT, §3</a>) — never as parallel scores. Each model below states
  what it examines, what it adds that COBIT + BSC do not already carry, the measure it contributes here, and its
  baseline. No proprietary survey has been run: where a model needs an assessment, the baseline is honestly
  <span class="nr">not assessed</span>, with the assessment itself as the key result.</p>
  <div class="persp-links">
    <a href="#model-mckinsey">McKinsey 7S &amp; OHI</a><a href="#model-bcg">BCG Bionic Organization</a>
    <a href="#model-deloitte">Deloitte human capital &amp; operating model</a><a href="#bsc">→ Balanced Scorecard (§3)</a>
    <a href="#csf">CSF (§2.2)</a><a href="#standards">Industry standards (§2B)</a><a href="#home">⌂ Home</a>
  </div>
  <div class="grid2">
    <div class="card model" id="model-mckinsey"><h4><span class="firm">McKinsey</span> — 7S Framework</h4>
      <p>Alignment diagnostic: hard elements and soft elements must reinforce each other, or change stalls.</p>
      <div class="dimchips"><span>Strategy</span><span>Structure</span><span>Systems</span><span>Shared Values</span><span>Style</span><span>Staff</span><span>Skills</span></div>
      <ul>
        <li><b>Adds:</b> the soft-element check COBIT does not make — shared values, style, staff, skills behind the structure.</li>
        <li><b>Here:</b> read against the 11 hubs / 34 capabilities — Structure = hubs, Systems = gateway + gates, Shared Values = singularity &amp; honesty contract.</li>
        <li><b>Measure:</b> 7S alignment assessed per hub, annually. Baseline: <span class="nr">not assessed</span>.</li>
        <li><b>Maps to:</b> BSC Learning &amp; Growth + Internal Process; COBIT APO.</li>
      </ul></div>
    <div class="card model" id="model-mckinsey-ohi"><h4><span class="firm">McKinsey</span> — Organizational Health Index (OHI)</h4>
      <p>Health as a leading indicator of performance: healthy organizations sustain results; unhealthy ones borrow them.</p>
      <div class="dimchips"><span>Direction</span><span>Leadership</span><span>Culture &amp; Climate</span><span>Accountability</span><span>Coordination &amp; Control</span><span>Capabilities</span><span>Motivation</span><span>External Orientation</span><span>Innovation &amp; Learning</span></div>
      <ul>
        <li><b>Adds:</b> an organizational-health reading beside delivery numbers — the “can this fleet sustain it?” question.</li>
        <li><b>Here:</b> Accountability ↔ one owner per capability; Coordination &amp; Control ↔ gates + merge queue; External Orientation ↔ customer perspective (§3).</li>
        <li><b>Measure:</b> OHI-style health assessment, annual, trend archived (§12). Baseline: <span class="nr">not assessed — no score is claimed</span>.</li>
        <li><b>Maps to:</b> all four BSC perspectives; COBIT EDM + MEA.</li>
      </ul></div>
    <div class="card model" id="model-bcg"><h4><span class="firm">BCG</span> — Bionic Organization</h4>
      <p>Human capability and technology/AI combined: machines generate and execute at scale, people own judgment,
      purpose, and accountability.</p>
      <div class="dimchips"><span>Human + machine</span><span>Agile teams</span><span>Data &amp; AI platforms</span><span>Generated surfaces</span><span>Named human accountability</span></div>
      <ul>
        <li><b>Adds:</b> the agent-fleet lens — this platform is run by human owners with AI lanes, so “bionic” is literal here, not a metaphor.</li>
        <li><b>Here:</b> one definition generating API/MCP/UI/tests is the machine half; capability owners, gates, and proof discipline are the human half. Neither half alone passes.</li>
        <li><b>Measure:</b> % capabilities fully generated from one definition with a named human owner; agent work merged only through the same gates — the <a href="#csf-0">CSF-0 (primary)</a> KGI/KPI set (§5/§5A), including adaptive, autonomous, and RSI stages. Baseline: <span class="nr">not recorded per capability</span> (§8).</li>
        <li><b>Maps to:</b> BSC Internal Process + Learning; COBIT BAI + DSS. BCG’s portfolio (growth-share) matrix is deliberately <b>not</b> adopted — it classifies businesses, not organizational excellence.</li>
      </ul></div>
    <div class="card model" id="model-deloitte"><h4><span class="firm">Deloitte</span> — Human Capital &amp; Operating Model</h4>
      <p>Organization performance through people and design: workforce, leadership, culture, and the operating
      model that connects strategy to daily work.</p>
      <div class="dimchips"><span>Workforce &amp; skills</span><span>Leadership</span><span>Culture</span><span>Organization design</span><span>Operating model</span><span>Talent systems</span></div>
      <ul>
        <li><b>Adds:</b> the people-system check — skills, capacity, and design clarity behind the capability map; where COBIT asks “is it governed?”, Deloitte asks “can the people run it?”</li>
        <li><b>Here:</b> identity completion (§8) is the operating-model test — a capability without a named owner is a design defect, not a staffing note. Quota/capacity is a workforce constraint on this dashboard, recorded not assumed.</li>
        <li><b>Measure:</b> capabilities with owner + skills + capacity recorded. Ownership verified live on main
        (<span class="mono">docs/supra/suprahub.md</span>, 2026-12-28): all <b>32</b> on-record capabilities assigned —
        SupraPub and SupraDoc are <b>OpsHub/COO</b> (TekHub stewards runtime), <b>CLO/GRCHub owns SupraPre, SupraAud, SupraIVV</b>; <b>CISO/SecHub owns SupraSec and SupraWho only</b>; <b>SupraOps and SupraKit — owner CTO/TekHub</b>, not yet in suprahub.md.</li>
        <li><b>Maps to:</b> BSC Learning &amp; Growth; COBIT APO07 + APO01.</li>
      </ul></div>
  </div>
  <h3>2A.1 How the models combine — one scorecard, three lenses</h3>
  <table>
    <thead><tr><th>Lens</th><th>Question it answers</th><th>Feeds (BSC §3)</th><th>Cadence</th><th>Baseline 2026-12-28</th></tr></thead>
    <tbody>
      <tr><td data-l="Lens"><b>McKinsey 7S</b></td><td data-l="Question">Are strategy, structure, systems, values, style, staff, and skills aligned?</td>
        <td data-l="Feeds">Learning · Internal</td><td data-l="Cadence">Annual, per hub</td><td data-l="Baseline"><span class="nr">not assessed</span></td></tr>
      <tr><td data-l="Lens"><b>McKinsey OHI</b></td><td data-l="Question">Is the organization healthy enough to sustain performance?</td>
        <td data-l="Feeds">All four perspectives</td><td data-l="Cadence">Annual</td><td data-l="Baseline"><span class="nr">not assessed</span></td></tr>
      <tr><td data-l="Lens"><b>BCG Bionic</b></td><td data-l="Question">Do humans + machines together generate, execute, and stay accountable?</td>
        <td data-l="Feeds">Internal · Learning</td><td data-l="Cadence">Quarterly</td><td data-l="Baseline"><span class="nr">not recorded per capability</span></td></tr>
      <tr><td data-l="Lens"><b>Deloitte HC / Operating Model</b></td><td data-l="Question">Can the people system — skills, leadership, design — run this operating model?</td>
        <td data-l="Feeds">Learning · Customer</td><td data-l="Cadence">Quarterly</td><td data-l="Baseline">32/32 assigned on main; SupraOps + SupraKit — owner CTO/TekHub</td></tr>
      <tr><td data-l="Lens"><a href="#std-excellence"><b>EFQM · Baldrige · Shingo</b></a> (excellence models, §2B)</td>
        <td data-l="Question">Direction/execution/results (EFQM), leadership-to-results (Baldrige), principles → behaviours → results (Shingo) — adopted in <a href="#standards">§2B</a> as the value/people/continual-improvement factors; Bain Results Delivery held as reference.</td>
        <td data-l="Feeds">All four perspectives</td><td data-l="Cadence">Annual lens</td><td data-l="Baseline"><span class="nr">not assessed</span></td></tr>
    </tbody>
  </table>
  <p class="src">Adoption rule: a model earns a measure on this dashboard only where it adds one COBIT + BSC do
  not already carry. Model names are used descriptively; no firm’s proprietary instrument, benchmark, or score
  is claimed until that assessment is actually run and archived.</p>
</section>


<!-- 2B Industry standards -->
<section id="standards">
  <h2><span class="no">2B</span>Industry standards — conforming, complying, converging, optimizing
    <a class="anchor-link" href="#standards">#standards</a></h2>
  <p class="lede"><b>Answer first:</b> no single industry standard or framework carries the exact sequence
  <b>conforming → complying → converging → optimizing</b> as its model — so building our own four-word model
  would be inventing one. Each part <i>is</i> carried by established industry models, and those models add
  factors our four words miss. This dashboard therefore <b>adopts the composite below</b>: the four words stay
  as the executive shorthand (<a href="#s7">§7</a>), every word is anchored to the standard that defines it,
  maturity is scored on the industry spine, and the extra factors are read alongside. No certification,
  maturity level, or proprietary score is claimed until that assessment is actually run.</p>
  <div class="persp-links">
    <a href="#conforming">Conforming</a><a href="#complying">Complying</a><a href="#converging">Converging</a>
    <a href="#optimizing">Optimizing</a><a href="#maturity-spine">Maturity spine 0–5</a>
    <a href="#factor-value">Value &amp; outcomes</a><a href="#factor-risk">Risk &amp; assurance</a>
    <a href="#factor-people">People &amp; continual improvement</a>
    <a href="#csf">CSF (§2.2)</a><a href="#bsc">BSC (§3)</a><a href="#home">⌂ Home</a>
  </div>

  <h3>2B.1 Where each of our four words lives in industry models</h3>
  <table>
    <thead><tr><th>Our state (§7)</th><th>Industry model that carries it</th><th>What the standard actually says</th><th>Evidence here</th></tr></thead>
    <tbody>
      <tr><td data-l="State"><a href="#conforming"><b>Conforming</b></a></td>
        <td data-l="Model"><a href="#std-iso">ISO conformity</a> · <a href="#std-togaf">TOGAF conformance levels</a> · <a href="#std-cobit">COBIT/CMMI Defined (level 3)</a></td>
        <td data-l="Standard">ISO: conformity is fulfilment of a requirement you have adopted (a standard, specification, or your own documented arrangements); a failure is a <i>nonconformity</i>. TOGAF grades it: <i>Conformant</i> = all specified features implemented in accordance with the specification (extras may exist); <i>Fully Conformant</i> = full correspondence, nothing extra. COBIT/CMMI level 3 = well-defined, organisation-wide standard process using organisational assets.</td>
        <td data-l="Evidence">One capability definition, canonical terminology, identity complete (<a href="#s8">§8</a>); target reading: Fully Conformant — no extras outside the definition.</td></tr>
      <tr><td data-l="State"><a href="#complying"><b>Complying</b></a></td>
        <td data-l="Model"><a href="#std-iso">ISO compliance</a> · <a href="#std-togaf">TOGAF architecture compliance</a> · <a href="#std-cobit">COBIT EDM/MEA</a></td>
        <td data-l="Standard">ISO reserves <i>compliance</i> for obligations imposed from outside — law, regulation, licence, contract; you cannot opt out. TOGAF <i>Compliant</i> = every implemented feature is covered by the specification and in accordance with it (some specified features may be missing), proven by Architecture Compliance Reviews. <b>Terminology correction for our documents:</b> passing our own gates is conformity to adopted standards; complying is reserved for mandatory external obligations plus gate evidence — §7 reads it that way from now on.</td>
        <td data-l="Evidence">Mandatory obligations met; Policy Gate, enrollment, doc-sync, parity green on current main; compliance reviews recorded; no undeclared gate weakening (<a href="#s6">KRI, §6</a>).</td></tr>
      <tr><td data-l="State"><a href="#converging"><b>Converging</b></a></td>
        <td data-l="Model">Enterprise-architecture rationalisation / standardisation / consolidation · EA maturity (Ross, Weill &amp; Robertson) · <a href="#supraone">SupraOne</a></td>
        <td data-l="Standard">No maturity model names a “converging” level. The industry discipline is rationalise → standardise → consolidate the portfolio onto shared platforms, and EA maturity runs Business Silos → Standardized Technology → Optimized Core → Business Modularity. Our singularity programme is that discipline, with SupraOne survivor/deprecate/archive as the local proof rule.</td>
        <td data-l="Evidence">Actual code first: <a href="#s10">154 door artifacts → 0, 8,391 code references → 0</a>, consumers rerouted to the one gateway, docs in sync.</td></tr>
      <tr><td data-l="State"><a href="#optimizing"><b>Optimizing</b></a></td>
        <td data-l="Model"><a href="#std-cobit">COBIT 2019 level 5 · CMMI level 5</a> · <a href="#std-itil">ITIL “optimize and automate”</a></td>
        <td data-l="Standard">Optimizing is the top of the industry maturity spine, not a synonym for “improving”: COBIT level 5 = well-defined, performance measured <i>in order to improve</i>, continuous improvement pursued; CMMI level 5 = stable, flexible, continuous improvement from quantitative understanding. ITIL adds the order: optimise the work first, then automate — never automate a bad process.</td>
        <td data-l="Evidence">Recorded SLI/SLO within error budget, unit cost falling, maturity assessed (<a href="#s11">§11</a>). <span class="nr">Not yet measurable platform-wide.</span></td></tr>
    </tbody>
  </table>

  <h3 id="maturity-spine">2B.2 The maturity spine industry adds — measuring/predicting comes before optimizing
    <a class="anchor-link" href="#maturity-spine">#maturity-spine</a></h3>
  <p class="small">COBIT 2019 (capability per process, maturity per focus area) and CMMI share this 0–5 spine.
  It is cumulative: a level counts only when every level beneath it holds. Our four states map onto it —
  and it exposes the missing step in our shorthand: <b>quantitatively managed / predictable (level 4)</b>.
  Without recorded measurement there is no optimizing, only assertion.</p>
  <div class="hier">
    <div><b>0 · Incomplete</b><span>Lacks basic capability; purpose not reliably achieved.</span></div>
    <div><b>1 · Initial / Performed</b><span>More or less achieves its purpose, intuitively, not very organised — heroics.</span></div>
    <div><b>2 · Managed</b><span>Basic but complete set of activities; planned, performed, measured, controlled.</span></div>
    <div><b>3 · Defined / Established → <a href="#conforming">Conforming</a></b><span>Well-defined organisation-wide standard using organisational assets; tailored, comparable.</span></div>
    <div><b>4 · Quantitatively Managed / Predictable → measuring</b><span>Well-defined and quantitatively measured; performance predictable within limits. <b>This is the factor our four words missed</b> — SLI/SLO, DORA, unit cost recorded (<a href="#s11">§11</a>, <a href="#csf-5">CSF-5</a>).</span></div>
    <div><b>5 · Optimizing → <a href="#optimizing">Optimizing</a></b><span>Measured in order to improve; continuous improvement and innovation from quantitative understanding.</span></div>
  </div>
  <p class="small"><a href="#complying">Complying</a> and <a href="#converging">converging</a> are not maturity
  levels: compliance is an obligation state proven by reviews at every level, and convergence is the
  rationalisation programme that moves a duplicated estate up the spine. Platform maturity level today:
  <span class="nr">not assessed — no level is claimed</span>; assessing capability per capability is the
  quarterly key result (<a href="#s4">§4</a>).</p>

  <h3>2B.3 Other aspects industry models include — adopted as cross-cutting factors</h3>
  <p class="small">Excellence and service models read four further factors at <i>every</i> maturity level.
  They are dimensions, not extra steps, and each already has a home on this dashboard:</p>
  <div class="grid2">
    <div class="card" id="factor-value"><h4>Value &amp; outcomes <a class="anchor-link" href="#factor-value">#factor-value</a></h4>
      <p>ITIL: focus on value, defined by the customer/stakeholder. EFQM: Results. Baldrige: Results.
      <a href="#bsc">BSC</a> Financial + Customer perspectives. Optimizing a process nobody values is waste.</p>
      <p><b>Here:</b> <a href="#bsc-financial">Financial</a> and <a href="#bsc-customer">Customer</a> are
      <span class="nr">not recorded</span> — the largest gap in the current reading (<a href="#csf-5">CSF-5</a>).</p></div>
    <div class="card" id="factor-risk"><h4>Risk, assurance &amp; resilience <a class="anchor-link" href="#factor-risk">#factor-risk</a></h4>
      <p>COBIT EDM03/APO12 (risk), MEA (monitor, evaluate, assess); compliance obligations and assurance
      independent of the team doing the work.</p>
      <p><b>Here:</b> <a href="#s6">KRIs (§6)</a>, <a href="#s11">error budgets (§11)</a>, proof from exact CI
      inputs, stayed-closed verification.</p></div>
    <div class="card" id="factor-people"><h4>People, culture, leadership &amp; continual improvement <a class="anchor-link" href="#factor-people">#factor-people</a></h4>
      <p>EFQM Direction (purpose, culture, leadership); Baldrige Leadership + Workforce; Shingo cultural
      enablers and enterprise alignment; ITIL continual improvement at every level; PDCA.</p>
      <p><b>Here:</b> <a href="#models">McKinsey · BCG · Deloitte lenses (§2A)</a>,
      <a href="#bsc-learning">BSC Learning &amp; Growth</a> — <span class="nr">not assessed</span> yet.</p></div>
    <div class="card" id="factor-sustain"><h4>Stakeholders &amp; sustainability <a class="anchor-link" href="#factor-sustain">#factor-sustain</a></h4>
      <p>EFQM engaging stakeholders and creating sustainable value; Baldrige societal responsibility.
      Recorded here so the factor is visible, not silently dropped.</p>
      <p><b>Here:</b> <span class="nr">not recorded</span> — CEO to decide whether it earns a measure or stays
      a stated non-goal for this platform.</p></div>
  </div>

  <h3>2B.4 Standards adopted — what each contributes, what we do not claim</h3>
  <table>
    <thead><tr><th>Standard / model</th><th>Adopted for</th><th>Not claimed</th><th>Dashboard home</th></tr></thead>
    <tbody>
      <tr id="std-cobit"><td data-l="Standard"><b>COBIT 2019</b> (ISACA) + <b>CMMI</b>
        <a class="anchor-link" href="#std-cobit">#std-cobit</a></td>
        <td data-l="Adopted">Governance/management domains (EDM, APO, BAI, DSS, MEA), goals cascade, and the 0–5 capability/maturity spine ending in Optimizing. CMMI levels:
        <a href="https://cmmiinstitute.com/learning/appraisals/levels">cmmiinstitute.com/learning/appraisals/levels</a></td>
        <td data-l="Not claimed">No COBIT/CMMI appraisal, capability level, or maturity score until assessed per process/capability.</td>
        <td data-l="Home"><a href="#bsc">§3 BSC × COBIT</a> · <a href="#maturity-spine">spine above</a></td></tr>
      <tr id="std-iso"><td data-l="Standard"><b>ISO conformity vs compliance</b>
        <a class="anchor-link" href="#std-iso">#std-iso</a></td>
        <td data-l="Adopted">Vocabulary discipline: <i>conformity/conformance</i> to adopted standards and specifications (failure = nonconformity); <i>compliance</i> only for law, regulation, licence, contract. PDCA continual improvement.</td>
        <td data-l="Not claimed">No ISO certification or conformity claim for any management system.</td>
        <td data-l="Home"><a href="#conforming">Conforming</a> · <a href="#complying">Complying</a> (§7)</td></tr>
      <tr id="std-togaf"><td data-l="Standard"><b>TOGAF</b> architecture compliance &amp; conformance
        <a class="anchor-link" href="#std-togaf">#std-togaf</a></td>
        <td data-l="Adopted">Six conformance levels (Irrelevant, Consistent, Compliant, Conformant, Fully Conformant, Non-conformant) and Architecture Compliance Reviews as the proof mechanism for “one definition, gateway only”.
        <a href="https://www.opengroup.org/architecture/doc-review/protected-d3/htmlclean/chap46.html">opengroup.org — Architecture Compliance</a></td>
        <td data-l="Not claimed">No TOGAF certification; conformance level per capability <span class="nr">not yet assessed</span>.</td>
        <td data-l="Home"><a href="#s8">§8 Capability identity</a> · <a href="#csf-2">CSF-2</a></td></tr>
      <tr id="std-itil"><td data-l="Standard"><b>ITIL 4</b> service value system
        <a class="anchor-link" href="#std-itil">#std-itil</a></td>
        <td data-l="Adopted">Focus on value; start where you are; progress iteratively with feedback; think holistically; keep it simple; <b>optimize and automate</b> (in that order); continual improvement at every level.</td>
        <td data-l="Not claimed">No ITIL practice maturity score.</td>
        <td data-l="Home"><a href="#factor-value">Value factor</a> · <a href="#s11">§11 Reliability</a></td></tr>
      <tr id="std-excellence"><td data-l="Standard"><b>EFQM · Baldrige · Shingo</b> excellence models
        <a class="anchor-link" href="#std-excellence">#std-excellence</a></td>
        <td data-l="Adopted">EFQM Direction → Execution → Results; Baldrige Leadership → … → Results; Shingo principles → behaviours → results. Together they supply the value, people/culture, stakeholder, and results factors in §2B.3.</td>
        <td data-l="Not claimed">No EFQM/Baldrige/Shingo assessment, points score, or award claim.</td>
        <td data-l="Home"><a href="#models">§2A Models</a> · <a href="#factor-people">People factor</a></td></tr>
      <tr id="std-ea"><td data-l="Standard"><b>EA rationalisation &amp; maturity</b> (Ross, Weill &amp; Robertson)
        <a class="anchor-link" href="#std-ea">#std-ea</a></td>
        <td data-l="Adopted">Rationalise → standardise → consolidate; Business Silos → Standardized Technology → Optimized Core → Business Modularity — the industry home of <a href="#converging">converging</a>.</td>
        <td data-l="Not claimed">No EA maturity stage claimed; stage is proven by the code census, not asserted.</td>
        <td data-l="Home"><a href="#s10">§10 Burn-down</a> · <a href="#csf-1">CSF-1</a></td></tr>
    </tbody>
  </table>
  <div class="callout teal"><b>Adoption decision (for CEO approval, mirrored in the governing document via
  <a href="#s13">§13</a>):</b> adopt this composite as the model — COBIT/CMMI spine + ISO/TOGAF vocabulary and
  compliance reviews + EA rationalisation for convergence + ITIL value/continual improvement + EFQM/Baldrige/
  Shingo factors — keep conforming/complying/converging/optimizing only as shorthand mapped in §2B.1, and add
  measuring/predicting (level 4) plus value, risk, and people as standing factors in <a href="#s7">§7</a>.
  We build no parallel model and claim no level we have not assessed.</div>
  <p class="src">Industry definitions summarised from the standards/models named above (COBIT 2019 capability
  levels 0–5; CMMI maturity levels; ISO conformity/compliance usage; TOGAF conformance levels and compliance
  reviews; ITIL 4 guiding principles; EFQM/Baldrige/Shingo structures; EA maturity stages). Wording is ours;
  no proprietary instrument, benchmark, or score is reproduced or claimed.</p>
</section>

<!-- 3 -->
<section id="s3"><a id="bsc" aria-hidden="true"></a>
  <h2><span class="no">3</span>Executive scorecard — Balanced Scorecard × COBIT</h2>
  <p class="lede">Four perspectives, each with its COBIT mapping, its headline baseline, and its state.
  “Not recorded” is shown plainly: an unmeasured perspective is a finding, not a zero. This section is directly
  linkable as <span class="mono">#bsc</span>, and each perspective has its own anchor below; the BSC is generated
  by the existing workflow/script (§3.3), not hand-maintained.</p>
  <div class="persp-links">
    <a href="#bsc-financial">Financial</a><a href="#bsc-customer">Customer</a>
    <a href="#bsc-internal">Internal Process</a><a href="#bsc-learning">Learning &amp; Growth</a>
    <a href="#bsc-generation">BSC workflow &amp; script (§3.3)</a><a href="#models">Models (§2A)</a>
    <a href="#csf">CSF (§2.2)</a><a href="#standards">Industry standards (§2B)</a><a href="#home">⌂ Home</a>
  </div>
  <div class="grid4">
    <div class="card bsc fin" id="bsc-financial"><h4>Financial</h4><p class="mono small">COBIT EDM · APO06 · MEA</p>
      <p class="big nr">Not recorded</p>
      <p>Metering is real — pay-per-use and/or subscription, no payment = no usage — but revenue, cost per run,
      and unit economics are not yet on this dashboard.</p>
      <ul><li>Metered revenue: <span class="nr">not recorded</span></li>
      <li>Cost per scheduled run: <span class="nr">not recorded</span></li>
      <li>Quota / token consumption vs plan: <span class="nr">not recorded</span></li></ul>
      <p><span class="b red">Unmeasured</span></p></div>
    <div class="card bsc cus" id="bsc-customer"><h4>Customer</h4><p class="mono small">COBIT EDM · APO08 · DSS01–02</p>
      <p class="big nr">Not recorded</p>
      <p>No customer-facing SLO attainment, satisfaction, or adoption measure is recorded yet. Honesty contract
      stands: filled/executed only on explicit success signal.</p>
      <ul><li>SLO attainment: <span class="nr">not recorded</span></li>
      <li>Active tenants / users: <span class="nr">not recorded</span></li>
      <li>Status-unavailable rate: <span class="nr">not recorded</span></li></ul>
      <p><span class="b red">Unmeasured</span></p></div>
    <div class="card bsc int" id="bsc-internal"><h4>Internal Process</h4><p class="mono small">COBIT APO · BAI · DSS · MEA</p>
      <p class="big">8,391 code refs</p>
      <p>Deprecated code references (src + tests), led by <b>154 actual door artifacts in 32 directories</b>;
      65 open PRs. Documentation mentions (3,306) follow in sync. This is the measured core of the dashboard
      and the daily burn-down (§10).</p>
      <ul><li>Deprecated code references: <b>8,391 → 0</b> (doc mentions 3,306 → 0 in sync)</li>
      <li>Open PRs fleet-wide: <b>65 → 0</b></li>
      <li>Gateway-only conformance: <span class="nr">not recorded per capability</span></li></ul>
      <p><span class="b amber">Measured, not converged</span></p></div>
    <div class="card bsc lrn" id="bsc-learning"><h4>Learning &amp; Growth</h4><p class="mono small">COBIT APO07 · APO04 · MEA</p>
      <p class="big">98 terms</p>
      <p>Canonical terminology defined (from a 9-term seed). Capability identity completion and fleet
      capability maturity are the growth measures to record next.</p>
      <ul><li>Canonical terms: <b>98</b> (seed 9)</li>
      <li>Capability identity completion: <span class="nr">not recorded</span></li>
      <li>Capability count reconciled: <b>34 vs 32 — open</b></li></ul>
      <p><span class="b amber">Defined, not yet adopted</span></p></div>
  </div>
  <h3>3.0 Measurement coverage by perspective (recorded baselines)</h3>
  <p class="small">Share of each perspective's headline measures that have a recorded baseline at 2026-12-28.
  Internal Process and Learning are partly measured; Financial and Customer are not yet measured at all.</p>
  <div id="bscChart"></div>
  <h3>3.1 Estate under management (baseline, 2026-12-28)</h3>
  <div class="grid4">
    <div class="card"><p class="big">957</p><p>Documentation files</p></div>
    <div class="card"><p class="big">3,221</p><p>Source files</p></div>
    <div class="card"><p class="big">2,822</p><p>Test files</p></div>
    <div class="card"><p class="big">34 / 32</p><p>Capabilities in total / on record in suprahub.md</p></div>
  </div>
  <h3>3.2 Vendor-term leakage in live docs (baseline, 2026-12-28)</h3>
  <p class="small">Portable contracts are the rule; vendor names in live docs are a convergence debt to classify —
  legitimate binding documentation vs leakage into contracts. Counts are live-doc mentions.</p>
  <div id="vendorBars"></div>
  <h3 id="bsc-generation">3.3 Where the BSC comes from — workflow &amp; script</h3>
  <p class="small">There is a BSC workflow/script that generates this scorecard; the dashboard consumes its
  output and extends it, never duplicates it by hand.</p>
  <table>
    <thead><tr><th>Piece</th><th>Home</th><th>Cadence / output</th></tr></thead>
    <tbody>
      <tr><td data-l="Piece"><b>BSC definition</b></td><td data-l="Home" class="mono">docs/operations/cobit-balanced-scorecard.md</td>
        <td data-l="Output">Governing definition; changes flow document → dashboard (§13)</td></tr>
      <tr><td data-l="Piece"><b>Workflow</b></td><td data-l="Home" class="mono">.github/workflows/cobit-scorecard.yml</td>
        <td data-l="Output">Monthly, scheduled + manual</td></tr>
      <tr><td data-l="Piece"><b>Generator script</b></td><td data-l="Home" class="mono">scripts/metrics/scorecard/governance-scorecard.mjs</td>
        <td data-l="Output">Markdown, step summary, epic #1872 comment; dated HTML/JSON + latest + index in org-dashboard-archive (§12)</td></tr>
      <tr><td data-l="Piece"><b>This dashboard</b></td><td data-l="Home">§3 <span class="mono">#bsc</span> — linkable from menu, home, and §2A</td>
        <td data-l="Output">Published view; readings and decisions flow dashboard → document (§13)</td></tr>
    </tbody>
  </table>
  <p class="src">Source: verified baseline counts as of 2026-12-28, supplied with this dashboard’s commission.
  Financial and customer figures were not supplied and are shown as not recorded, never estimated.</p>
</section>

<!-- 4 -->
<section id="s4"><a id="okr" aria-hidden="true"></a>
  <h2><span class="no">4</span>Operational excellence OKRs — monthly, quarterly, annual</h2>
  <p class="lede">Multiple objectives per period. Every key result is stated <b>baseline → target</b> from the
  2026-12-28 baseline. Targets are proposals for CEO approval; baselines are verified. Where the baseline is
  “not recorded”, the key result is to record it — you cannot reduce a number you do not have.
  Objectives serve the <a href="#csf">CSFs (§2.2)</a> named in each objective title.</p>
  <div class="tabs" role="tablist" aria-label="OKR period">
    <button role="tab" aria-selected="true" data-period="monthly">Monthly · Jan 2027</button>
    <button role="tab" aria-selected="false" data-period="quarterly">Quarterly · Q1 2027</button>
    <button role="tab" aria-selected="false" data-period="annual">Annual · 2027</button>
  </div>
  <div id="okrBody"></div>
  <p class="src">Periods run from the 2026-12-28 baseline. Daily reduction rates that deliver these targets are in §10.</p>
</section>

<!-- 5 -->
<section id="s5"><a id="kgi" aria-hidden="true"></a>
  <h2><span class="no">5</span>Key Goal Indicators (KGIs)</h2>
  <p class="lede">Outcome proof. A KGI answers “did the goal happen?” — lagging, goal-level, reviewed monthly,
  owned by name. It is <b>not</b> a KPI: process performance is measured separately in <a href="#s5a">§5A</a>,
  and the conditions both serve are the <a href="#csf">CSFs in §2.2 (#csf)</a>, led by primary <a href="#csf-0">CSF-0 (fully generated, automated, AI-driven SDLC; adaptive, autonomous, RSI; fully agentic, eventually ASI platform)</a> — each KGI below names its CSF.</p>
  <table>
    <colgroup><col style="width:29%"><col style="width:16%"><col style="width:12%"><col style="width:13%"><col style="width:13%"><col style="width:11%"><col style="width:6%"></colgroup>
    <thead><tr><th>KGI</th><th class="num">Baseline<br>2026-12-28</th><th class="num">Monthly</th><th class="num">Quarterly</th><th class="num">Annual</th><th>Owner</th><th>Serves</th></tr></thead>
    <tbody id="kgiBody"></tbody>
  </table>
</section>

<!-- 5A KPI distinct from KGI -->
<section id="s5a"><a id="kpi" aria-hidden="true"></a>
  <h2><span class="no">5A</span>Key Performance Indicators (KPIs) — distinct from KGIs</h2>
  <p class="lede">Process performance. A KPI answers “is the process working, day to day?” — leading measures
  that move <b>before</b> the KGI does. Reporting a KPI as a KGI (or the reverse) is a category error this
  dashboard does not make: green KPIs with a red KGI means the process is busy but the goal is not landing;
  a green KGI with red KPIs means heroics, not a system.</p>
  <table>
    <thead><tr><th></th><th>KGI (§5)</th><th>KPI (this section)</th><th>CSF (§2.2)</th></tr></thead>
    <tbody>
      <tr><td data-l=""><b>Question</b></td><td data-l="KGI">Did the goal happen?</td>
        <td data-l="KPI">Is the process performing?</td><td data-l="CSF">What must hold or the goal fails?</td></tr>
      <tr><td data-l=""><b>Nature</b></td><td data-l="KGI">Lagging outcome</td><td data-l="KPI">Leading / process</td>
        <td data-l="CSF">Condition, not a number</td></tr>
      <tr><td data-l=""><b>Example</b></td><td data-l="KGI">Door artifacts 154 files → 0</td>
        <td data-l="KPI">Code references removed per day</td><td data-l="CSF"><a href="#csf-0">CSF-0 Fully agentic, RSI platform (primary)</a>; <a href="#csf-1">CSF-1 Code converges</a></td></tr>
      <tr><td data-l=""><b>Cadence</b></td><td data-l="KGI">Monthly review</td><td data-l="KPI">Daily / weekly</td>
        <td data-l="CSF">Quarterly, CEO decision to change</td></tr>
    </tbody>
  </table>
  <table>
    <thead><tr><th>KPI (process)</th><th>Baseline / required rate</th><th>Target</th><th>Serves</th><th>Owner</th></tr></thead>
    <tbody>
      <tr><td data-l="KPI"><b>Generated-surface coverage</b> (% capabilities whose API/MCP/OpenAPI/client/registry/UI/tests/docs all generate from one definition)</td>
        <td data-l="Baseline"><span class="nr">not recorded per capability</span></td>
        <td data-l="Target">Recorded 34/34 in month 1; coverage rising to 100%; hand-edited generated artifacts = 0</td>
        <td data-l="Serves"><a href="#csf-0">CSF-0</a> → <a href="#s5">KGI fully generated 34/34</a></td><td data-l="Owner">CTO / TekHub</td></tr>
      <tr><td data-l="KPI"><b>Agent-executed SDLC step share</b> (define → generate → test → gate → merge → operate → observe → improve)</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Recorded weekly and rising; manual handoffs counted and falling</td>
        <td data-l="Serves"><a href="#csf-0">CSF-0</a> → <a href="#s5">KGI autonomous SDLC</a></td><td data-l="Owner">CAIO / RSIHub</td></tr>
      <tr><td data-l="KPI"><b>Human interventions per agent run</b> + escalation correctness</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Interventions falling toward exceptions only; exceptions escalated correctly; unauthorized actions = 0</td>
        <td data-l="Serves"><a href="#csf-0">CSF-0</a> (autonomous)</td><td data-l="Owner">CAIO / RSIHub · CLO / GRCHub</td></tr>
      <tr><td data-l="KPI"><b>Adaptation cycle time &amp; measured gain</b> (signal → definition/parameter change → regenerated → outcome measured)</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Every adaptation measured; gains positive, regressions reverted</td>
        <td data-l="Serves"><a href="#csf-0">CSF-0</a> (adaptive)</td><td data-l="Owner">Capability owners</td></tr>
      <tr><td data-l="KPI"><b>RSI loops closed &amp; gain per loop</b> (definitions, generators, agents, policies improved; lead time / first-pass rate / cost / quality)</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Loops closed every period; gain per loop recorded and compounding; unremediated regressions = 0</td>
        <td data-l="Serves"><a href="#csf-0">CSF-0</a> → <a href="#s5">KGI RSI / ASI proof</a></td><td data-l="Owner">CAIO / RSIHub · CTO / TekHub</td></tr>
      <tr><td data-l="KPI"><b>Meta-agent daily optimization cycles</b> completed (observe → generate improvement → gate/merge → measure → archive)</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Cycle completed every day; measured gain per cycle recorded</td>
        <td data-l="Serves"><a href="#meta-agents">Meta-agents §2.2.2</a> → <a href="#s5">KGI daily optimizing</a></td><td data-l="Owner">CAIO / RSIHub</td></tr>
      <tr><td data-l="KPI"><b>Meta-agent coordination &amp; collaboration</b> (coordinated runs, cross-lane handoffs first-pass, duplicates detected)</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Handoffs first-pass rising; duplicate/parallel work = 0 tolerated</td>
        <td data-l="Serves"><a href="#meta-agents">Meta-agents §2.2.2</a>, <a href="#csf-0">CSF-0</a></td><td data-l="Owner">CAIO / RSIHub · CEO / OrgHub</td></tr>
      <tr><td data-l="KPI"><b>Communication provenance completeness</b> (decisions, research, trade rationale: source · definition · evidence · owner · outcome)</td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">100% of material communications provenanced; status-unavailable never reported as success</td>
        <td data-l="Serves"><a href="#meta-agents">Meta-agents §2.2.2</a>, <a href="#csf-6">CSF-6</a></td><td data-l="Owner">CEO / OrgHub · CIO / InvHub</td></tr>
      <tr><td data-l="KPI"><b>Research freshness, coverage &amp; scored accuracy; paper-trading decision quality</b></td>
        <td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Recorded daily; accuracy scored vs outcome; paper-first, live only with human authorization</td>
        <td data-l="Serves"><a href="#meta-agents">World's-best goal §2.2.2</a> → <a href="#s5">KGI research/trading/wealth</a></td><td data-l="Owner">CIO / InvHub</td></tr>
      <tr><td data-l="KPI"><b>Deprecated code references removed per day</b></td><td data-l="Baseline">≈23/day required (8,391 ÷ 365); actual rate <span class="nr">not recorded</span></td>
        <td data-l="Target">≥ 23/day, shrink-only, zero rising days</td><td data-l="Serves"><a href="#csf-1">CSF-1</a> → <a href="#s5">KGI code census</a></td><td data-l="Owner">CTO / TekHub</td></tr>
      <tr><td data-l="KPI"><b>Doc mentions synced per day</b> (behind code)</td><td data-l="Baseline">≈9/day required (3,306 ÷ 365); actual <span class="nr">not recorded</span></td>
        <td data-l="Target">Docs never describe retired code as live</td><td data-l="Serves"><a href="#csf-1">CSF-1</a>, <a href="#csf-6">CSF-6</a></td><td data-l="Owner">CEO / OrgHub</td></tr>
      <tr><td data-l="KPI"><b>PR lead time &amp; queue age</b></td><td data-l="Baseline">Queue 65 open; lead time <span class="nr">not recorded</span></td>
        <td data-l="Target">Recorded weekly; lead time falling</td><td data-l="Serves"><a href="#csf-3">CSF-3</a> → <a href="#s5">KGI PR-zero</a></td><td data-l="Owner">CEO / OrgHub</td></tr>
      <tr><td data-l="KPI"><b>Gate pass rate</b> (Policy Gate, enrollment, doc-sync — required checks)</td><td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Recorded per PR; first-pass rate rising</td><td data-l="Serves"><a href="#csf-2">CSF-2</a>, <a href="#csf-3">CSF-3</a></td><td data-l="Owner">CLO / GRCHub</td></tr>
      <tr><td data-l="KPI"><b>Generation parity pass rate</b> (API = MCP = OpenAPI = client = registry)</td><td data-l="Baseline"><span class="nr">not recorded platform-wide</span></td>
        <td data-l="Target">100% at release; failures block</td><td data-l="Serves"><a href="#csf-0">CSF-0</a>, <a href="#csf-2">CSF-2</a></td><td data-l="Owner">CTO / TekHub</td></tr>
      <tr><td data-l="KPI"><b>Capability identities completed per week</b></td><td data-l="Baseline">0 of 34 recorded</td>
        <td data-l="Target">34 recorded in month 1; completions weekly after</td><td data-l="Serves"><a href="#csf-4">CSF-4</a></td><td data-l="Owner">Capability owners</td></tr>
      <tr><td data-l="KPI"><b>SLI recording coverage &amp; error-budget burn</b></td><td data-l="Baseline"><span class="nr">not recorded</span></td>
        <td data-l="Target">Coverage 100% of adopted SLIs; burn within budget</td><td data-l="Serves"><a href="#csf-5">CSF-5</a> → <a href="#s5">KGI SLO attainment</a></td><td data-l="Owner">COO / OpsHub</td></tr>
      <tr><td data-l="KPI"><b>Doc ↔ dashboard sync lag</b></td><td data-l="Baseline">Register opened at baseline v0.1 (§13)</td>
        <td data-l="Target">≤ 7 days; zero stale rows at period close</td><td data-l="Serves"><a href="#csf-6">CSF-6</a></td><td data-l="Owner">CEO / OrgHub</td></tr>
    </tbody>
  </table>
  <p class="src">Required rates are arithmetic from the verified baseline (count ÷ 365 days); actual process
  rates were not supplied and are shown as not recorded, never estimated. Each KPI names the CSF and KGI it
  serves, so no process measure floats free of the goal.</p>
</section>

<!-- 6 -->
<section id="s6"><a id="kri" aria-hidden="true"></a>
  <h2><span class="no">6</span>Key Risk Indicators (KRIs)</h2>
  <p class="lede">Leading warnings. Each KRI has a threshold that triggers a named response before the outcome fails.
  KRIs guard the <a href="#csf">CSFs (§2.2)</a> and the <a href="#factor-risk">risk &amp; assurance factor (§2B.3)</a>.</p>
  <table>
    <thead><tr><th>KRI</th><th>Baseline / state</th><th>Threshold → response</th><th>Owner</th></tr></thead>
    <tbody id="kriBody"></tbody>
  </table>
</section>

<!-- 7 -->
<section id="s7"><a id="four-states" aria-hidden="true"></a><a id="states" aria-hidden="true"></a>
  <h2><span class="no">7</span>The four states — conforming, complying, converging, optimizing</h2>
  <p class="lede">Every capability, the platform, and each C-suite is read in these four states — shorthand
  anchored to industry standards in <a href="#standards">§2B</a>, scored on the
  <a href="#maturity-spine">COBIT/CMMI 0–5 spine</a>, with value, risk, and people read alongside (§7.2).
  A unit is only “optimizing” when the first three are green <i>and</i> it is measuring/predicting (level 4). Optimizing is not the end state: <a href="#csf-0">CSF-0</a> continues past it to adaptive, autonomous, and recursively self-improving (RSI) operation — a fully agentic, eventually ASI platform (§2.2.1);
  optimizing a non-converged or unmeasured surface is waste.</p>
  <div class="persp-links">
    <a href="#conforming">1 · Conforming</a><a href="#complying">2 · Complying</a>
    <a href="#converging">3 · Converging</a><a href="#optimizing">4 · Optimizing</a>
    <a href="#standards">Industry standards (§2B)</a><a href="#csf">CSF (§2.2)</a><a href="#home">⌂ Home</a>
  </div>
  <div class="grid4">
    <div class="card" id="conforming"><h4>1 · Conforming <a class="anchor-link" href="#conforming">#conforming</a></h4><p>Matches the definition: one capability definition, canonical
      terminology, numbered professional documentation, naming standard.</p>
      <p><b>Evidence:</b> identity complete (<a href="#s8">§8</a>), zero non-canonical terms in its docs.</p>
      <p><b>Industry anchor:</b> <a href="#std-iso">ISO conformity</a> · <a href="#std-togaf">TOGAF Conformant / Fully Conformant</a> · COBIT/CMMI level 3 Defined.</p></div>
    <div class="card" id="complying"><h4>2 · Complying <a class="anchor-link" href="#complying">#complying</a></h4><p>Meets mandatory external obligations (law, regulation, contract) and passes the gates: Policy Gate, enrollment by name, doc-sync,
      generation parity, merge queue only, proof from exact CI inputs.</p>
      <p><b>Evidence:</b> required checks green on current main; no gate weakening undeclared.</p>
      <p><b>Industry anchor:</b> <a href="#std-iso">ISO compliance</a> (external obligations) · <a href="#std-togaf">TOGAF Compliant + compliance reviews</a> · COBIT EDM/MEA. Own gates = conformity evidence.</p></div>
    <div class="card" id="converging"><h4>3 · Converging <a class="anchor-link" href="#converging">#converging</a></h4><p>Singularity in motion: deprecated paths archived zero-live,
      consumers rerouted to the one gateway registration, duplicates removed.</p>
      <p><b>Evidence:</b> its deprecated counts falling daily toward zero (<a href="#s10">§10</a>).</p>
      <p><b>Industry anchor:</b> <a href="#std-ea">EA rationalise → standardise → consolidate</a>; Silos → Standardized Technology → Optimized Core.</p></div>
    <div class="card" id="optimizing"><h4>4 · Optimizing <a class="anchor-link" href="#optimizing">#optimizing</a></h4><p>Converged and improving: SLOs met within error budget, unit
      cost falling, capability maturity rising (COBIT levels).</p>
      <p><b>Evidence:</b> recorded SLI/SLO + cost trend (<a href="#s11">§11</a>). <span class="nr">Not yet measurable platform-wide.</span></p>
      <p><b>Industry anchor:</b> <a href="#std-cobit">COBIT/CMMI level 5 Optimizing</a>, gated by level 4 measuring/predicting · <a href="#std-itil">ITIL optimize, then automate</a>.</p></div>
  </div>
  <h3>7.1 Platform reading, 2026-12-28</h3>
  <table>
    <thead><tr><th>State</th><th>Reading</th><th>Basis</th></tr></thead>
    <tbody>
      <tr><td data-l="State"><a href="#conforming"><b>Conforming</b></a></td><td data-l="Reading"><span class="b amber">Partial</span></td>
        <td data-l="Basis">98 canonical terms defined; capability count 34 vs 32 unreconciled; identity completion not recorded.</td></tr>
      <tr><td data-l="State"><a href="#complying"><b>Complying</b></a></td><td data-l="Reading"><span class="b amber">Partial</span></td>
        <td data-l="Basis">Gates exist and bite; 65 open PRs show throughput, not compliance, is the constraint. Gate pass-rate: <span class="nr">not recorded</span>.</td></tr>
      <tr><td data-l="State"><a href="#converging"><b>Converging</b></a></td><td data-l="Reading"><span class="b red">Early</span></td>
        <td data-l="Basis">154 actual door artifacts (32 dirs) and 8,391 deprecated code references still in tree; 3,306 doc mentions to sync behind the code.</td></tr>
      <tr><td data-l="State"><a href="#optimizing"><b>Optimizing</b></a></td><td data-l="Reading"><span class="b grey">Not yet measurable</span></td>
        <td data-l="Basis">No recorded SLI/SLO, DORA, or unit-cost baseline (§11). First quarterly job: record them.</td></tr>
    </tbody>
  </table>
  <h3>7.2 Cross-cutting factors — read at every state (industry addition, §2B.3)</h3>
  <table>
    <thead><tr><th>Factor</th><th>Reading, 2026-12-28</th><th>Home</th></tr></thead>
    <tbody>
      <tr><td data-l="Factor"><a href="#factor-value"><b>Value &amp; outcomes</b></a></td>
        <td data-l="Reading"><span class="b red">Not recorded</span> — financial and customer outcomes unmeasured</td>
        <td data-l="Home"><a href="#bsc-financial">BSC Financial</a> · <a href="#bsc-customer">BSC Customer</a> · <a href="#csf-5">CSF-5</a></td></tr>
      <tr><td data-l="Factor"><a href="#factor-risk"><b>Risk, assurance &amp; resilience</b></a></td>
        <td data-l="Reading"><span class="b amber">Partial</span> — KRIs and gates live; error budgets not recorded</td>
        <td data-l="Home"><a href="#s6">KRIs §6</a> · <a href="#s11">Reliability §11</a></td></tr>
      <tr><td data-l="Factor"><a href="#factor-people"><b>People, culture &amp; continual improvement</b></a></td>
        <td data-l="Reading"><span class="b grey">Not assessed</span> — no 7S/OHI/EFQM/Baldrige/Shingo assessment run</td>
        <td data-l="Home"><a href="#models">Models §2A</a> · <a href="#bsc-learning">BSC Learning</a></td></tr>
      <tr><td data-l="Factor"><b>Measuring / predicting</b> (level 4 gate)</td>
        <td data-l="Reading"><span class="b red">Not recorded</span> — no SLI/SLO, DORA, or unit-cost baseline, so Optimizing cannot be claimed</td>
        <td data-l="Home"><a href="#maturity-spine">Maturity spine §2B.2</a> · <a href="#s11">§11</a></td></tr>
    </tbody>
  </table>
</section>

<!-- 8 -->
<section id="s8"><a id="capabilities" aria-hidden="true"></a>
  <h2><span class="no">8</span>Capability view — 34 capabilities, identity completion</h2>
  <p class="lede">Ownership below is verified live on main, <span class="mono">docs/supra/suprahub.md</span>
  §1/§3B (read 2026-12-28): all <b>32</b> on-record capabilities are assigned, none open —
  <b>SupraPub and SupraDoc are OpsHub/COO</b> (owner ruling 2026-12-17; TekHub stewards the runtime, not the
  ownership), <b>CLO/GRCHub owns SupraPre, SupraAud, and SupraIVV</b>; <b>CISO/SecHub owns SupraSec and SupraWho only</b>; TekHub/CTO owns SupraFlo, SupraQue, SupraVia plus substrate stewardship of SupraSet/SupraReg. The total count is <b>34</b>: <b>SupraOps — owner CTO/TekHub</b> and <b>SupraKit — owner CTO/TekHub</b> are included below, not yet in suprahub.md. <b>SupraOne</b> is included as the operating model (§2) — not a capability, no count change. Reconciling 34 vs 32 into suprahub.md is a monthly key result (§4).</p>
  <div class="callout"><b>Identity completion</b> = definition · owner · hub · gateway registration (API/MCP/OpenAPI/
  client/registry/UI/tests/docs generated from the one definition, agent-operable through MCP — <a href="#csf-0">CSF-0</a>) · canonical terminology · owning document · tests · SLO · generated-surface coverage and agent-executed SDLC share recorded.
  Per-capability completion is <b>not recorded</b> at baseline; recording it for all 34 is the quarterly target.
  Ownership is taken from live main suprahub.md, never from memory; SupraOps/SupraKit — owner CTO/TekHub — are flagged until suprahub.md carries them.</div>
  <h3>8.1 Assigned capabilities by hub — identity completion recorded: 0 of 34</h3>
  <p class="small">Bar length = <b>assigned capabilities</b> owned by the hub — not completion. Identity completion recorded at baseline:
  <b>0 of 34</b> — recording all 34 is the monthly key result, completing them the annual one.</p>
  <div id="capChart"></div>
  <div class="controls">
    <input id="capSearch" type="search" placeholder="Search capability, hub, or owner…" aria-label="Search capabilities">
    <select id="capHub" aria-label="Filter by hub"><option value="">All hubs</option></select>
  </div>
  <table>
    <thead><tr><th>#</th><th>Capability</th><th>Hub</th><th>Owner</th><th>Identity</th><th>Four-state reading</th></tr></thead>
    <tbody id="capBody"></tbody>
  </table>
  <p class="small" id="capCount"></p>
  <p class="src">Ownership verified live on main <span class="mono">docs/supra/suprahub.md</span> §1 (11 hubs) and
  §3B (per-capability owner index), read 2026-12-28: OrgHub/CEO 0 · BizHub/CBO 3 · ExpHub/CPO 1 ·
  OpsHub/COO 5 (Exe, Tik, Srv, Doc, Pub) · TekHub/CTO 5 (Flo, Que, Via, Set, Reg) · WisHub/CDO 4 ·
  RSIHub/CAIO 2 · FinHub/CFO 3 · GRCHub/CLO 3 (Pre, Aud, IVV) · InvHub/CIO 4 · SecHub/CISO 2 = 32.
  SupraOps and SupraKit do not yet appear in suprahub.md on main; owner of both is CTO/TekHub (total 34, CTO owns 7). SupraOne (docs/supra/supraone.md) is the operating model, not a capability.
  Counts live only in suprahub.md once all 34 are reconciled into it.</p>
</section>

<!-- 9 -->
<section id="s9"><a id="c-suite" aria-hidden="true"></a>
  <h2><span class="no">9</span>C-suite view — performance by accountable owner</h2>
  <p class="lede">Each C-suite carries its hub, its capabilities, and the measures it answers for on this dashboard.
  OrgHub/CEO owns the dashboard itself and the platform reading; capability owners own their convergence.</p>
  <h3>9.1 C-suite comparison — assigned capabilities</h3>
  <p class="small">32 assigned on live main suprahub.md + SupraOps + SupraKit (owner CTO/TekHub) = 34 in total (CTO owns 7). CLO owns Pre · Aud · IVV. CISO: Sec · Who only. Per-lane PR queues other than CLO are not recorded, so they are not charted as zero.</p>
  <div id="csuiteChart"></div>
  <table>
    <thead><tr><th>C-suite</th><th>Hub</th><th class="num">Capabilities</th><th>Answers for (headline)</th><th>Baseline signal</th></tr></thead>
    <tbody id="csuiteBody"></tbody>
  </table>
  <p class="src">Counts verified live on main <span class="mono">docs/supra/suprahub.md</span> (read 2026-12-28)
  and reconcile to 34 in total: 32 assigned in suprahub.md (CEO 0 · CBO 3 · CPO 1 · COO 5 · CTO 5 · CDO 4 · CAIO 2 · CFO 3 · CLO 3 · CIO 4 · CISO 2) + SupraOps + SupraKit (owner CTO/TekHub; CTO owns 7).
  SupraPub/SupraDoc sit with COO/OpsHub, TekHub stewarding runtime only. Per-lane PR counts other than CLO
  (1 open, #8027) were not supplied at baseline and are shown as not recorded; fleet total at check was 65.</p>
</section>

<!-- 10 -->
<section id="s10"><a id="burn-down" aria-hidden="true"></a>
  <h2><span class="no">10</span>Daily reduction burn-down — actual code first, docs in sync</h2>
  <p class="lede"><b>Code is everything; the actual count is around the code itself.</b> A word count is not a
  door: 8,446 mentions of “door” never meant 8,446 doors — the actual retired surface is
  <b>154 code artifacts in 32 directories</b>. So this section leads with actual code artifacts and code
  references (src + tests), and documentation mentions follow behind the code, kept in sync — docs must never
  describe retired code as live, and doc cleanup never substitutes for removing the code. The census is
  <b>shrink-only</b>: any day a code count rises is a KRI breach (§6).</p>
  <h3>10.0 Actual counts — door &amp; NLQ, code first (baseline 2026-12-28)</h3>
  <table>
    <colgroup><col style="width:17%"><col style="width:25%"><col style="width:9%"><col style="width:9%"><col style="width:13%"><col style="width:14%"><col style="width:13%"></colgroup>
    <thead><tr><th>Retired concept</th><th>Actual code artifacts</th><th class="num">Src refs</th><th class="num">Test refs</th>
      <th class="num">Code refs<br>(src + tests)</th><th class="num">Doc mentions<br>(sync, secondary)</th><th class="num">All mentions<br>(for reference)</th></tr></thead>
    <tbody>
      <tr><td data-l="Concept"><b>Door</b> (retired surface concept)</td>
        <td data-l="Actual artifacts"><b>154 files · 32 directories</b> in tree → target 0</td>
        <td data-l="Src" class="num">3,400</td><td data-l="Tests" class="num">2,478</td>
        <td data-l="Code refs" class="num"><b>5,878</b></td><td data-l="Doc mentions" class="num">2,568</td>
        <td data-l="All mentions" class="num">8,446</td></tr>
      <tr><td data-l="Concept"><b>NLQ</b></td>
        <td data-l="Actual artifacts"><span class="nr">actual files/directories not recorded</span> — recording them, door-style, is a monthly key result</td>
        <td data-l="Src" class="num">1,202</td><td data-l="Tests" class="num">1,084</td>
        <td data-l="Code refs" class="num"><b>2,286</b></td><td data-l="Doc mentions" class="num">492</td>
        <td data-l="All mentions" class="num">2,778</td></tr>
      <tr class="total"><td data-l="Concept">Door + NLQ</td><td data-l="Actual artifacts">154 files known (door); NLQ to record</td>
        <td data-l="Src" class="num">4,602</td><td data-l="Tests" class="num">3,562</td>
        <td data-l="Code refs" class="num">8,164</td><td data-l="Doc mentions" class="num">3,060</td>
        <td data-l="All mentions" class="num">11,224</td></tr>
      <tr><td data-l="Concept">All deprecated terms</td><td data-l="Actual artifacts">Door 154 files · 32 dirs; others to record</td>
        <td data-l="Src" class="num">4,671*</td><td data-l="Tests" class="num">3,720*</td>
        <td data-l="Code refs" class="num"><b>8,391</b></td><td data-l="Doc mentions" class="num">3,306</td>
        <td data-l="All mentions" class="num">11,697</td></tr>
    </tbody>
  </table>
  <p class="small">* Src/test subtotals exclude “merge window”, whose src/test counts were not supplied
  (docs-only 53). Why the doc count still matters: documentation in sync with code is how the next reader —
  human or agent — knows the gateway is the only live surface. Sequence is code first, docs immediately
  behind, both shrink-only, both to zero.</p>
  <h3>10.0.1 Deprecated code references by term (src + tests — the headline count)</h3>
  <div id="depBars"></div>
  <h3>10.1 Burn-down targets by term — code first, docs in sync</h3>
  <table>
    <colgroup><col style="width:16%"><col style="width:12%"><col style="width:8%"><col style="width:8%"><col style="width:11%"><col style="width:12%"><col style="width:9%"><col style="width:9%"><col style="width:9%"><col style="width:6%"></colgroup>
    <thead><tr><th>Deprecated term</th><th class="num">Code refs<br>(src + tests)</th><th class="num">Src</th><th class="num">Tests</th>
      <th class="num">Doc mentions<br>(sync)</th><th class="num">All mentions<br>2026-12-28</th><th class="num">Code/day<br>to zero</th><th class="num">Monthly<br>code ≤</th>
      <th class="num">Quarterly<br>code ≤</th><th class="num">Annual</th></tr></thead>
    <tbody id="burnBody"></tbody>
  </table>
  <h3>10.2 Platform burn-down line</h3>
  <svg class="chart" id="burnChart" viewBox="0 0 900 320" role="img"
    aria-label="Line chart: deprecated code references falling from 8,391 on 2026-12-28 to zero over 365 days, about 23 per day, documentation mentions following in sync"></svg>
  <div class="legend">
    <span><i style="background:var(--teal)"></i>Code target line — 8,391 → 0 in 365 days (≈23 code/day; ≈9 doc mentions/day in sync)</span>
    <span><i style="background:var(--red)"></i>Baseline point, 2026-12-28 (actuals plot here as daily census lands)</span>
  </div>
  <div class="callout red"><b>Concentration risk, in code:</b> door (5,878 code refs, 154 actual artifacts) and
  NLQ (2,286 code refs) are 8,164 of 8,391 code references — 97% of the code debt. The other six terms total
  227 code references (473 mentions with docs) and can reach zero inside one quarter. Sequence: clear the six
  small terms first for proof, run door + NLQ as the annual programme with daily code census, docs in sync.</div>
  <p class="src">Baselines verified as of 2026-12-28. “Merge window” src/test counts were not supplied and are
  shown as not recorded; its count is docs-only. Actual door artifacts: 154 files in 32 directories — target 0.
  Actual NLQ artifacts were not supplied and are not estimated; recording them is a monthly key result (§4).</p>
</section>

<!-- 11 -->
<section id="s11"><a id="reliability" aria-hidden="true"></a>
  <h2><span class="no">11</span>Reliability — SLI, SLO, error budget, DORA</h2>
  <p class="lede">World-class operational dashboards lead with reliability. Here the honest baseline is that
  reliability is <b>not recorded</b> — so this section defines the measures, the targets to adopt, and the
  recording deadline, without inventing a single value.</p>
  <h3>11.1 Service levels (to record in Q1 2027)</h3>
  <table>
    <thead><tr><th>SLI (measured)</th><th>SLO (objective to adopt)</th><th>Error budget</th><th>Baseline</th></tr></thead>
    <tbody>
      <tr><td data-l="SLI">Gateway availability (successful responses / valid requests)</td>
        <td data-l="SLO">99.9% monthly</td><td data-l="Budget">0.1% ≈ 43 min/month</td><td data-l="Baseline"><span class="nr">not recorded</span></td></tr>
      <tr><td data-l="SLI">Gateway latency, p95</td><td data-l="SLO">Target to set from first recorded month</td>
        <td data-l="Budget">—</td><td data-l="Baseline"><span class="nr">not recorded</span></td></tr>
      <tr><td data-l="SLI">Scheduled-run success (SupraTik → SupraFlo, explicit success signal)</td>
        <td data-l="SLO">99% monthly; status-unavailable counted as failure, never as success</td>
        <td data-l="Budget">1% of runs</td><td data-l="Baseline"><span class="nr">not recorded</span></td></tr>
      <tr><td data-l="SLI">Generation parity (API = MCP = OpenAPI = client = registry, from one definition)</td>
        <td data-l="SLO">100% — parity failure blocks release</td><td data-l="Budget">Zero</td>
        <td data-l="Baseline"><span class="nr">not recorded platform-wide</span></td></tr>
    </tbody>
  </table>
  <h3>11.2 DORA delivery measures</h3>
  <div class="grid4">
    <div class="card"><h4>Deployment frequency</h4><p class="big nr">Not recorded</p><p>Target: recorded daily from the merge queue.</p></div>
    <div class="card"><h4>Lead time for change</h4><p class="big nr">Not recorded</p><p>65 open PRs is the queue proxy until lead time is measured.</p></div>
    <div class="card"><h4>Change-failure rate</h4><p class="big nr">Not recorded</p><p>Advisory-red and required-red tracked separately.</p></div>
    <div class="card"><h4>Time to restore</h4><p class="big nr">Not recorded</p><p>Incident clock starts at detection, not at fix.</p></div>
  </div>
  <p class="src">SLO figures above are proposed objectives for CEO adoption, not measured performance.
  No SLA is offered externally until its SLI has one recorded quarter.</p>
</section>

<!-- 12 -->
<section id="s12"><a id="archive" aria-hidden="true"></a>
  <h2><span class="no">12</span>Archive — every dashboard report, kept</h2>
  <p class="lede">Dashboard reports are records. Each period’s snapshot is archived immutably so trend,
  audit, and “what did we know when” are always answerable.</p>
  <table>
    <thead><tr><th>Snapshot</th><th>Cadence</th><th>Mechanism</th><th>Archive state</th></tr></thead>
    <tbody>
      <tr><td data-l="Snapshot"><b>Baseline v0.1 — 2026-12-28</b> (this dashboard)</td><td data-l="Cadence">Initial</td>
        <td data-l="Mechanism">Published dashboard + downloadable snapshot below</td>
        <td data-l="State"><span class="b green">Current</span></td></tr>
      <tr><td data-l="Snapshot">Monthly scorecard</td><td data-l="Cadence">Monthly</td>
        <td data-l="Mechanism" class="mono">cobit-scorecard.yml → scripts/metrics/scorecard/governance-scorecard.mjs → org-dashboard-archive dated HTML/JSON + latest + index; monthly markdown/epic #1872 comment</td>
        <td data-l="State"><span class="b green">Wired — org-dashboard-archive</span></td></tr>
      <tr><td data-l="Snapshot">Quarterly / annual review</td><td data-l="Cadence">Quarterly · annual</td>
        <td data-l="Mechanism">OrgHub review against §4 OKRs; snapshot frozen with the quarter</td>
        <td data-l="State"><span class="b grey">Starts Q1 2027</span></td></tr>
    </tbody>
  </table>
  __ARCHIVE_HISTORY__
  <h3>12.1 Archive rule</h3>
  <div class="grid2">
    <div class="card"><h4>Naming &amp; home</h4><p class="mono">org-dashboard-archive/org-dashboard-YYYY-MM-DD.html + org-dashboard-YYYY-MM-DD.json + org-dashboard.html + index.html</p>
      <p>One file per snapshot, never edited after the period closes. Corrections land as a new dated snapshot
      that names what it supersedes.</p></div>
    <div class="card"><h4>Contents of each snapshot</h4>
      <ul><li>Baselines with source and as-of date</li><li>OKR / KGI / KRI readings vs target</li>
      <li>Four-state reading: platform, capability, C-suite</li><li>Decisions taken and owners named</li></ul></div>
  </div>
  <div class="btnrow">
    <button class="btn" id="dlJson" type="button">Download baseline snapshot (JSON)</button>
    <button class="btn alt copy-summary" type="button">Copy executive summary</button>
    <span class="small copy-msg" role="status" aria-live="polite"></span>
  </div>
  <p class="src">The workflow writes the archive automatically: daily census/dashboard snapshots, monthly scorecard,
  quarterly and annual comparison from the dated HTML/JSON history. The download above remains the manual snapshot path.</p>
</section>

<!-- 13 Sync -->
<section id="s13"><a id="sync" aria-hidden="true"></a>
  <h2><span class="no">13</span>Document ↔ dashboard sync — both ways, every discussed item</h2>
  <p class="lede">The governing document and this dashboard are <b>one definition in two forms</b>, kept in sync
  in <b>both directions</b>. Neither is hand-edited into divergence: the document governs definitions, the
  dashboard publishes readings, and <b>code is the truth for counts</b>. Every item discussed for this dashboard
  is registered below with its home on each side, its sync direction, and its honest status.</p>
  <div class="grid2">
    <div class="card"><h4>Document → dashboard</h4><p>Definitions, ownership, terminology, models, targets, and
      structure change in the governing document first, then regenerate / update the dashboard.
      Example: SupraPub/SupraDoc ownership (OpsHub/COO) read live from
      <span class="mono">docs/supra/suprahub.md</span> into §8/§9.</p></div>
    <div class="card"><h4>Dashboard → document</h4><p>Baselines, readings, decisions, gaps, and “not recorded”
      findings discovered on the dashboard are written back into the document at period close, with the
      archived snapshot (§12) as evidence. Example: NLQ actual artifacts not recorded → document records the gap
      and the monthly key result to close it.</p></div>
  </div>
  <h3>13.1 Sync rules</h3>
  <div class="hier">
    <div><b>One home each</b><span>Each item has exactly one governing home (§1); the other side links or mirrors, never forks.</span></div>
    <div><b>Code wins counts</b><span>Where document and dashboard disagree on a count, the code census decides (§10); both sides then correct to it.</span></div>
    <div><b>Generated, not copied</b><span>The BSC/dashboard is produced by the workflow/script (§3.3) so anyone can regenerate it in exactly this format; manual edits are defects.</span></div>
    <div><b>Sync lag is a KPI</b><span>Doc↔dashboard lag ≤ 7 days, zero stale rows at period close (§5A, CSF-6).</span></div>
    <div><b>Archive freezes both</b><span>Each period snapshot archives dashboard + document version together (§12), so history compares like with like — daily, monthly, quarterly, annual.</span></div>
  </div>
  <h3>13.2 Sync register — all discussed items</h3>
  <table>
    <thead><tr><th>Item</th><th>Dashboard</th><th>Document</th><th>Direction</th><th>Status 2026-12-28</th></tr></thead>
    <tbody id="syncBody"></tbody>
  </table>
  <h3 id="anchor-index">13.3 Anchor index — every important item, linkable
    <a class="anchor-link" href="#anchor-index">#anchor-index</a></h3>
  <p class="small">Anything important on this dashboard can be linked directly and found quickly. This index
  is mirrored into the governing document so document and dashboard cite the same anchors.</p>
  <div class="anchor-grid">
    <span><a href="#home">Home / executive</a> <span class="mono">#home</span></span>
    <span><a href="#overview">Executive overview</a> <span class="mono">#overview</span></span>
    <span><a href="#csf">CSF — Critical Success Factors</a> <span class="mono">#csf</span></span>
    <span><a href="#csf-0">CSF-0 Primary — fully generated, automated, AI-driven SDLC; adaptive, autonomous, RSI; fully agentic, eventually ASI platform</a> <span class="mono">#csf-0</span></span>
    <span><a href="#agentic-sdlc">CSF-0 definition &amp; stages</a> <span class="mono">#agentic-sdlc</span></span>
    <span><a href="#rsi-asi">RSI · ASI terminology</a> <span class="mono">#rsi-asi</span></span>
    <span><a href="#meta-agents">Meta-agents · daily optimizing · world's best investment research, trading &amp; wealth platform</a> <span class="mono">#meta-agents</span></span>
    <span><a href="#csf-1">CSF-1 Code converges</a> <span class="mono">#csf-1</span></span>
    <span><a href="#csf-2">CSF-2 One gateway</a> <span class="mono">#csf-2</span></span>
    <span><a href="#csf-3">CSF-3 Work flows to zero</a> <span class="mono">#csf-3</span></span>
    <span><a href="#csf-4">CSF-4 Complete identity</a> <span class="mono">#csf-4</span></span>
    <span><a href="#csf-5">CSF-5 Outcomes recorded</a> <span class="mono">#csf-5</span></span>
    <span><a href="#csf-6">CSF-6 Doc ↔ dashboard sync</a> <span class="mono">#csf-6</span></span>
    <span><a href="#standards">Industry standards model</a> <span class="mono">#standards</span></span>
    <span><a href="#maturity-spine">Maturity spine 0–5</a> <span class="mono">#maturity-spine</span></span>
    <span><a href="#std-cobit">COBIT 2019 / CMMI</a> <span class="mono">#std-cobit</span></span>
    <span><a href="#std-iso">ISO conformity vs compliance</a> <span class="mono">#std-iso</span></span>
    <span><a href="#std-togaf">TOGAF conformance</a> <span class="mono">#std-togaf</span></span>
    <span><a href="#std-itil">ITIL 4</a> <span class="mono">#std-itil</span></span>
    <span><a href="#std-excellence">EFQM · Baldrige · Shingo</a> <span class="mono">#std-excellence</span></span>
    <span><a href="#std-ea">EA rationalisation</a> <span class="mono">#std-ea</span></span>
    <span><a href="#conforming">Conforming</a> <span class="mono">#conforming</span></span>
    <span><a href="#complying">Complying</a> <span class="mono">#complying</span></span>
    <span><a href="#converging">Converging</a> <span class="mono">#converging</span></span>
    <span><a href="#optimizing">Optimizing</a> <span class="mono">#optimizing</span></span>
    <span><a href="#factor-value">Value &amp; outcomes</a> <span class="mono">#factor-value</span></span>
    <span><a href="#factor-risk">Risk &amp; assurance</a> <span class="mono">#factor-risk</span></span>
    <span><a href="#factor-people">People &amp; continual improvement</a> <span class="mono">#factor-people</span></span>
    <span><a href="#supraone">SupraOne operating model</a> <span class="mono">#supraone</span></span>
    <span><a href="#models">McKinsey · BCG · Deloitte</a> <span class="mono">#models</span></span>
    <span><a href="#model-mckinsey">McKinsey 7S</a> <span class="mono">#model-mckinsey</span></span>
    <span><a href="#model-mckinsey-ohi">McKinsey OHI</a> <span class="mono">#model-mckinsey-ohi</span></span>
    <span><a href="#model-bcg">BCG Bionic</a> <span class="mono">#model-bcg</span></span>
    <span><a href="#model-deloitte">Deloitte HC / operating model</a> <span class="mono">#model-deloitte</span></span>
    <span><a href="#bsc">Balanced Scorecard</a> <span class="mono">#bsc</span></span>
    <span><a href="#bsc-financial">BSC Financial</a> <span class="mono">#bsc-financial</span></span>
    <span><a href="#bsc-customer">BSC Customer</a> <span class="mono">#bsc-customer</span></span>
    <span><a href="#bsc-internal">BSC Internal</a> <span class="mono">#bsc-internal</span></span>
    <span><a href="#bsc-learning">BSC Learning</a> <span class="mono">#bsc-learning</span></span>
    <span><a href="#bsc-generation">BSC workflow &amp; script</a> <span class="mono">#bsc-generation</span></span>
    <span><a href="#s4">OKRs</a> <span class="mono">#s4 / #okr</span></span>
    <span><a href="#s5">KGIs</a> <span class="mono">#s5 / #kgi</span></span>
    <span><a href="#s5a">KPIs</a> <span class="mono">#s5a / #kpi</span></span>
    <span><a href="#s6">KRIs</a> <span class="mono">#s6 / #kri</span></span>
    <span><a href="#s7">Four states</a> <span class="mono">#s7</span></span>
    <span><a href="#s8">Capabilities</a> <span class="mono">#s8 / #capabilities</span></span>
    <span><a href="#s9">C-suite</a> <span class="mono">#s9 / #c-suite</span></span>
    <span><a href="#s10">Daily burn-down</a> <span class="mono">#s10 / #burn-down</span></span>
    <span><a href="#s11">Reliability SLI/SLO/DORA</a> <span class="mono">#s11 / #reliability</span></span>
    <span><a href="#s12">Archive</a> <span class="mono">#s12 / #archive</span></span>
    <span><a href="#s13">Doc ↔ dashboard sync</a> <span class="mono">#s13 / #sync</span></span>
    <span><a href="#anchor-index">This anchor index</a> <span class="mono">#anchor-index</span></span>
  </div>
  <p class="src">Status is stated plainly: “dashboard updated” means this page carries the item at baseline
  v0.1; “document mirror owed” means the governing document still has to take the same item in — the register
  row stays open until both sides match. Proposed document homes (§1) are CEO decisions, not existing paths.</p>
</section>


<footer>
  OrgHub Operational Excellence Dashboard · Owner: CEO / OrgHub · Baseline v0.1 as of 2026-12-28 ·
  <a href="#csf">CSF (§2.2)</a> · <a href="#standards">Industry standards (§2B)</a> ·
  <a href="#bsc">BSC × COBIT</a> with <a href="#models">McKinsey · BCG · Deloitte lenses (§2A)</a> ·
  <a href="#s13">Document ↔ dashboard sync register §13</a> · <a href="#anchor-index">Anchor index §13.3</a> ·
  Baselines are verified counts supplied with the commission; targets are proposals for CEO approval;
  “not recorded” means no verified figure exists yet — it is never an estimate.
</footer>
</div>

<script>
var BASELINE_DATE = "2026-12-28";
var fmt = function(n){ return n.toLocaleString("en-US"); };

/* ---------- Deprecated census (verified baseline) ---------- */
var DEPRECATED = __DEPRECATED_JSON__;
DEPRECATED.forEach(function(d){ d.code = (d.src||0) + (d.tests||0); d.total = d.docs + d.code; });
var DEP_TOTAL = DEPRECATED.reduce(function(s,d){ return s+d.total; },0); /* 11,697 mentions */
var DEP_CODE = DEPRECATED.reduce(function(s,d){ return s+d.code; },0);   /* 8,391 code refs — headline */
var DEP_DOCS = DEPRECATED.reduce(function(s,d){ return s+d.docs; },0);   /* 3,306 doc mentions — sync */

/* Bars */
function bars(elId, rows, cls){
  var max = Math.max.apply(null, rows.map(function(r){return r.v;}));
  document.getElementById(elId).innerHTML = rows.map(function(r){
    var pct = Math.max(1.2, r.v/max*100);
    return '<div class="bar-row"><span>'+r.l+'</span><div class="bar-track"><div class="bar-fill '+(cls||'')+
      '" style="width:'+pct+'%"></div></div><span class="v">'+fmt(r.v)+'</span></div>';
  }).join("");
}
bars("depBars", DEPRECATED.slice().sort(function(a,b){return b.code-a.code;})
  .map(function(d){ return {l:d.term, v:d.code}; }));
bars("vendorBars", __VENDOR_JSON__, "blue");

/* Burn-down table: code first (src+tests), docs in sync; straight line to zero in 365 days */
(function(){
  var rows = DEPRECATED.map(function(d){
    var perDay = d.code/365;
    var m = Math.round(d.code*(1-30/365)), q = Math.round(d.code*(1-90/365));
    function cell(v){ return v===null ? '<span class="nr">not recorded</span>' : fmt(v); }
    return '<tr><td data-l="Term"><b>'+d.term+'</b>'+(d.note?'<br><span class="small">'+d.note+'</span>':'')+'</td>'+
      '<td data-l="Code refs" class="num"><b>'+fmt(d.code)+'</b></td>'+
      '<td data-l="Src" class="num">'+cell(d.src)+'</td><td data-l="Tests" class="num">'+cell(d.tests)+'</td>'+
      '<td data-l="Doc mentions" class="num">'+fmt(d.docs)+'</td>'+
      '<td data-l="All mentions" class="num">'+fmt(d.total)+'</td>'+
      '<td data-l="Code/day" class="num">'+(perDay<1?perDay.toFixed(2):perDay.toFixed(1))+'</td>'+
      '<td data-l="Monthly code \\u2264" class="num">'+fmt(m)+'</td><td data-l="Quarterly code \\u2264" class="num">'+fmt(q)+'</td>'+
      '<td data-l="Annual" class="num"><b>0</b></td></tr>';
  }).join("");
  rows += '<tr class="total"><td data-l="Term">All deprecated terms</td><td data-l="Code refs" class="num">'+fmt(DEP_CODE)+'</td>'+
    '<td data-l="Src" class="num">'+fmt(DEPRECATED.reduce(function(s,d){return s+(d.src||0);},0))+'*</td>'+
    '<td data-l="Tests" class="num">'+fmt(DEPRECATED.reduce(function(s,d){return s+(d.tests||0);},0))+'*</td>'+
    '<td data-l="Doc mentions" class="num">'+fmt(DEP_DOCS)+'</td><td data-l="All mentions" class="num">'+fmt(DEP_TOTAL)+'</td>'+
    '<td data-l="Code/day" class="num">'+(DEP_CODE/365).toFixed(1)+'</td>'+
    '<td data-l="Monthly code \\u2264" class="num">'+fmt(Math.round(DEP_CODE*(1-30/365)))+'</td>'+
    '<td data-l="Quarterly code \\u2264" class="num">'+fmt(Math.round(DEP_CODE*(1-90/365)))+'</td>'+
    '<td data-l="Annual" class="num">0</td></tr>';
  document.getElementById("burnBody").innerHTML = rows;
})();

/* Burn-down chart */
(function(){
  var W=900,H=320,L=70,R=20,T=24,B=44, iw=W-L-R, ih=H-T-B, max=9000;
  function x(d){return L+iw*d/365;} function y(v){return T+ih*(1-v/max);}
  var s='';
  [0,3000,6000,9000].forEach(function(v){
    s+='<line x1="'+L+'" y1="'+y(v)+'" x2="'+(W-R)+'" y2="'+y(v)+'" stroke="var(--line)" stroke-width="1"/>';
    s+='<text x="'+(L-8)+'" y="'+(y(v)+4)+'" text-anchor="end" font-size="12" fill="var(--muted)" font-family="IBM Plex Mono,monospace">'+fmt(v)+'</text>';
  });
  [[0,"28 Dec 2026"],[30,"+30d"],[90,"+90d"],[182,"+6mo"],[365,"28 Dec 2027"]].forEach(function(p){
    s+='<text x="'+x(p[0])+'" y="'+(H-16)+'" text-anchor="middle" font-size="12" fill="var(--muted)">'+p[1]+'</text>';
  });
  var pts=[[0,DEP_CODE],[30,Math.round(DEP_CODE*(1-30/365))],[90,Math.round(DEP_CODE*(1-90/365))],
           [182,Math.round(DEP_CODE*(1-182/365))],[365,0]];
  s+='<polyline fill="none" stroke="var(--teal)" stroke-width="3" points="'+
     pts.map(function(p){return x(p[0])+','+y(p[1]);}).join(' ')+'"/>';
  pts.forEach(function(p,i){
    s+='<circle cx="'+x(p[0])+'" cy="'+y(p[1])+'" r="'+(i===0?6:4)+'" fill="'+(i===0?'var(--red)':'var(--teal)')+'"/>';
    s+='<text x="'+x(p[0])+'" y="'+(y(p[1])-12)+'" text-anchor="middle" font-size="12.5" font-weight="600" fill="var(--ink)" font-family="IBM Plex Mono,monospace">'+fmt(p[1])+'</text>';
  });
  document.getElementById("burnChart").innerHTML=s;
})();

/* ---------- OKRs ---------- */
var OKRS = {
 monthly:{label:"Monthly — January 2027 (first 30 days from baseline)", objectives:[
  {o:"O1 · Stop the bleeding: shrink-only, every day (<a href=\\"#csf-1\\">CSF-1</a>)", krs:[
    ["Deprecated code references (src + tests); doc mentions in sync", "8,391 code · 3,306 docs", "≤ 7,701 code (−690, ≈23/day) and ≤ 3,035 docs, zero days of increase"],
    ["Actual NLQ code artifacts (files/directories)", "not recorded", "Recorded door-style (files · dirs), with burn-down owner"],
    ["Six small deprecated terms (227 code · 473 mentions)", "227 code", "≤ 150 code, each with a named owner and zero-date"],
    ["Capability count & ownership", "34 in total (SupraOps/SupraKit — owner CTO/TekHub) vs 32 in suprahub.md on main (Pub/Doc = COO; CLO owns Pre/Aud/IVV; CISO Sec/Who only)", "SupraOps/SupraKit reconciled into suprahub.md; one count, one owner each"] ]},
  {o:"O2 · PR queue toward zero (<a href=\\"#csf-3\\">CSF-3</a>)", krs:[
    ["Open PRs, fleet-wide", "65", "≤ 32, with per-lane counts recorded"],
    ["CLO lane open PRs", "1 (#8027)", "0, stayed-closed verified"] ]},
  {o:"O3 · Make the unmeasured measurable (<a href=\\"#csf-4\\">CSF-4</a> · <a href=\\"#csf-5\\">CSF-5</a> · <a href=\\"#csf-6\\">CSF-6</a>)", krs:[
    ["Capability identity completion", "not recorded", "Recorded for all 34 capabilities (§8 fields)"],
    ["HTML dashboard archive", "not wired", "Monthly workflow writes the dated archive snapshot (§12)"],
    ["Reliability / financial / customer baselines", "not recorded", "Recording plan owned per C-suite; first SLI defined"] ]},
  {o:"O4 · Primary: define and record the agentic SDLC baseline (<a href=\\"#csf-0\\">CSF-0</a>)", krs:[
    ["CSF-0 definition adopted (fully generated · automated · AI-driven · conforming · converging · adaptive · autonomous · RSI · ASI)", "Defined on dashboard §2.2.1", "Adopted in governing document with same anchors (#csf-0, #agentic-sdlc, #rsi-asi)"],
    ["Generated-surface coverage per capability", "not recorded per capability", "Recorded for 34/34; hand-edited generated artifacts counted"],
    ["Agent-executed SDLC step share + human interventions per run", "not recorded", "Baseline recorded; delegated-authority limits named per hub"],
    ["Meta-agent daily optimization cycle + research/trading/wealth baselines", "not recorded", "Daily cycle defined and running; research accuracy, paper-trading vs benchmark, and wealth-outcome baselines owned (CIO/InvHub)"] ]}
 ]},
 quarterly:{label:"Quarterly — Q1 2027 (90 days from baseline)", objectives:[
  {o:"O1 · Converge the small debt to zero, halve the large (<a href=\\"#csf-1\\">CSF-1</a>)", krs:[
    ["Deprecated code references; docs in sync", "8,391 code · 3,306 docs", "≤ 6,322 code (≤ 2,491 docs) on the annual line; six small terms at 0"],
    ["Retired-surface directories / files", "32 dirs · 154 files", "≤ 16 dirs, consumers rerouted to gateway only"],
    ["Vendor-term leakage classified", "D1 2,362 · R2 930 · Workers 604 · DO 482 · Wrangler 447 doc mentions",
     "Every mention classified binding-doc vs contract leakage; leakage count recorded"] ]},
  {o:"O2 · Identity and generation conformance (<a href=\\"#csf-2\\">CSF-2</a> · <a href=\\"#csf-4\\">CSF-4</a>)", krs:[
    ["Capability identity completion", "not recorded", "34/34 recorded; ≥ 17 fully complete"],
    ["Gateway-only registration parity", "not recorded platform-wide", "Recorded per capability; parity failures = 0 at release"],
    ["Canonical term adoption", "98 defined; adoption not recorded", "Adoption census per capability, shrink-only"] ]},
  {o:"O3 · Reliability and outcomes on record (<a href=\\"#csf-5\\">CSF-5</a>)", krs:[
    ["SLI/SLO + error budget", "not recorded", "Gateway + scheduled-run SLOs live for one full month"],
    ["DORA four measures", "not recorded", "All four recorded monthly"],
    ["Financial & customer scorecard", "not recorded", "Metered revenue, cost/run, SLO attainment on dashboard"],
    ["Open PRs, fleet-wide", "65", "≤ 10 sustained; lead time recorded"] ]},
  {o:"O4 · Primary: generated and agent-driven in practice (<a href=\\"#csf-0\\">CSF-0</a>)", krs:[
    ["Capabilities fully generated from one definition, parity proven", "not recorded per capability", "≥ 17/34 fully generated; parity 100% at release"],
    ["Agent-executed SDLC steps (define → generate → test → gate → merge → operate → observe)", "not recorded", "Recorded weekly and rising; manual handoffs counted, exceptions only by design"],
    ["Adaptive / RSI loops closed with measured gain", "not recorded", "First loops closed in generation + gates; gain and regression recorded per loop"],
    ["Meta-agents generating/coordinating/collaborating/communicating daily", "not recorded", "Daily optimization cycles completed and archived; research scored vs outcome; paper-trading outcomes vs named benchmark on dashboard"] ]}
 ]},
 annual:{label:"Annual — 2027 (365 days from baseline)", objectives:[
  {o:"O1 · Singularity achieved (<a href=\\"#csf-1\\">CSF-1</a> · <a href=\\"#csf-4\\">CSF-4</a>)", krs:[
    ["Deprecated code references; doc mentions in sync", "8,391 code · 3,306 docs", "0 and 0 — code census zero, docs in sync, stayed zero"],
    ["Retired-surface directories / files", "32 dirs · 154 files", "0 in tree; archived path-mirrored, content preserved"],
    ["Capability identity completion", "not recorded", "34/34 complete; count single-sourced"] ]},
  {o:"O2 · Operational excellence, measured (<a href=\\"#csf-3\\">CSF-3</a> · <a href=\\"#csf-5\\">CSF-5</a>)", krs:[
    ["Open PRs", "65 fleet-wide", "Zero sustained as the operating norm"],
    ["SLO attainment", "not recorded", "≥ 99.9% gateway availability within error budget, 4 quarters"],
    ["DORA", "not recorded", "Elite-band trajectory on all four, recorded monthly"] ]},
  {o:"O3 · Optimizing, not just converged (<a href=\\"#optimizing\\">Optimizing</a> · <a href=\\"#standards\\">§2B</a>)", krs:[
    ["Unit cost per run / per tenant", "not recorded", "Recorded trend, falling quarter over quarter"],
    ["Capability maturity (COBIT levels)", "not recorded", "Assessed for 34/34; median level rising"],
    ["Archive", "HTML archive not wired", "12 monthly + 4 quarterly + 1 annual snapshots archived"] ]},
  {o:"O4 · Primary: fully agentic platform, RSI compounding (<a href=\\"#csf-0\\">CSF-0</a>)", krs:[
    ["Capabilities fully generated from one definition (API/MCP/OpenAPI/client/registry/UI/tests/docs)", "not recorded per capability", "34/34, parity 100%, hand-edited generated artifacts = 0"],
    ["Routine SDLC completed autonomously by agents under gates", "not recorded", "Routine work autonomous within delegated authority; exceptions escalated; unauthorized actions = 0"],
    ["Recursive self-improvement (RSI) gains", "not recorded", "RSI loops closed every period with measured, compounding gain and zero unremediated regressions; ASI assessed only on sustained proof, never asserted"],
    ["World's best investment research, trading & wealth platform (meta-agents optimizing daily)", "not recorded; no ranking or return claimed", "Sustained recorded research accuracy, risk-adjusted paper/live-authorized trading outcomes, and after-cost wealth outcomes vs named benchmarks; best-in-world assessed on that evidence only"] ]}
 ]}
};
function renderOKR(period){
  var d = OKRS[period];
  var html = '<h3>'+d.label+'</h3>';
  d.objectives.forEach(function(obj){
    html += '<h3 style="margin-top:18px">'+obj.o+'</h3><table><thead><tr><th>Key result</th>'+
      '<th>Baseline · 2026-12-28</th><th>Target</th></tr></thead><tbody>'+
      obj.krs.map(function(kr){
        return '<tr><td data-l="Key result"><b>'+kr[0]+'</b></td><td data-l="Baseline">'+kr[1]+
          '</td><td data-l="Target">'+kr[2]+'</td></tr>';
      }).join("")+'</tbody></table>';
  });
  document.getElementById("okrBody").innerHTML = html;
}
renderOKR("monthly");
document.querySelectorAll(".tabs button").forEach(function(btn){
  btn.addEventListener("click", function(){
    document.querySelectorAll(".tabs button").forEach(function(b){ b.setAttribute("aria-selected","false"); });
    btn.setAttribute("aria-selected","true");
    renderOKR(btn.getAttribute("data-period"));
  });
});

/* ---------- KGIs / KRIs ---------- */
var KGIs = [
 ["CSF-0 · Capabilities fully generated from one definition (API/MCP/OpenAPI/client/registry/UI/tests/docs, parity proven)","not recorded per capability","Coverage recorded 34/34","≥ 17/34 fully generated","34/34 · parity 100%","CTO / TekHub"],
 ["CSF-0 · Routine SDLC completed autonomously by AI agents under gates (adaptive + autonomous)","not recorded","Baseline + delegated authority recorded","Agent-executed share rising; first adaptive loops closed","Routine work autonomous; exceptions escalated","CAIO / RSIHub · CEO / OrgHub"],
 ["CSF-0 · Recursive self-improvement (RSI) loops closed with measured gain — ASI platform proof","not recorded","RSI loop + gain measure defined","First loops closed, gain recorded","Loops every period, gains compounding; ASI assessed on sustained proof only","CAIO / RSIHub · CTO / TekHub"],
 ["CSF-0 · Meta-agent daily optimization cycles completed with measured gain (generating · coordinating · collaborating · communicating)","not recorded","Daily cycle defined + baseline recorded","Cycles completed daily, gain archived","Daily optimizing sustained; gains compounding","CAIO / RSIHub · CEO / OrgHub"],
 ["CSF-0 · Investment research, trading & wealth outcomes vs named benchmarks (world's-best proof; paper-first)","not recorded; no ranking/return claimed","Baselines + benchmarks owned","Research scored; paper outcomes on dashboard","Sustained benchmark-beating, risk-adjusted, after-cost outcomes — assessed, never asserted","CIO / InvHub"],
 ["Deprecated code references src+tests (outcome: singularity); docs in sync","8,391 code · 3,306 docs","≤ 7,701 code","≤ 6,322 code","0","CEO / OrgHub"],
 ["Actual door artifacts in tree","154 files · 32 dirs","≤ 28","≤ 16","0","CTO / TekHub"],
 ["Open PRs, fleet-wide","65","≤ 32","≤ 10","0 sustained","CEO / OrgHub"],
 ["Capability identity completion","not recorded","34/34 recorded","≥ 17/34 complete","34/34 complete","Capability owners"],
 ["Canonical terms adopted (census)","98 defined","Adoption recorded","Shrink-only, falling","Zero non-canonical live","CEO / OrgHub"],
 ["Gateway SLO attainment","not recorded","SLI defined","One month recorded","≥ 99.9% / quarter","COO / OpsHub"],
 ["Metered revenue & cost per run","not recorded","Recording owned","On dashboard","Falling unit cost","CFO / FinHub"],
 ["Archived snapshots","Baseline v0.1","1 monthly, auto-wired","3 monthly + 1 quarterly","12 + 4 + 1","CEO / OrgHub"]
];
var KGI_CSF = ["csf-0","csf-0","csf-0","csf-0","csf-0","csf-1","csf-1","csf-3","csf-4","csf-1","csf-5","csf-5","csf-6"];
document.getElementById("kgiBody").innerHTML = KGIs.map(function(r,i){
  return '<tr><td data-l="KGI"><b>'+r[0]+'</b></td><td data-l="Baseline" class="num">'+r[1]+'</td>'+
    '<td data-l="Monthly" class="num">'+r[2]+'</td><td data-l="Quarterly" class="num">'+r[3]+'</td>'+
    '<td data-l="Annual" class="num">'+r[4]+'</td><td data-l="Owner">'+r[5]+'</td>'+
    '<td data-l="Serves"><a href="#'+KGI_CSF[i]+'">'+KGI_CSF[i].toUpperCase()+'</a></td></tr>';
}).join("");

var KRIs = [
 ["Deprecated code census rises on any day","8,391 code refs baseline; shrink-only, docs behind code","Any increase → same-day root cause, CEO notified","CEO / OrgHub"],
 ["Open PRs grow week over week","65 at check","&gt; 65 or 2 rising weeks → fleet queue review, no new filing","CEO / OrgHub"],
 ["Capability count still unreconciled","34 in total vs 32 on record in suprahub.md","Open past January → escalate to owner ruling","CEO / OrgHub"],
 ["SupraOps / SupraKit outside suprahub.md","32 assigned on main; SupraOps/SupraKit — owner CTO/TekHub, not yet in suprahub.md","Open past January → reconciled into suprahub.md, owners named","CEO / OrgHub"],
 ["Reliability still unrecorded","SLI/SLO/DORA not recorded","No SLI by end of Q1 → reliability becomes O1","COO / OpsHub"],
 ["Archive gap persists","HTML archive not wired","Monthly snapshot missed → manual archive + fix workflow","CEO / OrgHub"],
 ["Gate weakening undeclared","Declared-weakening rule in force","Any undeclared weakening → successor fix, never amend the gate","CLO / GRCHub"],
 ["Agent acts outside delegated authority, or RSI loop self-modifies without gate/proof","Delegated authority + CSF-0 measures not recorded yet","Any occurrence → stop, escalate to named human owner, successor fix; autonomy paused for that scope until proof restored","CLO / GRCHub · CAIO / RSIHub"],
 ["Generated artifact hand-edited instead of regenerated from definition","Hand-edit count not recorded","Any hand-edit → regenerate from definition; count recorded as CSF-0 KPI defect","CTO / TekHub"],
 ["Live trading / automatic order placement without human authorization, or unprovenanced research/trade claim","Paper-first rule in force; research/trading/wealth baselines not recorded","Any occurrence → stop, escalate to CIO + CLO; claim withdrawn until recorded proof exists","CIO / InvHub · CLO / GRCHub"],
 ["Vendor terms leak into contracts","4,825 vendor mentions in live docs","Leakage count rising → contract review before release","CTO / TekHub"]
];
document.getElementById("kriBody").innerHTML = KRIs.map(function(r){
  return '<tr><td data-l="KRI"><b>'+r[0]+'</b></td><td data-l="State">'+r[1]+'</td>'+
    '<td data-l="Threshold">'+r[2]+'</td><td data-l="Owner">'+r[3]+'</td></tr>';
}).join("");

/* ---------- Capabilities (34 in total) ---------- */
var CAPS = __CAPS_JSON__;
var hubSel = document.getElementById("capHub");
Array.from(new Set(CAPS.map(function(c){return c[1];}))).sort().forEach(function(h){
  var o=document.createElement("option"); o.value=h; o.textContent=h; hubSel.appendChild(o);
});
function renderCaps(){
  var q = document.getElementById("capSearch").value.toLowerCase();
  var hub = hubSel.value;
  var rows = CAPS.map(function(c,i){ return {n:i+1,name:c[0],hub:c[1],owner:c[2]}; })
    .filter(function(c){
      return (!hub || c.hub===hub) &&
        (!q || (c.name+" "+c.hub+" "+c.owner).toLowerCase().indexOf(q)>-1);
    });
  document.getElementById("capBody").innerHTML = rows.map(function(c){
    var unknown = c.owner.indexOf("not yet in suprahub")>-1;
    var state = unknown ? '<span class="b amber">Owner CTO/TekHub — reconcile into suprahub.md</span>'
      : '<span class="b grey">Not yet assessed</span>';
    return '<tr><td data-l="#" class="num">'+c.n+'</td><td data-l="Capability"><b>'+c.name+'</b></td>'+
      '<td data-l="Hub">'+c.hub+'</td><td data-l="Owner">'+c.owner+'</td>'+
      '<td data-l="Identity"><span class="nr">not recorded</span></td>'+
      '<td data-l="Four states">'+state+'<br><span class="small"><a href="#conforming">Conforming</a> · <a href="#complying">Complying</a> · <a href="#converging">Converging</a> · <a href="#optimizing">Optimizing</a> — assess in Q1 (<a href="#standards">§2B</a>)</span></td></tr>';
  }).join("") || '<tr><td data-l="Result">No capability matches.</td></tr>';
  document.getElementById("capCount").textContent =
    "Showing "+rows.length+" of 34 capabilities (32 assigned in suprahub.md on main + SupraOps + SupraKit, owner CTO/TekHub). SupraOne is the operating model, not a capability.";
}
renderCaps();
document.getElementById("capSearch").addEventListener("input", renderCaps);
hubSel.addEventListener("change", renderCaps);

/* ---------- C-suite ---------- */
var CSUITE = __CSUITE_JSON__;
document.getElementById("csuiteBody").innerHTML = CSUITE.map(function(r){
  return '<tr><td data-l="C-suite"><b>'+r[0]+'</b></td><td data-l="Hub">'+r[1]+'</td>'+
    '<td data-l="Capabilities">'+r[2]+'</td><td data-l="Answers for">'+r[3]+'</td>'+
    '<td data-l="Baseline">'+(r[4]==="not recorded"?'<span class="nr">not recorded</span>':r[4])+'</td></tr>';
}).join("");


/* ---------- Coverage / completion / comparison charts ---------- */
function pctBars(elId, rows){
  document.getElementById(elId).innerHTML = rows.map(function(r){
    return '<div class="bar-row"><span>'+r.l+'</span><div class="bar-track"><div class="bar-fill '+(r.cls||'')+
      '" style="width:'+Math.max(r.pct,1.2)+'%"></div></div><span class="v">'+r.v+'</span></div>';
  }).join("");
}
pctBars("bscChart", [
  {l:"Financial · EDM/APO/MEA", pct:0,   v:"0 of 3", cls:""},
  {l:"Customer · EDM/APO/DSS",  pct:0,   v:"0 of 3", cls:""},
  {l:"Internal · APO/BAI/DSS/MEA", pct:67, v:"2 of 3", cls:"amber"},
  {l:"Learning · APO/MEA",      pct:67,  v:"2 of 3", cls:"amber"}
]);
(function(){
  var byHub = {};
  CAPS.forEach(function(c){ byHub[c[1]] = (byHub[c[1]]||0)+1; });
  var rows = Object.keys(byHub).sort(function(a,b){return byHub[b]-byHub[a];})
    .map(function(h){ return {l:h, pct:byHub[h]/7*100, v:byHub[h]+" · 0 rec.", cls:"blue"}; });
  pctBars("capChart", rows);
})();
(function(){
  var counts = [["CEO",0],["CBO",3],["CPO",1],["COO",5],["CTO",7],["CDO",4],["CAIO",2],["CFO",3],["CLO",3],["CIO",4],["CISO",2]];
  pctBars("csuiteChart", counts.map(function(c){ return {l:c[0], pct:c[1]/7*100, v:String(c[1]), cls:"blue"}; }));
})();

/* Menu period links activate the matching OKR tab */
document.querySelectorAll("[data-period-link]").forEach(function(a){
  a.addEventListener("click", function(){
    var period = a.getAttribute("data-period-link");
    document.querySelectorAll(".tabs button").forEach(function(b){
      b.setAttribute("aria-selected", b.getAttribute("data-period")===period ? "true" : "false");
    });
    renderOKR(period);
  });
});

/* ---------- Doc <-> dashboard sync register (all discussed items) ---------- */
var SYNC = [
 ["Homes & ownership (dashboard definition, terminology, archive)","§1","docs/supra/hubs/orghub.md §6 + docs/architecture/foundations/terminology/README.md","Document → dashboard","Synced — published homes"],
 ["Capability ownership — live main suprahub.md (Pub/Doc = COO; CLO owns Pre/Aud/IVV; CISO Sec/Who only; SupraOps/SupraKit owner CTO/TekHub)","§8 · §9","docs/supra/suprahub.md §1/§3B — verified live 2026-12-28","Document → dashboard","Synced — 32 assigned in file; SupraOps/SupraKit — owner CTO/TekHub, reconcile into file"],
 ["SupraOne operating model — one implementation, proven not asserted","§2 · §7","docs/supra/supraone.md (effective 2026-12-23)","Document → dashboard","Included — not a capability, no count change; proof-census baseline to record"],
 ["Measures hierarchy — CSF, OKR, KGI, KPI (distinct), KRI, SLI/SLO","§2 · §5 · §5A · §6","Governing definition, measures chapter","Both ways","Dashboard updated; document mirror owed"],
 ["Critical Success Factors CSF-0 (primary)…CSF-6 — linkable anchors #csf, #csf-0…#csf-6","§2.2 (#csf)","Governing definition, CSF table with same anchors","Document → dashboard","Dashboard anchors live; document mirror owed"],
 ["CSF-0 primary — fully generated, automated, AI-driven SDLC; conforming, converging, adaptive, autonomous, recursively self-improving (RSI); fully agentic, eventually ASI platform — definition, stages, KPI/KGI/KRI","§2.2.1 (#agentic-sdlc, #rsi-asi) · §4 · §5 · §5A · §6","Governing definition, CSF-0 chapter with same terminology and anchors","Both ways","Dashboard defined; baselines not recorded, no agentic/RSI/ASI level claimed; document mirror + CEO adoption owed"],
 ["Meta-agents generating/coordinating/collaborating/communicating/optimizing daily — world's best investment research, trading & wealth platform (goal, paper-first, benchmark-proven)","§2.2.2 (#meta-agents) · §4 · §5 · §5A · §6","Governing definition, meta-agent chapter with same terminology and anchors","Both ways","Dashboard defined; baselines not recorded, no ranking/return claimed; document mirror owed"],
 ["Industry-standards model — conforming/complying/converging/optimizing composite (COBIT/CMMI spine, ISO/TOGAF vocabulary, EA rationalisation, ITIL, EFQM/Baldrige/Shingo) + value/risk/people/measuring factors","§2B (#standards) · §7","Governing definition, standards chapter — adoption decision for CEO approval","Both ways","Dashboard adopted as mapped shorthand; no level/score claimed; document mirror + CEO approval owed"],
 ["Anchor index — every important item linkable","§13.3 (#anchor-index) · menu · home quick index","Governing document cites same anchors","Dashboard → document","Dashboard index live; anchor list to mirror"],
 ["McKinsey 7S & OHI · BCG Bionic · Deloitte HC/operating model","§2A","Governing definition, models chapter","Both ways","Dashboard updated; document mirror owed; assessments not run"],
 ["Balanced Scorecard — linkable (#bsc + perspective anchors)","§3","docs/operations/cobit-balanced-scorecard.md","Document → dashboard","Synced as generated view; anchors dashboard-side"],
 ["BSC workflow & generator script (anyone can regenerate)","§3.3 · §1","cobit-scorecard.yml → governance-scorecard.mjs; epic #1872","Code → both","Live mechanism; org-dashboard-archive wired"],
 ["OKRs — monthly / quarterly / annual","§4","Governing definition, OKR tables","Both ways","Dashboard updated; targets for CEO approval both sides"],
 ["KGIs (outcome) vs KPIs (process) vs KRIs (risk)","§5 · §5A · §6","Governing definition, indicator tables","Both ways","Dashboard updated; document mirror owed"],
 ["Four states — conforming · complying · converging · optimizing (industry-mapped, §2B) + cross-cutting factors","§7 (#conforming #complying #converging #optimizing)","Governing definition, four-states chapter; ISO terminology correction (complying = external obligations)","Both ways","Dashboard updated; document mirror owed"],
 ["Code-first counts — actual door artifacts, NLQ code refs, docs in sync","§10","Terminology standard census + governing definition","Code → both","Dashboard updated code-first; document census to mirror"],
 ["Terminology — 98 canonical terms, deprecated shrink-only","§1 · §10","docs/architecture/foundations/terminology/README.md","Document → dashboard","Synced — published home"],
 ["Reliability — SLI/SLO, error budget, DORA","§11","Governing definition, reliability chapter","Both ways","Defined both sides owed recording; baselines not recorded"],
 ["History & archive — daily / monthly / quarterly / annual snapshots","§12","Archive rule + org-dashboard-archive/","Dashboard → document","Wired — dated HTML/JSON + latest + index"],
 ["Charts, menus, home navigation, section anchors — CSF and Standards in top menu, TOC, masthead, and home quick index","Home · menu · §13.3 anchor index","Document lists dashboard anchors","Dashboard → document","Dashboard live; anchor list to mirror"],
 ["Copy executive summary (with manual-copy fallback)","Masthead · §12","Same summary text in governing definition","Both ways","Dashboard fixed; summary text to mirror verbatim"],
 ["Formal structure — numbered sections/headings, one capability per section","§1–§13 numbering","Governing document structure rule","Document → dashboard","Dashboard numbered to match; document rule stands"]
];
document.getElementById("syncBody").innerHTML = SYNC.map(function(r){
  return '<tr><td data-l="Item"><b>'+r[0]+'</b></td><td data-l="Dashboard">'+r[1]+'</td>'+
    '<td data-l="Document">'+r[2]+'</td><td data-l="Direction">'+r[3]+'</td><td data-l="Status">'+r[4]+'</td></tr>';
}).join("");

/* ---------- Archive actions ---------- */
var SNAPSHOT = __SNAPSHOT_JSON__;
document.getElementById("dlJson").addEventListener("click", function(){
  var blob = new Blob([JSON.stringify(SNAPSHOT,null,2)], {type:"application/json"});
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = BASELINE_DATE+"-orghub-dashboard-baseline.json";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
});
var EXEC_SUMMARY = __EXEC_SUMMARY_JSON__;
var summaryBox = document.getElementById("execSummaryText");
if (summaryBox) summaryBox.value = EXEC_SUMMARY;
function copyExecSummary(btn){
  var msgs = document.querySelectorAll(".copy-msg");
  function done(ok){
    msgs.forEach(function(m){ m.textContent = ok ? "✓ Executive summary copied." :
      "Copy blocked here — summary opened below, select it and press Ctrl/Cmd+C."; });
    if (btn){ var old = btn.textContent; btn.textContent = ok ? "Copied ✓" : old;
      if (ok) setTimeout(function(){ btn.textContent = old; }, 2500); }
    if (!ok){
      var det = document.getElementById("summaryDetails");
      if (det){ det.open = true; det.scrollIntoView({block:"nearest"}); }
      if (summaryBox){ summaryBox.focus(); summaryBox.select(); }
    }
  }
  function fallback(){
    try{
      var ta = document.createElement("textarea");
      ta.value = EXEC_SUMMARY;
      ta.setAttribute("readonly","");
      ta.style.position = "fixed"; ta.style.top = "0"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand("copy");
      ta.remove();
      done(!!ok);
    }catch(e){ done(false); }
  }
  if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext){
    navigator.clipboard.writeText(EXEC_SUMMARY).then(function(){ done(true); }, fallback);
  } else { fallback(); }
}
document.querySelectorAll(".copy-summary").forEach(function(btn){
  btn.addEventListener("click", function(){ copyExecSummary(btn); });
});
</script>
</body>
</html>
`;
