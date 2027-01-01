// OrgHub dashboard template part: section 13 sync, footer, script start.
// Verbatim slice of ORG_DASHBOARD_TEMPLATE (split from render.mjs, #9200);
// render-template.mjs concatenates the parts in order, byte-identical.
export const TEMPLATE_SYNC = `<!-- 13 Sync -->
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
`;
