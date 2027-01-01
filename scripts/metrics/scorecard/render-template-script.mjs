// OrgHub dashboard template part: dashboard script + close.
// Verbatim slice of ORG_DASHBOARD_TEMPLATE (split from render.mjs, #9200);
// render-template.mjs concatenates the parts in order, byte-identical.
export const TEMPLATE_SCRIPT = `var KGIs = [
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
