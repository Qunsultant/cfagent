// OrgHub dashboard template part: head, styles, masthead.
// Verbatim slice of ORG_DASHBOARD_TEMPLATE (split from render.mjs, #9200);
// render-template.mjs concatenates the parts in order, byte-identical.
export const TEMPLATE_HEAD = `<!doctype html>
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


`;
