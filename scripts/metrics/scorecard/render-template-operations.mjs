// OrgHub dashboard template part: sections 6-12.
// Verbatim slice of ORG_DASHBOARD_TEMPLATE (split from render.mjs, #9200);
// render-template.mjs concatenates the parts in order, byte-identical.
export const TEMPLATE_OPERATIONS = `<!-- 6 -->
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

`;
