// OrgHub dashboard template part: 2B.4, sections 3-5A.
// Verbatim slice of ORG_DASHBOARD_TEMPLATE (split from render.mjs, #9200);
// render-template.mjs concatenates the parts in order, byte-identical.
export const TEMPLATE_MEASURES = `  <h3>2B.4 Standards adopted — what each contributes, what we do not claim</h3>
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

`;
