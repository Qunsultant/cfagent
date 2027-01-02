// OrgHub dashboard template part: home overview, sections 1-2 (CSF).
// Verbatim slice of ORG_DASHBOARD_TEMPLATE (split from render.mjs, #9200);
// render-template.mjs concatenates the parts in order, byte-identical.
export const TEMPLATE_OVERVIEW = `<!-- Home / executive overview -->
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
`;
