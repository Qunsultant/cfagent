// OrgHub dashboard baseline data + normalization.
// Split from render.mjs (#9200); render.mjs re-exports the public surface.
// ---------------------------------------------------------------------------
// OrgHub Operational Excellence Dashboard — exact final template (baseline
// v0.1 format): numbered sections 1-13, 2A models, 2B industry standards,
// CSF anchors, BSC anchors, menus/home navigation, charts, copy executive
// summary with fallback, archive and document<->dashboard sync register.
// Baseline targets stay in the template; collect.mjs supplies the current
// reading (census, ownership, open PRs, scorecard, history) injected below.
// ---------------------------------------------------------------------------
export const ORG_DASHBOARD_BASELINE = {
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
  vendorMentions: { D1: 2362, R2: 930, Workers: 604, "Durable Object": 482, Wrangler: 447 },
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

export function fmt(n) {
  return n === null || n === undefined ? "not recorded" : Number(n).toLocaleString("en-US");
}
export function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
function deprecatedTotals(rows) {
  const code = rows.reduce((s, d) => s + (d.src || 0) + (d.tests || 0), 0);
  const docs = rows.reduce((s, d) => s + (d.docs || 0), 0);
  return { code, docs, total: code + docs };
}
export function normalizeDashboard(input, d) {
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
    capabilitiesOnRecord: given.capabilitiesOnRecord ?? base.capabilitiesOnRecord,
    history: given.history || d.history || [],
    totals: deprecatedTotals(deprecated),
    baselineTotals: deprecatedTotals(base.deprecated),
  };
}
export function csuiteRows(dash) {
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
