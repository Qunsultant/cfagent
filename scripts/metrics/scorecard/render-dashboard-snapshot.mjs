// OrgHub dashboard snapshot JSON builder.
// Split from render.mjs (#9200); render.mjs re-exports this surface.
import { buildScorecardData } from "./render-scorecard.mjs";
import { ORG_DASHBOARD_BASELINE, normalizeDashboard } from "./render-dashboard-data.mjs";

export function buildOrgDashboardSnapshot(input) {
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
      items: ["#csf-0", "#csf-1", "#csf-2", "#csf-3", "#csf-4", "#csf-5", "#csf-6"],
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
      perspectives: ["#bsc-financial", "#bsc-customer", "#bsc-internal", "#bsc-learning"],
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
      dash.capabilitiesTotal === dash.capabilitiesOnRecord ? "reconciled" : "open",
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
