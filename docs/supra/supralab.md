# SupraLab / SupraHub Architecture

**Status:** Architecture record, 2026-11-27. Issue: #6704. Updated 2026-11-30 (#6947):
SupraExp named as the fifteenth capability. Updated 2026-12-01 (#7013):
SupraRec, SupraSet, SupraReg, and SupraPub named as the one-ledger,
one-configuration, one-registry, and one-delivery/publishing capabilities;
SupraWho, SupraPay, SupraVia, and SupraWay named as the one execution-context
carrier, one payments path, one ingress discipline, and ways-of-working
catalogue, with a capability × W matrix added. Updated 2026-12-01 (#7033):
SupraRes, SupraRev, SupraSoc, SupraSub, and SupraMkt named as the
screening/research, revenue-reporting, referrals/social, billing-servicing,
and marketing capabilities; SupraBox corrected to sandboxing; SupraSku added
to §4 and the naming tree. Updated 2026-12-01 (#7033, extensions 4–5): §2.1 Layer → Capability matrix, §3.3.1 Cloudflare stack → Capability matrix, §3.3.2 Layer → Cloudflare stack matrix, §3.3.3 Cloudflare primitives inventory, and numbered sections throughout; SupraSku forward Cloudflare row added (it was missing from §3.3); §4 SupraSku row corrected to 23 products.
**Owner direction 2026-11-30 (#6947):** name the UX capability **SupraExp** — the UX
platform, agentic, independently deployable, highly cohesive, loosely coupled,
composable — and make it prominent in this record. Its account lives in
[`superexp.md`](superexp.md).
**Docs home:** `docs/supra/` is the home for Supra capability docs going forward
(moved here from `docs/architecture/enterprise/` and `docs/operations/` by #6947);
the agentic engine accounts stay in `docs/architecture/agentic/` as linked neighbours.
**Governing neighbours (linked, never duplicated):** the IROS target system and its
technology needs live in [`agentic-IROS.md`](../architecture/enterprise/agentic-IROS.md); the execution engine
account lives in [`../architecture/agentic/j-stack-workflow-engine.md`](../architecture/agentic/j-stack-workflow-engine.md);
the one-engine job doctrine lives in [`../architecture/agentic/job-system.md`](../architecture/agentic/job-system.md).
This document owns only the SupraLab/SupraHub capability naming, the capability map,
and how the capabilities relate.

## 1. Naming hierarchy

```text
SupraLab (the company)
└── SupraHub (the platform)
    ├── SupraFlo   — workflow execution
    ├── SupraTik   — scheduling
    ├── SupraQue   — queues / events
    ├── SupraTap   — data providers, feeds, universes, feature inputs
    ├── SupraBox   — isolated sandbox compute
    ├── SupraSim   — strategy evaluation and simulation
    ├── SupraKno   — reports, search, institutional memory
    ├── SupraAud   — performance evaluation and alpha-decay auditing
    ├── SupraSyn   — tool and code synthesis
    ├── SupraExe   — broker order execution
    ├── SupraCap   — capital and position allocation
    ├── SupraPre   — risk limits, circuit breakers, kill switches
    ├── SupraRec   — one ledger: run records, stage records, D1→R2 linkage
    ├── SupraSet   — one configuration: canonical values, one resolution path
    ├── SupraReg   — one registry: catalogues, vocabulary, registered identities
    ├── SupraPub   — one delivery/publishing path for run outputs
    ├── SupraWho   — one execution-context carrier
    ├── SupraPay   — one payments path
    ├── SupraVia   — one ingress discipline: gates and doors
    ├── SupraWay   — ways of working: operating-pattern catalogue
    ├── SupraLin   — lineage, observability, audit trace over SupraRec records
    ├── SupraSec   — security and trust
    ├── SupraExp   — experience (the UX platform)
    ├── SupraSku   — products as managed items (product master, product codes)
    ├── SupraRes   — screening and research
    ├── SupraRev   — revenue reporting
    ├── SupraSoc   — referrals and social
    ├── SupraSub   — billing servicing
    └── SupraMkt   — marketing
```

- **SupraLab** is the company. **SupraHub** is its platform — the boundary containing
  the twenty-nine capabilities above. SupraHub is not a thirtieth capability and not an
  executor.
- **SupraFlo** is the entire workflow capability: the j-stack core plus the
  residency/host/platform composition around it. **j-stack** names only the core
  inside SupraFlo (`JobPipelineControl` engine + stage runner + journal ports +
  aspects). The whole workflow capability is never called j-stack.
- These twenty-nine names are canonical. Alias variants (SupraHypo, SupraMem, SupraEval,
  SupraForge, SupraExec, SupraAlloc, SupraGuard, SupraTrace) are not used.

### 1.1 Governing rule — full-stack, platform-wide, once

Every SupraStack capability change is **full-stack and platform-wide by default**:
defined once, implemented once and only once, and reused without duplication across
UX/API/MCP, application services, data/storage, workflows, observability, security,
and operations surfaces it touches. A change that names a capability boundary must
state the one definition, the one implementation, the reused surfaces, and the
full-stack coverage it affects. A local copy, parallel implementation, second
registry/config/ledger/door/context/payment/delivery path, or surface-specific
reimplementation is drift even when it works.

Exceptions require named grounds recorded on the issue/PR: the capability boundary
that cannot be reused, the evidence that the existing mechanism cannot carry the
change, the owner-visible decision or open issue that carries the exception, and
the convergence path back to one implementation. An unnamed exception is not an
exception; it is duplication.

Every capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment: its boundary, products,
features, configuration keys, records, and deployment seams must be named so it can
be configured, deployed, scaled, secured, reused, and maintained without copying
another capability's implementation. This is the platform requirement; current
deployment state is stated honestly per capability (today the single Worker
`ai-search-agent` hosts most surfaces, SupraExp standalone deployment is #6946 in
progress, and SupraFlo standalone deployability is #6900 open). Each capability
must remain loosely coupled, highly cohesive, secure, scalable, reusable, and
maintainable.

## 2. Capability definitions

| Capability | Layer | Definition | Owns | Boundary / non-goals |
|---|---|---|---|---|
| SupraFlo | Orchestration Core | Durable, controllable execution of every job family as data: define once, run in a chosen residency, pause/resume/cancel/retry/replay with one ledger (see [`supraflo.md`](supraflo.md)) | Execution semantics, lifecycle controls; writes run/stage records under SupraRec's contract | Does not decide when work fires (SupraTik), carry signals between systems (SupraQue), own the ledger contract (SupraRec), or publish outputs (SupraPub) |
| SupraTik | Orchestration Core | Temporal scheduling: cron triggers, schedule ticks, cadence (see [`supratik.md`](supratik.md)) | When work starts | A dispatcher/door; executes nothing |
| SupraQue | Orchestration Core | Event-driven transport: queues, events, DLQs (see [`supraque.md`](supraque.md)) | Work signals in flight: triggers, stage events, delivery | Carries signals, not execution |
| SupraTap | Data & Features | Market-data ingestion and normalization: providers, feeds, universes/index lists, feature inputs (see [`supratap.md`](supratap.md)) | Provider data and its stored copies | Does not evaluate strategies |
| SupraBox | Platform Core | Isolated sandbox compute: bounded, isolated execution for research, evaluation, and agent work, separate from production runs (see [`suprabox.md`](suprabox.md)) | Sandbox sessions, isolation boundaries, sandbox artifacts | Does not execute production jobs (SupraFlo), evaluate strategies (SupraSim), or hold research conclusions (SupraRes); isolated sandbox compute is not a production path today |
| SupraSim | Research & R&D | Strategy evaluation and simulation before capital is risked (see [`suprasim.md`](suprasim.md)) | Evaluation results | Tick-level market replay is not available today |
| SupraKno | RSI & Evolution | Institutional memory: reports, search, stored knowledge (see [`suprakno.md`](suprakno.md)) | The searchable record | Does not judge performance (SupraAud) |
| SupraAud | RSI & Evolution | Performance evaluation and alpha-decay auditing: live vs simulated, drift detection (see [`supraud.md`](supraud.md)) | Audit verdicts | Does not allocate capital (SupraCap) |
| SupraSyn | RSI & Evolution | Tool and code synthesis: agents writing, testing, registering new tools/parsers/indicators (see [`suprasyn.md`](suprasyn.md)) | Synthesized tools | Not available as a controlled capability today |
| SupraExe | Live Execution | Broker order execution (see [`supraexe.md`](supraexe.md)) | Orders and fills | Does not size positions (SupraCap) or set risk limits (SupraPre) |
| SupraCap | Live Execution | Capital and position allocation across strategies (see [`supracap.md`](supracap.md)) | Allocation decisions | Does not place orders |
| SupraPre | Safety & Audit | Deterministic pre-execution and real-time risk: limits, circuit breakers, kill switches (see [`suprapre.md`](suprapre.md)) | Risk refusals, by name | Guards refuse only on safety invariants; it is not a policy engine for trading decisions |
| SupraRec | Safety & Audit | One ledger: the run-record and stage-record contract, D1 checkpoint/run/stage home, D1→R2 linkage, run-detail stamping, ledger malformation rules (see [`suprarec.md`](suprarec.md)) | The single run ledger contract and its record validity rules | Records evidence; does not execute (SupraFlo), publish outputs (SupraPub), or judge performance (SupraAud) |
| SupraSet | Platform Core | One configuration: canonical configurable values, one resolution path, settings > env > default where that resolver applies, UX-manageable settings, zero-config-in-code end state (see [`supraset.md`](supraset.md)) | Configuration definitions, resolution, validation, operator settings | Resolves values; does not register identities (SupraReg), execute (SupraFlo), or keep run evidence (SupraRec) |
| SupraReg | Platform Core | One registry discipline: job catalogue/definition specs, capability registry, vocabulary/picker registry, step registry identities (see [`suprareg.md`](suprareg.md)) | Registered identities, validating readers, canonical selection resolution | Proves what exists and what it is called; does not execute, configure values, or render pickers as a second list |
| SupraPub | Orchestration Core | One delivery/publishing path for run outputs: Slack/email/webhook/store-backed channel outcomes, deliver→store evidence, named skip reasons (see [`suprapub.md`](suprapub.md)) | Publication resolution, per-channel outcomes, duplicate suppression, delivery evidence | Publishes run outputs; does not render/gather UX (SupraExp), carry in-flight signals as its record (SupraQue), or own the ledger home (SupraRec) |
| SupraWho | Platform Core | One execution-context carrier: validated actor/initiator/tenant/workspace/task/run/trace/dispatch/exec-mode context carried through doors, jobs, agents, tools, and ledger writes (see [`suprawho.md`](suprawho.md)) | The validated ExecutionContext carrier and narrowing/revalidation contract | Carries identity/scope; does not decide trust policy (SupraSec), execute (SupraFlo), resolve config values (SupraSet), or keep run records (SupraRec) |
| SupraPay | Live Execution | One payments path: approved-price gate, budget/coverage/payment proof, receipts, compensation, and saga payment leg (see [`suprapay.md`](suprapay.md)) | Payment gating, proof, receipt, and reconciliation outcomes | Charges/covers priced actions; does not execute broker orders (SupraExe), size allocation (SupraCap), set trading-risk limits (SupraPre), or approve prices |
| SupraVia | Platform Core | One ingress discipline: explicit Worker routes, mesh doors, chat/MCP/API doors, schedule/event doors, fail-closed unmatched API paths (see [`supravia.md`](supravia.md)) | Entry gates, route explicitness, caller resolution at ingress, origin naming | Admits and dispatches; does not execute (SupraFlo), carry identity policy (SupraWho/SupraSec), decide cadence (SupraTik), or carry in-flight signals as its record (SupraQue) |
| SupraWay | Platform Core | Ways of working in SupraHub: named operating patterns combining SupraStack capabilities — determinism, dispatch, residency, exec-mode, attendance, agent-backed/HITL, paid/saga variations (see [`supraway.md`](supraway.md)) | The operating-pattern catalogue and validity rule for claimed ways | Catalogues How; does not execute the chosen way (SupraFlo), register selections (SupraReg), resolve values (SupraSet), or record evidence (SupraRec) |
| SupraLin | Safety & Audit | Lineage, observability, audit trace over SupraRec records (see [`supralin.md`](supralin.md)) | The trace from decision to record | Observes and traces; never executes and does not own the run ledger (SupraRec) |
| SupraSec | Safety & Audit | Security and trust: identity, access, membership, policy enforcement, threat detection (see [`suprasec.md`](suprasec.md)) | Identity, membership, policy state, access control | Guards the platform; security findings cannot be overruled by an agent seeking release (platforms.md §2, CISO) |
| SupraExp | Experience | The UX platform: the human-facing surface of SupraHub — GUI, Chat, Voice, Notifications — composed from one shell, one primitive set, one token system, under one control plane (see [`superexp.md`](superexp.md)) | Products (compositions), channels, the agentic UX surface, the approvals queue as human-in-the-loop | Renders and gathers; executes nothing (SupraFlo), decides nothing about when work fires (SupraTik) or allocation (SupraCap); risk refusals are SupraPre's, shown by name, never overridden |
| SupraSku | Product Management | Products as managed items: product master, product codes, lifecycle (propose/build/optimize/retire), product↔capability mapping (see [`suprasku.md`](suprasku.md), [`product-master.md`](product-master.md)) | The product master and product codes | Executes nothing; answers what products exist and which capabilities each exercises |
| SupraRes | Research & R&D | Screening and research: screens that select symbols from a universe, hypotheses, research artifacts, discovery runs (see [`suprares.md`](suprares.md)) | Screen definitions, universe selection, research artifacts, discovery candidates | Defines screens; does not execute runs (SupraFlo), evaluate strategies (SupraSim), judge performance (SupraAud), or record evidence (SupraRec). SupraRes is not SupraRec |
| SupraRev | Product Management | Revenue reporting: what the platform earned, from which channels, in which amounts (see [`suprarev.md`](suprarev.md)) | Revenue reports, ad yield, revenue summary | Reports revenue; does not collect payment (SupraPay), allocate capital (SupraCap), or judge performance (SupraAud) |
| SupraSoc | Experience | Referrals and social: the referral program and the social pipeline (see [`suprasoc.md`](suprasoc.md)) | Referral rules, reward accounting, social pipeline | Owns the program; does not publish run outputs (SupraPub), render UX (SupraExp), or move money (SupraPay) |
| SupraSub | Live Execution | Billing servicing: subscriptions, invoices, refunds as a commercial surface (see [`suprasub.md`](suprasub.md)) | Subscription/invoice/refund servicing, billing policy | Services billing; does not collect payment (SupraPay), approve prices (catalogue), or allocate capital (SupraCap) |
| SupraMkt | Product Management | Marketing: ads, curated partner marketplace, developer sponsorships, deal feed (see [`supramkt.md`](supramkt.md)) | Marketing content, listings, demand | Presents products; does not define them (SupraSku), publish run outputs (SupraPub), or move money (SupraPay) |

### 2.1 Layer → Capability matrix

Derived from the table in §2: one row per layer, each layer once; the Capabilities cell lists every capability in that layer. The two matrices agree exactly — every capability appears in exactly one layer row.

| Layer | Count | Capabilities |
|---|---|---|
| Orchestration Core | 4 | SupraFlo, SupraTik, SupraQue, SupraPub |
| Data & Features | 1 | SupraTap |
| Research & R&D | 2 | SupraSim, SupraRes |
| RSI & Evolution | 3 | SupraKno, SupraAud, SupraSyn |
| Live Execution | 4 | SupraExe, SupraCap, SupraPay, SupraSub |
| Safety & Audit | 4 | SupraPre, SupraRec, SupraLin, SupraSec |
| Platform Core | 6 | SupraBox, SupraSet, SupraReg, SupraWho, SupraVia, SupraWay |
| Experience | 2 | SupraExp, SupraSoc |
| Product Management | 3 | SupraSku, SupraRev, SupraMkt |
| **Total** | **29** | |

## 3. Relationship matrix

| Question | SupraFlo | SupraTik | SupraQue | Others |
|---|---|---|---|---|
| Who triggers work? | Accepts dispatch | Fires schedules into SupraFlo | Delivers event triggers into SupraFlo | SupraRes/SupraSim request runs through SupraFlo; SupraExp requests runs through SupraFlo; SupraBox provides isolated compute where a run needs sandboxing |
| Who executes? | Yes — the only executor | No | No | No other capability executes jobs |
| Who records? | Writes run/stage records under SupraRec's contract | Schedule state | In-flight messages, DLQs | SupraRec owns the run ledger, checkpoints, D1→R2 linkage, stamping, and malformation rules; SupraKno stores reports/knowledge; SupraLin traces lineage over SupraRec records |
| Who configures? | Consumes resolved policy | Consumes cadence configuration | Consumes event/queue configuration where registered | SupraSet resolves canonical values (settings > env > default where that resolver applies); SupraExp renders settings surfaces over SupraSet's key lists |
| Who registers? | Executes registered definitions/steps | Fires registered jobs | Carries registered event identities where selectable | SupraReg owns job catalogue/definition specs, capability registry, vocabulary/picker registry, and step identities; SupraExp renders pickers from SupraReg readers |
| Who publishes? | Runs the deliver stage | May fire a deliver job | May carry delivery triggers/signals | SupraPub owns run-output publication outcomes and named skips; SupraRec records the evidence; SupraExp renders delivery state and gathers UX; SupraSoc publishes program output (daily social post) through its own pipeline |
| Who admits work? | Accepts dispatch after ingress | Schedule door firing | Event door delivery | SupraVia owns explicit routes/mesh/chat/MCP/API/schedule/event gates and origin naming; SupraWho carries caller context inward |
| Who carries identity? | Executes under context | Fires under schedule context where recorded | Carries context references on signals where present | SupraWho owns the validated ExecutionContext carrier; SupraSec owns trust policy/PDP decision |
| Who pays? | Runs paid workflows/stages | May fire paid schedules | May carry payment events | SupraPay owns price/budget/proof/receipt/compensation outcomes; SupraExe still executes broker orders; SupraSub services subscriptions, invoices, and refunds over SupraPay's payment leg |
| Who defines the way? | Executes the chosen way | Supplies time variation | Supplies signal variation | SupraWay catalogues operating patterns; SupraReg registers selections, SupraSet resolves values, SupraRec records the way that ran |
| Who observes? | Emits stage events | — | Carries stage events | SupraLin observes/traces over SupraRec records; SupraAud judges performance; SupraExp renders lineage and verdicts for the human |
| Who decides when? | No | Yes (cadence) | On event arrival | SupraCap decides allocation timing within its mandate |
| What does failure look like? | Named run failure in the ledger | Missed/late tick, visible in schedule state | DLQ entry, named | SupraPre refusal by name; never silent |
| What products exist, and which capabilities does each exercise? | — | — | — | SupraSku (product master, [`product-master.md`](product-master.md)) |
| Who screens and researches? | Executes screen runs | May fire a screen job | — | SupraRes owns screen definitions, universe selection, research artifacts, and discovery; SupraSim evaluates; SupraAud judges |
| Who reports revenue? | — | — | — | SupraRev owns revenue reports; SupraPay collects; SupraCap allocates |
| Who grows the audience? | — | — | — | SupraSoc owns referrals and the social pipeline; SupraPub owns run-output publication; SupraExp renders the surfaces |
| Who bills subscribers? | — | — | — | SupraSub services subscriptions, invoices, and refunds; SupraPay moves the money; SupraSku defines the products billed |
| Who markets? | — | — | — | SupraMkt owns ads, marketplace, and deal feed; SupraSku defines products; SupraExp renders the hub |

### 3.1 Directed edges

- SupraVia → admits/dispatches → SupraFlo
- SupraWho → execution context → SupraVia / SupraFlo / SupraPay / SupraRec
- SupraWay → chosen operating pattern → SupraFlo
- SupraTik → dispatch → SupraFlo
- SupraQue → event/trigger → SupraFlo
- SupraFlo → stage events → SupraQue
- SupraSet → resolved configuration → SupraFlo / SupraTik / SupraPub
- SupraReg → registered definitions, steps, jobs, picker identities → SupraFlo / SupraTik / SupraExp
- SupraFlo → run/stage records → SupraRec
- SupraFlo → generated outputs → SupraPub → delivery evidence → SupraRec
- SupraPay → payment/coverage outcome → SupraFlo / SupraRec
- SupraRec → ledger records/refs → SupraLin / SupraExp
- SupraTap → SupraRes / SupraSim → SupraAud → SupraCap → SupraExe
- SupraPre gates SupraExe (pre-execution and real-time risk)
- SupraLin traces/observes over SupraRec records
- SupraSec guards every capability in §2 (identity, access, policy enforcement)
- SupraExp → renders → every capability's surfaces (the human sees each capability through SupraExp)
- SupraExp → commands/queries (REST sync) and state subscriptions (WebSocket async) → SupraHub
- SupraFlo → run/job state (W9 UX control parity) → SupraExp
- SupraQue → events → SupraExp; SupraExp → subscriptions → SupraQue
- SupraPub → delivery state → SupraExp (rendered/gathered UX; SupraPub owns the publication outcome)
- SupraKno → reports/search → SupraExp; SupraAud → verdicts → SupraExp; SupraLin → lineage/observability → SupraExp
- SupraPre → risk refusals, by name → SupraExp (shown, never overridden)
- SupraSec → identity/access → SupraExp (sign-in gates every surface)
- SupraSku → product master/codes → every capability (what products exist, which capabilities each exercises)
- SupraRes → screen definitions → SupraFlo
- SupraRes / SupraSim → isolated work → SupraBox
- SupraSoc → reward grants → SupraRec
- SupraSub → subscription/invoice/refund servicing → SupraPay
- SupraMkt → marketing surfaces and yield → SupraExp / SupraRev
- SupraRev → revenue reports → SupraExp
- SupraSoc → referral/social state → SupraExp
- SupraSub → billing state → SupraExp

Non-edges: SupraTik never executes; SupraQue never executes; SupraExp never executes. Scheduling and queues
are doors/carriers into SupraFlo, not alternative executors; the UX renders and gathers, it is not an executor.
SupraSet resolves values but does not register identities; SupraReg registers identities but does not resolve
tunable values; SupraRec owns the ledger contract but does not execute or publish; SupraPub publishes run outputs
but does not render/gather the UX. SupraVia admits work but does not execute it; SupraWho carries context but
does not decide trust policy; SupraPay gates payment but does not execute broker orders; SupraWay catalogues
operating patterns but does not run them. SupraRes defines screens but does not execute them; SupraRev reports revenue but does not collect it; SupraSub services billing but does not move money; SupraMkt presents products but does not define them; SupraSoc runs the growth program but does not publish run outputs.

### 3.2 Capability × W matrix

W set: **Who** (actor), **By whom** (initiator/delegator), **Whom** (recipient/beneficiary),
**Whose** (ownership/scope), **What** (work/data/output), **Which** (selection/identity),
**Where** (place/gate/residency), **Whence** (source/origin), **Whither** (destination),
**When** (timing), **How often** (cadence), **How long** (duration/deadline), **Why** (rationale),
**Whether** (decision/gate), **How** (method/pattern), **How much** (amount/cost/size),
**How many** (count/quantity), **How well** (quality/performance/observability).

Verdict rule: a multi-W capability is **Legitimate** when the extra Ws are carried, observed,
recorded, resolved, or executed as one indivisible capability fact; it is **Should-split** when it
decides or executes a W whose owner is another capability.

| Capability | Ws answered | Multi-W verdict | Basis |
|---|---|---|---|
| SupraFlo | How; Where (residency); How long (lifecycle) | Legitimate | Executor spans method, placement, and lifecycle duration; records are SupraRec's |
| SupraTik | When; How often | Legitimate | Scheduler owns timing and cadence as one temporal fact |
| SupraQue | Whence; Whither; When (event arrival) | Legitimate | Carrier spans source→destination signals; publication outcome is SupraPub's |
| SupraTap | What; Whence; How many (data counts) | Legitimate | Data plane owns content and source; run counts are recorded by SupraRec |
| SupraBox | Where (isolated place); How (isolation method) | Legitimate | Sandbox spans isolated placement and isolation method as one containment fact; it does not decide what runs (SupraRes/SupraSim), execute production jobs (SupraFlo), or judge outcomes (SupraAud) |
| SupraSim | How well; How much (simulated outcome); How | Legitimate | Evaluator spans simulated quality and outcome; live judgment is SupraAud's |
| SupraKno | What; Which (search selection); Whence (provenance refs) | Legitimate | Knowledge store/search spans content and retrieval; lineage ownership stays SupraLin/SupraRec |
| SupraAud | How well; Whether (verdict) | Legitimate | Auditor spans performance quality and verdict as one judgment |
| SupraSyn | What; How; Which (registered tool identity) | Should-split | Not available today; if built, synthesized artifact creation must split registry identity to SupraReg |
| SupraExe | How; Whither; How much (order terms) | Legitimate | Broker executor spans routing method and market destination; sizing is SupraCap's |
| SupraCap | How much; How many (positions); Whether (allocate within mandate) | Legitimate | Capital optimizer spans amount/count/allocation; risk refusal is SupraPre's |
| SupraPre | Whether; How much (limits) | Legitimate | Risk gate spans decision and limit magnitude; values resolve through SupraSet |
| SupraRec | What; When; How many; How long; Whence; Whither | Legitimate | Ledger records those Ws as evidence; it does not decide them |
| SupraSet | Which (effective value); How much; How often; How long; Whether (toggles) | Legitimate | Resolver spans configured values for owners; it does not decide cadence, risk, or execution |
| SupraReg | Which; What (catalogue entries) | Legitimate | Registry spans identity and catalogue content as one selection fact |
| SupraPub | Whither; Whom; Whether (delivered/skipped outcome) | Legitimate | Publisher spans destination, recipient, and outcome; evidence lands in SupraRec |
| SupraWho | Who; By whom; Whom; Whose | Legitimate | Carrier spans actor/initiator/beneficiary/scope by design |
| SupraPay | How much; Whether; Whom; Whither | Legitimate | Money path spans amount, authorization, attribution, and rail; price approval and trading risk stay outside |
| SupraVia | Where; Whence | Legitimate | Ingress spans entry gate and origin by design |
| SupraWay | How | Single-W | Pattern catalogue answers How only; execution remains SupraFlo's |
| SupraLin | How well; Whence; What (trace) | Legitimate | Observer spans lineage source, trace content, and observability quality over SupraRec records |
| SupraSec | Who; Whether; Whose | Legitimate | Guard spans identity, access decision, and ownership scope as one trust fact |
| SupraExp | Who; Whom; How | Legitimate | Human surface spans actor, recipient, and interaction method; run-output publication is SupraPub's |
| SupraSku | What (products/features); Which (product codes) | Legitimate | Product master spans product content and product-code identity; execution remains with the owning capabilities |
| SupraRes | Why; What; Which (screen/universe selection); How | Legitimate | Research/screening spans hypothesis, artifact, selection, and method as one discovery fact; execution is SupraFlo's; evaluation is SupraSim's; isolated work runs in SupraBox |
| SupraRev | What; How much | Legitimate | Revenue reporting spans revenue content and amounts as one reporting fact; collection is SupraPay's; allocation is SupraCap's |
| SupraSoc | Whom; What; How | Legitimate | Growth program spans audience, content, and method as one program fact; run-output publication is SupraPub's; reward evidence is SupraRec's |
| SupraSub | What; Which (plan selection); How much; Whom | Legitimate | Billing servicing spans the billed party, subscription/invoice content, plan selection, and amounts as one commercial-servicing fact; the payment leg is SupraPay's; price approval stays with the catalogue |
| SupraMkt | What; Whom; How | Legitimate | Marketing spans content, audience, and method as one demand fact; product definitions are SupraSku's; run-output publication is SupraPub's |

#### 3.2.1 W-to-capability index

Reverse index derived from the Capability × W matrix (§3.2): every capability/W pair in that table appears here under its W, and no pair appears here that is not in that table.

| W | Capabilities |
|---|---|
| Who | SupraWho; SupraSec; SupraExp |
| By whom | SupraWho |
| Whom | SupraWho; SupraPub; SupraPay; SupraExp; SupraSoc; SupraSub; SupraMkt |
| Whose | SupraWho; SupraSec |
| What | SupraTap; SupraRes; SupraRev; SupraSoc; SupraSub; SupraMkt; SupraKno; SupraSyn; SupraRec; SupraReg (catalogue entries); SupraLin (trace); SupraSku (products/features) |
| Which | SupraKno (search selection); SupraSyn (registered tool identity, Should-split to SupraReg); SupraSet (effective value); SupraReg; SupraRes (screen/universe selection); SupraSub (plan selection); SupraSku (product codes) |
| Where | SupraFlo (residency); SupraVia; SupraBox (isolation) |
| Whence | SupraQue; SupraTap; SupraKno (provenance refs); SupraRec; SupraVia; SupraLin |
| Whither | SupraQue; SupraExe; SupraRec; SupraPub; SupraPay |
| When | SupraTik; SupraQue (event arrival); SupraRec |
| How often | SupraTik; SupraSet |
| How long | SupraFlo (lifecycle); SupraRec; SupraSet |
| Why | SupraRes |
| Whether | SupraAud (verdict); SupraCap (allocate within mandate); SupraPre; SupraSet (toggles); SupraPub (delivered/skipped outcome); SupraPay; SupraSec |
| How | SupraFlo; SupraBox (isolation); SupraSim; SupraSyn; SupraExe; SupraWay; SupraExp; SupraRes; SupraSoc; SupraMkt |
| How much | SupraSim (simulated outcome); SupraExe (order terms); SupraCap; SupraPre (limits); SupraSet; SupraPay; SupraRev; SupraSub |
| How many | SupraTap (data counts); SupraCap (positions); SupraRec |
| How well | SupraSim; SupraAud; SupraLin |

### 3.3 Cloudflare-stack mapping

Verified against `wrangler.jsonc` and ADD §7.2. Current bindings are the deployed Worker shape today: Worker `ai-search-agent` (`src/server.ts`),
ASSETS, Workflows (`JOB_PIPELINE_WORKFLOW`, `DISCRETE_JOB_WORKFLOW`,
`PAYMENT_WORKFLOW`, `SAGA_WORKFLOW`, `TRADE_WORKFLOW`), D1 `AGENT_DB`, R2 bucket
`REPORTS_BUCKET` (`iros`), Queues (`JOB_PIPELINE_EVENTS`, screener event/delivery
queues and DLQs), DO/Think bindings (OrchestratorAgent, ScheduledAgent,
ScreenerAgent, PaymentsAgent, TradingAgent, ResearchAgent, SessionStore,
ReportAssetAgent, BrowserAgent, SlackAgent, TickerAgent, AiSearchAgent,
SandboxAgent), Analytics Engine `OBSERVABILITY`, AI Search namespace `AI_SEARCH`,
Browser Rendering, Email Sending, and cron triggers. No KV binding is declared;
sessions/credentials live in SessionStore DO and report bodies in R2.

| Capability | Cloudflare stack mapping |
|---|---|
| SupraFlo | Workers for stage services; Workflows `JOB_PIPELINE_WORKFLOW`/`DISCRETE_JOB_WORKFLOW` as R2 host; D1 `AGENT_DB`; Queues `JOB_PIPELINE_EVENTS`; DO/Think ScheduledAgent only as R1 legacy/low-priority residency |
| SupraTik | D1 schedule definitions/leases; Worker cron triggers; Queue dispatch where used; DO/Think ScheduledAgent today as replaceable mechanism, not target default |
| SupraQue | Cloudflare Queues + DLQs (`JOB_PIPELINE_EVENTS`, screener event/delivery queues); Worker consumers; D1 for replay/audit state where recorded |
| SupraTap | Workers provider adapters; D1 canonical structured records; R2 raw/larger artifacts; Queues for decoupled ingest; AI Search/Vectorize only as derived projections |
| SupraBox | DO/Think SandboxAgent as the isolation host; Workers sandbox command doors (`run_sandbox_command`); D1/R2 only where sandbox artifacts are recorded/stored; isolated sandbox compute is not a production path for research/evaluation runs today |
| SupraSim | Workers bounded computation; Workflows for long simulations; D1 run/results metadata; R2 artifacts |
| SupraKno | Workers retrieval/document services; D1 metadata/access policy; R2 content; AI Search namespace `AI_SEARCH` and Vectorize as rebuildable projections; DO/Think AiSearchAgent |
| SupraAud | Workers evaluator services; D1 verdict/provenance records; Analytics Engine/OTel as operational signals only |
| SupraSyn | No production Cloudflare runtime capability today; candidate generation only in isolated authorized build/test pipeline, not a Worker/DO production path |
| SupraExe | Workers broker adapters; Workflows `TRADE_WORKFLOW` for approval/lifecycle coordination; D1 orders/fills/reconciliation; DO/Think TradingAgent where agent-backed |
| SupraCap | Workers deterministic allocation services; D1 portfolio/position/allocation records |
| SupraPre | Workers deterministic guards; D1 versioned limits/refusals/outcomes |
| SupraRec | D1 `AGENT_DB` run/stage/checkpoint records; R2 `REPORTS_BUCKET` report/format bodies linked from D1; Workers/Workflows write records through SupraFlo |
| SupraSet | D1 settings/config data; Workers settings routes/resolvers; Worker vars only as deploy-time carriers until consolidated; no KV binding declared |
| SupraReg | Workers validating readers; D1 catalogue/definition stores where seeded; config JSON today for job catalogue/vocabulary until #6897 seeding lands |
| SupraPub | Workers deliver services; Workflows via SupraFlo deliver stage; D1 delivery dataset/store evidence; Queues for delivery signals where used; Email Sending `EMAIL` for email channel; R2 report bodies referenced, not owned |
| SupraWho | Workers context resolution at doors; D1 membership/policy state through SupraSec authorities; DO/Think SessionStore for session/credential runtime state; context carried as data across Workflow/Queue boundaries with revalidation |
| SupraPay | Workflows `PAYMENT_WORKFLOW`/`SAGA_WORKFLOW`; Workers payment gates/services; D1 price catalogue/payment records where D1-backed; DO/Think PaymentsAgent + OrchestratorAgent `mas_transactions` ledger owner today; Queues/Workflows for saga/payment events where wired |
| SupraVia | Workers explicit routes and fail-closed `/api/*` terminus; ASSETS for static UX files; DO/Think only behind explicit doors for agent/chat surfaces; Queues/Workflows receive dispatched work after ingress |
| SupraWay | No separate Cloudflare runtime; patterns compose Workers/Workflows/D1/R2/Queues/DO-Think through the owning capabilities and are recorded in D1 run records |
| SupraLin | D1 audit/lineage records over SupraRec; Analytics Engine `OBSERVABILITY`; OTel traces/metrics/logs; R2 evidence artifacts where linked |
| SupraSec | Workers identity/policy enforcement; D1 non-secret policy/membership state; secret bindings for key material; DO/Think SessionStore for sessions/credentials; no KV binding declared |
| SupraExp | ASSETS client bundle served by single Worker today; standalone UX Worker target (#6946 in progress); Workers routes/chat/MCP doors; DO/Think agent surfaces behind SupraVia |
| SupraSku | Workers product routes and job-catalogue evidence; D1 definitions/schedules for runtime product state and D1 job stores; R2 report bodies; no separate runtime |
| SupraRes | Workers screen services; Workflows `JOB_PIPELINE_WORKFLOW`/`DISCRETE_JOB_WORKFLOW` as the R2 screen host; D1 screen/index-list records (`mas_index_lists`); R2 screen artifacts/reports |
| SupraRev | Workers revenue-summary routes; D1 tables browsed from the tab; no separate revenue runtime — reporting only |
| SupraSoc | Workers referral/social routes; D1 referral and reward-ledger records; `daily-social-post` is a scheduled goal (`social.publish`), paused |
| SupraSub | Workers billing routes (`/payments/agentic/commercial/subscription/billing-checkout`, `billing-purchase`); D1 billing policy adapter; Stripe via the SupraPay payment leg |
| SupraMkt | ASSETS client bundle for the Marketing Hub (`MarketingHubHome`); affiliate/ad-unit cards; no separate marketing runtime |

### 3.3.1 Cloudflare stack → Capability matrix

Derived from the table in §3.3: one row per distinct Cloudflare primitive/binding named there, each primitive once; the Capabilities cell lists every capability using it. The pair set equals the forward table's pair set exactly — no pair missing, none extra.

| Cloudflare primitive | Count | Capabilities |
|---|---|---|
| Workers | 26 | SupraFlo, SupraTik, SupraQue, SupraTap, SupraBox, SupraSim, SupraKno, SupraAud, SupraExe, SupraCap, SupraPre, SupraRec, SupraSet, SupraReg, SupraPub, SupraWho, SupraPay, SupraVia, SupraWay, SupraSec, SupraExp, SupraSku, SupraRes, SupraRev, SupraSoc, SupraSub |
| D1 AGENT_DB | 25 | SupraFlo, SupraTik, SupraQue, SupraTap, SupraBox, SupraSim, SupraKno, SupraAud, SupraExe, SupraCap, SupraPre, SupraRec, SupraSet, SupraReg, SupraPub, SupraWho, SupraPay, SupraWay, SupraLin, SupraSec, SupraSku, SupraRes, SupraRev, SupraSoc, SupraSub |
| R2 REPORTS_BUCKET | 10 | SupraTap, SupraBox, SupraSim, SupraKno, SupraRec, SupraPub, SupraWay, SupraLin, SupraSku, SupraRes |
| Queues | 8 | SupraTik, SupraQue, SupraTap, SupraPub, SupraWho, SupraPay, SupraVia, SupraWay |
| Workflows | 7 | SupraSim, SupraRec, SupraPub, SupraWho, SupraPay, SupraVia, SupraWay |
| ASSETS | 3 | SupraVia, SupraExp, SupraMkt |
| DO/Think | 3 | SupraVia, SupraWay, SupraExp |
| AI Search namespace AI_SEARCH | 2 | SupraTap, SupraKno |
| Analytics Engine OBSERVABILITY | 2 | SupraAud, SupraLin |
| DO-ScheduledAgent | 2 | SupraFlo, SupraTik |
| DO-SessionStore | 2 | SupraWho, SupraSec |
| Q-JOB_PIPELINE_EVENTS | 2 | SupraFlo, SupraQue |
| Vectorize | 2 | SupraTap, SupraKno |
| WF-DISCRETE_JOB_WORKFLOW | 2 | SupraFlo, SupraRes |
| WF-JOB_PIPELINE_WORKFLOW | 2 | SupraFlo, SupraRes |
| cron triggers | 1 | SupraTik |
| DLQs | 1 | SupraQue |
| DO-AiSearchAgent | 1 | SupraKno |
| DO-OrchestratorAgent | 1 | SupraPay |
| DO-PaymentsAgent | 1 | SupraPay |
| DO-SandboxAgent | 1 | SupraBox |
| DO-TradingAgent | 1 | SupraExe |
| Email Sending | 1 | SupraPub |
| Q-screener event/delivery queues | 1 | SupraQue |
| Secret bindings | 1 | SupraSec |
| WF-PAYMENT_WORKFLOW | 1 | SupraPay |
| WF-SAGA_WORKFLOW | 1 | SupraPay |
| WF-TRADE_WORKFLOW | 1 | SupraExe |
| **Total pairs** | **111** | |

Notes on the forward table's wording — pairs kept as written, not silently reworded: (a) SupraFlo's and SupraRes's "Workflows … as R2 host" is residency on R2, not the R2 bucket — no R2 pair comes from that clause (Flo has no R2 pair; Res gets its R2 pair from "R2 screen artifacts/reports"). (b) SupraPub's R2 pair is reference-only ("R2 report bodies referenced, not owned"; bodies are owned by SupraRec). (c) SupraWay's six primitives are composed through the owning capabilities ("No separate Cloudflare runtime"). (d) SupraSet's "Worker vars" and SupraSub's "Stripe" are excluded — vars are a deploy-time carrier, Stripe is external, not Cloudflare. (e) "No KV binding declared" (SupraSet, SupraSec) is an absence statement, not a pair. (f) Browser Rendering and the DO bindings named only in the §3.3 intro (ScreenerAgent, ResearchAgent, ReportAssetAgent, BrowserAgent, SlackAgent, TickerAgent) appear in no table row and so have no reverse row — a forward-table gap, not invented pairs.

### 3.3.2 Layer → Cloudflare stack matrix

Derived by aggregating §3.3.1 by layer (§2.1): one row per layer, each layer once; the cell lists the Cloudflare primitives that layer's capabilities run on. Every primitive listed appears in the forward table in §3.3, and aggregating §3.3.1 by layer reproduces this matrix exactly.

| Layer | Count | Cloudflare primitives |
|---|---|---|
| Orchestration Core | 13 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, Queues, Workflows, DO-ScheduledAgent, Q-JOB_PIPELINE_EVENTS, WF-DISCRETE_JOB_WORKFLOW, WF-JOB_PIPELINE_WORKFLOW, cron triggers, DLQs, Email Sending, Q-screener event/delivery queues |
| Data & Features | 6 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, Queues, AI Search namespace AI_SEARCH, Vectorize |
| Research & R&D | 6 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, Workflows, WF-DISCRETE_JOB_WORKFLOW, WF-JOB_PIPELINE_WORKFLOW |
| RSI & Evolution | 7 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, AI Search namespace AI_SEARCH, Analytics Engine OBSERVABILITY, Vectorize, DO-AiSearchAgent |
| Live Execution | 10 | Workers, D1 AGENT_DB, Queues, Workflows, DO-OrchestratorAgent, DO-PaymentsAgent, DO-TradingAgent, WF-PAYMENT_WORKFLOW, WF-SAGA_WORKFLOW, WF-TRADE_WORKFLOW |
| Safety & Audit | 7 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, Workflows, Analytics Engine OBSERVABILITY, DO-SessionStore, Secret bindings |
| Platform Core | 9 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, Queues, Workflows, ASSETS, DO/Think, DO-SessionStore, DO-SandboxAgent |
| Experience | 4 | Workers, D1 AGENT_DB, ASSETS, DO/Think |
| Product Management | 4 | Workers, D1 AGENT_DB, R2 REPORTS_BUCKET, ASSETS |
| **Total pairs** | **66** | |

### 3.3.3 Cloudflare primitives inventory

Source: the Cloudflare docs directory (`developers.cloudflare.com/directory/`, fetched 2026-12-01). Every product in that directory is listed below once; named variants fold into one row (Basin Catalog/Pipelines/SQL into Basin; Realtime SFU/RealtimeKit/TURN Service into Realtime; Logs/Log Explorer into Logs; Network/Network Error Logging/Network Flow/Network Quality/Network visibility into one row; Rules/Ruleset Engine into one row; Cloudflare One Client/WARP Client into one row; AI into Workers AI). Three rows are not separate directory entries and are included because the owner named them: Cron Triggers and Browser Rendering (Workers features) and SASE (the architecture name for the Cloudflare One suite). Excluded as non-products: Account, Agent Lee, API documentation, Billing, Cloudflare CLI, Cloudflare Fundamentals, Learning Paths, OAuth documentation, Pulumi, Reference Architecture, Resource Tagging, Support, Tenant, Terraform, Version Management.

Status rule: **used** only if a binding in `wrangler.jsonc`, a route, or a code path proves it. Dashboard-side configuration (zone rules, Access policies, WAF rules) is not visible from the repo and is not counted as platform use; an entry that cannot be checked from these sources is **unverified**, never guessed. Counts: 113 primitives — 18 used, 94 not used, 1 unverified.

| Family | Primitive | Status | Evidence / context |
|---|---|---|---|
| Compute | Workers | used | The Worker `ai-search-agent` itself (`src/server.ts`, `wrangler.jsonc` name); all routes, the ASSETS binding for static files, secrets via `wrangler secret put`, Workers Logs pipeline (`observability`) |
| Compute | Durable Objects | used | 13 DO bindings in `wrangler.jsonc`: ORCHESTRATOR_AGENT, PAYMENTS_AGENT, SCHEDULED_AGENT, SCREENER_AGENT, RESEARCH_AGENT, SESSION_STORE, REPORT_ASSET_AGENT, TRADING_AGENT, BROWSER_AGENT, SLACK_AGENT, TICKER_AGENT, AI_SEARCH_AGENT, SANDBOX_AGENT |
| Compute | Workflows | used | 5 bindings in `wrangler.jsonc`: JOB_PIPELINE_WORKFLOW, DISCRETE_JOB_WORKFLOW, PAYMENT_WORKFLOW, SAGA_WORKFLOW, TRADE_WORKFLOW |
| Compute | Containers | not used | `wrangler.jsonc` containers block commented out by owner direction (#4112: the deployment provisions NO container) |
| Compute | Dynamic Workers | not used | No binding; no code path spins up Workers on demand |
| Compute | Sandboxes | not used | No Sandboxes-product binding; platform sandboxing is the SandboxAgent DO (SupraBox), not the Cloudflare Sandboxes product |
| Compute | Pages | not used | The app is a Worker with the ASSETS binding, not a Pages project |
| Compute | Agents (Agents SDK) | not used | No `cloudflare/agents` import; agents are DO classes used directly |
| Compute | Agent Memory | not used | No binding; agent memory is DO SQLite + D1 |
| Compute | Cron Triggers | used | `wrangler.jsonc` triggers: `0 * * * *` (hourly heartbeat watchdog) and `*/30 * * * *` (SupraFlo tick, #6796) |
| Storage & data | R2 | used | REPORTS_BUCKET (`iros`) in `wrangler.jsonc` |
| Storage & data | D1 | used | AGENT_DB (`agentdb`) in `wrangler.jsonc` |
| Storage & data | KV | not used | No KV binding declared (`wrangler.jsonc`, #606); two account namespaces (AGENT_SESSIONS, SESSIONS) exist unbound and unused (#4120); sessions/credentials live in the SessionStore DO |
| Storage & data | Queues | used | JOB_PIPELINE_EVENTS, SCREENER_EVENTS, SCREENER_EVENTS_DELIVERY + DLQs in `wrangler.jsonc` |
| Storage & data | K2 | not used | No binding; no event-stream code path |
| Storage & data | Hyperdrive | not used | No binding; no external Postgres/MySQL to accelerate |
| Storage & data | Vectorize | used | VECTOR_MEMORY binding, index `vector-memory` (`wrangler.jsonc`, #6) |
| Storage & data | AI Search | used | AI_SEARCH binding, namespace `default`, instance `screener-search` (`wrangler.jsonc`, #1169); AiSearchAgent primary path |
| Storage & data | Workers Analytics Engine | used | OBSERVABILITY dataset in `wrangler.jsonc` |
| Storage & data | Basin (Basin Catalog, Basin Pipelines, Basin SQL) | used | Analytics lake: `src/data/basinLakeAdapter.ts` (BasinLakeAdapter, HTTP ingest to Basin Pipelines), `src/data/createAnalyticsLakePorts.ts` (env→adapter seam), `src/config/analyticsLakeConfig.ts` (`ANALYTICS_LAKE_MODE`, default `off`, fail-closed), `src/data/createFeedDatasetPorts.ts` (`withLakeArchive` aspect on FeedDatasetStore); runbook `docs/operations/analytics-lake-basin.md` (catalog `cfagent-analytics`, pipelines streams/sinks, Basin SQL queries); #5814/#5816. No wrangler binding — HTTP ingest via env endpoint/token; the mode is env-gated, default `off`, so live enablement is deployment config |
| Storage & data | Artifacts | not used | No binding; no artifact-store code path |
| Storage & data | Cache Reserve | not used | No configuration; no cache-reserve binding |
| Storage & data | Logs (Workers Logs / Log Explorer) | used | `observability.logs.invocation_logs` enabled, head_sampling_rate 1, persist true in `wrangler.jsonc` (#257/#4131); no external destinations — no OTel destination exists in the dashboard |
| Storage & data | GraphQL Analytics API | not used | No code path queries it |
| AI | Workers AI | used | `ai: { binding: "AI" }` in `wrangler.jsonc`; model calls via `createWorkersAI({ binding: env.AI })` (`src/agents/model.ts`) |
| AI | AI Gateway | not used | Integration code exists (#1741: `src/gateway/cfGatewayExecutor.ts`, `getGatewayOptions`) but is NOT activated: no AI_GATEWAY_ID set (`src/agents/registry.ts:1187`); model calls go direct to Workers AI |
| AI | AI controls | not used | No MCP-centralization configuration |
| AI | AI Crawl Control | not used | No configuration; crawler control is not wired |
| AI | Web Search API | not used | No binding; web grounding is via the AI Search namespace, not the Web Search API |
| Networking | DNS | used | Custom domain `agent.openaimp.com` (`wrangler.jsonc` routes, custom_domain: true) resolves through Cloudflare DNS |
| Networking | DNS Firewall | not used | No configuration |
| Networking | Internal DNS | not used | No private DNS |
| Networking | Argo Smart Routing | not used | No argo configuration in `wrangler.jsonc` |
| Networking | Load Balancing | not used | Single Worker behind one custom-domain route; no load-balancer configuration |
| Networking | Spectrum | not used | No TCP/UDP proxying; the Worker is HTTP-only |
| Networking | Magic Transit | not used | No on-premise network to protect |
| Networking | Network Interconnect | not used | No private interconnect |
| Networking | Cloudflare Tunnel | not used | The Worker IS the origin; no tunnel |
| Networking | Cloudflare WAN | not used | No WAN replacement; no branch connectivity |
| Networking | BYOIP | not used | No customer-owned IPs |
| Networking | China Network | not used | No China-network configuration |
| Networking | Health Checks | not used | No health-check monitors configured; liveness is the in-app hourly heartbeat watchdog cron |
| Networking | MoQ | not used | No live-media protocol use |
| Networking | Realtime (Realtime SFU, RealtimeKit, TURN Service) | not used | Real-time market quotes go over a TickerAgent DO WebSocket, not Realtime SFU |
| Networking | Web3 | not used | No Web3 gateway use; x402 payments are in-app (cfpay), not via the Web3 product |
| Networking | Time Services | not used | No NTP/NTS/Roughtime use |
| Networking | Randomness Beacon | not used | No drand use |
| Networking | Privacy Pass | not used | No Privacy Pass tokens |
| Networking | Privacy Proxy | not used | No MASQUE forward proxy |
| Networking | OHTTP Relay | not used | No Oblivious HTTP relay |
| Networking | Public to private | not used | No public-hostname-to-private-origin proxying |
| Security | WAF | not used | No WAF rules in the repo; dashboard-side rules (if any) are not visible from `wrangler.jsonc`/code and are not counted as platform use |
| Security | DDoS Protection | used | Inherited default-on mitigation for the proxied custom domain (`wrangler.jsonc` routes): unmetered DDoS mitigation applies automatically to proxied traffic; no rules configured in the repo |
| Security | Bots | not used | No bot-management configuration in the repo |
| Security | Challenges | not used | No challenge configuration |
| Security | Turnstile | not used | No Turnstile site key or widget in code |
| Security | Rate limiting | not used | No rate-limit rules in the repo; in-app caps (e.g. the screener fan-out guard) are code, not the Rate Limiting product |
| Security | API Shield | not used | No API Shield configuration |
| Security | SSL/TLS | used | Custom domain `agent.openaimp.com` terminates TLS at Cloudflare's edge (`wrangler.jsonc` routes) |
| Security | Keyless SSL | not used | No keyless configuration |
| Security | Geo Key Manager | not used | No geo key configuration |
| Security | Leaked credentials detection | not used | No configuration |
| Security | Fraud Detection | not used | No configuration |
| Security | Client-side security | not used | No configuration |
| Security | Security Center | not used | No Security Center configuration in the repo |
| Security | Cloud Workload Security | not used | No cloud-API proxy policies |
| Security | CASB | not used | No SaaS scanning |
| Security | Data Loss Prevention | not used | No DLP policies |
| Security | DMARC Management | not used | No DMARC configuration in the repo |
| Security | Email security | not used | Inbound email protection is not configured; outbound mail uses Email Sending (see Email Service) |
| Security | Rules / Ruleset Engine | not used | No rules in `wrangler.jsonc`; request routing is in Worker code (`src/server.ts`, SupraVia) |
| Security | Smart Shield | not used | No configuration |
| Security | Waiting Room | not used | No waiting-room configuration |
| Security | Zaraz | not used | No third-party tag manager; no Zaraz configuration |
| Security | Google tag gateway for advertisers | not used | No tag-gateway configuration |
| Security | Key Transparency Auditor | not used | No E2EE key-transparency use |
| Security | Data Localization Suite | not used | No data-localization configuration |
| Zero Trust / SASE | Access (Zero Trust Access / ZTA) | not used | Sign-in is in-app GitHub/Google OAuth (IAAA), not Cloudflare Access; no Access policies in the repo |
| Zero Trust / SASE | Gateway (Zero Trust Gateway) | not used | No Gateway DNS/Network/HTTP policies |
| Zero Trust / SASE | Cloudflare One | not used | No Zero Trust deployment; the platform is a public Worker, not a Cloudflare One tenant |
| Zero Trust / SASE | SASE | not used | SASE is the architecture name for the Cloudflare One suite (Access + Gateway + Tunnel + WAN + Network Firewall); no component is in use (see those rows) |
| Zero Trust / SASE | Cloudflare One Client (WARP) | not used | No managed devices |
| Zero Trust / SASE | Cloudflare Tunnel for SASE | not used | No private-network tunnels |
| Zero Trust / SASE | Cloudflare Network Firewall | not used | No firewall-as-a-service policies |
| Zero Trust / SASE | Posture checks | not used | No device-posture requirements |
| Zero Trust / SASE | Digital Experience Monitoring | not used | No DEX monitors |
| Zero Trust / SASE | Cloudflare One Appliance | not used | No branch-site appliance |
| Zero Trust / SASE | Cloudflare Mesh | not used | No mesh networking |
| Observability | Analytics (dashboard) | not used | No dashboard-analytics configuration in the repo; platform telemetry goes to Workers Analytics Engine + Workers Logs (see those rows) |
| Observability | Cloudflare Observability | not used | Not a separate integration: the platform's observability is Workers Logs + Analytics Engine; no OTel destination exists in the dashboard (`wrangler.jsonc` comment, #257) |
| Observability | Cloudflare Web Analytics | not used | No analytics beacon in the client |
| Observability | Notifications | not used | No Cloudflare notification policies in the repo; user-facing notifications are lifecycle emails via Email Sending |
| Observability | Radar | not used | No Radar use; internet-usage investigation is not a platform path |
| Observability | Network visibility & diagnostics (Network, Network Error Logging, Network Flow, Network Quality, Network visibility) | not used | No packet captures, flow logs, or network-quality monitors configured |
| Media | Cloudflare Images | not used | No Images binding; images are served from R2/dist via ASSETS |
| Media | Stream | not used | No Stream binding; no video delivery |
| Media | Browser Rendering | used | `browser: { binding: "BROWSER" }` (`wrangler.jsonc`, #2253); `src/services/browserAgent.ts` reads env.BROWSER |
| Media | Browser Isolation | not used | No Browser Isolation use; distinct from the Browser Rendering binding |
| Media | Browser Run | not used | No Browser Run use; headless browsing is via the Browser Rendering binding |
| Email | Email Service (Email Sending) | used | `send_email: [{ name: "EMAIL" }]` in `wrangler.jsonc`; `src/services/cloudflareEmailSender.ts` calls env.EMAIL.send; account-side provisioning is the owner step (`wrangler.jsonc` comment) |
| Developer / platform | Workers for Platforms | not used | The Worker serves one tenant's app, not customer-deployed code |
| Developer / platform | Cloudflare for Platforms | not used | No multi-tenant platform built on Cloudflare as infrastructure |
| Developer / platform | Cloudflare for SaaS | not used | No customer-domain extension |
| Developer / platform | Flagship | not used | No edge feature flags; flags are config/D1 |
| Developer / platform | Secrets Store | not used | Secrets are via `wrangler secret put` + CI sync-secrets (Stripe keys), not the Secrets Store product. The §3.3 "Secret bindings" mapping key refers to Workers secrets, not this product |
| Developer / platform | Workers VPC | not used | No VPC connections |
| Developer / platform | Monetization Gateway | not used | Metering is in-app (x402/cfpay, price catalogue); no Monetization Gateway policies |
| Developer / platform | Cloudflare Wallets | not used | No wallet handles; payments use Stripe/x402 in-app |
| Other | Registrar | unverified | Domain registration is not visible from the repo (`wrangler.jsonc` proves the DNS route + TLS, not where the domain is registered) |
| Other | Speed (optimization) | not used | No speed-optimization configuration in the repo |
| Other | Cache | not used | No cache rules configured in the repo; static assets are served via the ASSETS binding. Default edge behavior for the custom domain is not counted as a Cache-product integration |
| Other | Automatic Platform Optimization | not used | WordPress-only; not applicable |
| Other | 1.1.1.1 | not used | Public DNS resolver for consumers; not a deployable platform primitive |

Judgment calls in this inventory: DNS, SSL/TLS, and DDoS Protection count as used via the custom-domain route (the platform's front door depends on them), while WAF and Cache count as not used because they need configured rules and none exist in the repo. Dashboard-side configuration is not visible from this seat and is not counted either way; the owner can correct any entry from the dashboard.

### 3.4 ADD alignment and divergences

Alignment with [`ADD.md`](../architecture/enterprise/ADD.md) is explicit:

- **Execution invariant (ADD §7 preamble): aligned.** SupraFlo is the one logical
  executor for durable jobs; SupraTik decides when to dispatch; SupraQue carries
  event signals; neither executes jobs. SupraExe performs broker-order side
  effects as an authorized step within a SupraFlo run, not as a second engine.
- **ADD §7.2 crosswalk: aligned for the fifteen pre-#7013 capabilities'
  Cloudflare placement**, with the divergences in §3.4. ADD §7.2 is a
  capability-to-runtime/owner crosswalk, not independent runtime verification.
- **ADD §7.3 ownership map: aligned as proposed ownership, not approved
  delegation.** New #7013 capabilities follow the nearest ADD platform boundary
  (CTO shared runtime for SupraVia/SupraWay/SupraReg/SupraSet mechanics, CDO data
  boundary for SupraRec records, COO/CTO operations for SupraPay payment
  operations, CISO boundary for SupraWho trust carriage), but ADD §7.3 does not
  yet name them.

Divergences flagged by name, not silently adopted:

1. **Capability count:** ADD §7.2 follows the fifteen-name map. This record now
   names twenty-nine capabilities. ADD §7.2/§7.3 need a follow-up crosswalk
   update; this PR does not rewrite ADD.
2. **Ledger ownership:** ADD §7.2 assigns D1 run-ledger wording to SupraFlo and
   ledger/audit/lineage to SupraLin. #7013 splits ledger ownership to SupraRec;
   SupraFlo writes records and SupraLin traces over them. ADD wording is
   pre-split and must not be read as current ledger ownership.
3. **SupraLin records wording:** ADD §7.4 says SupraLin observes/records all.
   Current boundary: SupraRec records; SupraLin observes/traces/audits over
   SupraRec records.
4. **Independent deployability:** ADD §7.2 records SupraExp standalone UX Worker
   as in progress and the single-Worker ASSETS shape today. The platform
   requirement in §1.1 is therefore a target/boundary rule, not a claim that every
   capability is independently deployed today.
5. **SupraBox meaning:** ADD §7.2 records SupraBox as research. This record
   corrects SupraBox to sandboxing (isolated compute); research is SupraRes.
   ADD's research wording for SupraBox is pre-correction.

## 4. Supports today

| Capability | Status | Caveat |
|---|---|---|
| SupraFlo | Available | Feed jobs run on workflow residency since #4171 (PR #6702) |
| SupraTik | Available | — |
| SupraQue | Partial | Queues carry stage events/delivery; event-driven execution paths are not the production norm |
| SupraTap | Partial | Providers/feeds/universes live; point-in-time feature store incomplete |
| SupraBox | Partial | SandboxAgent DO binding + `run_sandbox_command` door exist; isolated sandbox compute is not a production path for research/evaluation runs |
| SupraSim | Partial | Strategy evaluation exists; tick-level replay not available |
| SupraKno | Partial | Reports + search live; unified knowledge graph incomplete |
| SupraAud | Partial | Evaluation exists; continuous alpha-decay auditing incomplete |
| SupraSyn | Not available | No controlled tool/code synthesis capability |
| SupraExe | Partial | Broker execution exists (paper-first); institutional routing algorithms incomplete |
| SupraCap | Partial | Position sizing exists; dynamic multi-strategy allocation incomplete |
| SupraPre | Partial | Guards exist; full deterministic risk engine incomplete |
| SupraRec | Partial | Checkpoint/stamping/stage-view contracts landed (#6763/#6762/#6760); `mas_async_jobs` second-ledger retirement (#5769), ledger malformation (#6276), and one-store/read-seam decision (#5852) remain open |
| SupraSet | Partial | Pipeline-policy resolver/settings UX landed; zero-config-in-code consolidation is #6899 (open), with #6755/#6756/#6757 open |
| SupraReg | Partial | Job catalogue/specs/vocabulary/capability/step registries exist; #5880, #6897, #3959, #6448/#6683 remain open |
| SupraPub | Partial | Manual delivery resolution, deliver stage/dataset, and deliver→store evidence landed (#6761/#6895); per-stage delivery notifications are #6896 (open) |
| SupraWho | Partial | ExecutionContext contract/universal fields landed in code; #1078 enforcement staging, #6998 consolidation, and #6739 carrier threading remain open |
| SupraPay | Partial | Price gate, payments ledger/BudgetGuard derivation, paid submission, receipts, and saga facts exist; #2041, #3554, and #3555 remain open |
| SupraVia | Partial | Worker fail-closed API terminus and #6914/#6920/#6921 explicit routes landed; #6924 route gaps remain open |
| SupraWay | Partial | Deterministic/non-deterministic door modes, dispatch/residency/exec-mode mechanisms exist; #6844, #6910, #3554/#3555, #6998, #6899, and #6897 remain open for broader ways |
| SupraLin | Partial | Audit/OTel/trace over SupraRec records exist; end-to-end lineage incomplete |
| SupraSec | Partial | SecurityHub/IAAA live; threat detection and containment incomplete |
| SupraExp | Partial | The UX platform exists (GUI, Chat, Voice, Notifications); standalone deployment is #6946, in progress — UX still deploys as part of the single Worker |
| SupraSku | Partial | Product master live (23 products: 21 live, 1 door-only, 1 governance-only, #7019); title validation against the master in flight; no runtime registry surface — master is docs data edited by PR |
| SupraRes | Partial | Stock/options screens, OODA, opportunity hunt, goal screen, and discovery run on R2 (A3, #6798); Wikipedia index lists hydrate via the feed job; Russell (holdings) hydration waits on the holdings fetcher (in flight); Assets Hub renders as a screeners-hub view in TradeHub |
| SupraRev | Partial | Revenue Analytics tab live (ad yield, external ads, revenue summary); reporting-only — it does not collect payment or decide allocation |
| SupraSoc | Partial | Referral trial-extension model live (#6141); social pipeline and posting panel exist; daily-social-post goal paused (`enabled: false`); social rewards program #3476 open |
| SupraSub | Partial | Billing tab, servicing panel, and D1-backed billing policy live; subscription checkout routes exist but fail closed until the operator maps a Stripe price id (seed `stripePriceByPlan` is `{}`); owner live steps for Test-Subs checkout open (#2405 line 6) |
| SupraMkt | Partial | Marketing Hub live; ads route retired (#4682) and redirected; sponsored surface is affiliate/ad-unit cards (#6976); no campaign-management surface |

## 5. SupraFlo execution model (summary)

The full capability account is [`supraflo.md`](supraflo.md); the engine account is
[`../architecture/agentic/j-stack-workflow-engine.md`](../architecture/agentic/j-stack-workflow-engine.md).
This is the naming-level summary.

- **j-stack core:** `JobPipelineControl` (engine) + stage runner + journal ports +
  aspects (retry; observability hooks). The engine reads a job definition, walks its
  nodes, looks each node kind up in the step registry, and invokes the handler. It
  owns execution semantics; nothing else does.
- **Residency** is where a run executes: host + driver + journal + stores. Three
  implemented mappings:
  - **R1 sync-host:** ScheduledAgent Durable Object, sync driver, identity journal, D1 stores.
  - **R2 workflow:** JobPipelineWorkflow, workflow-shard driver, workflow step
    journal over `step.do`, D1 stores. (`ScreenerScreenWorkflow` retired, #6836.)
  - **R3 in-memory:** in-memory adapter host, sync driver, identity journal,
    in-memory stores; tests only.
- **Lifecycle** is engine-owned on every residency: run, pause, resume, cancel,
  retry, replay, rerun, restart, stop, settle. Resume continues the same run from
  its checkpoint under the pinned definition version; retry starts a new run;
  replay reproduces a past run/stage under its recorded version; restart/rewind is a
  platform rewind of a live workflow-stamped run (R1 refuses by name).
- **Directive (owner, 2026-11-27):** build residency for one host first — the
  workflow runtime (R2) — fully end-to-end to parity (definition, dispatch,
  execution, journal/checkpoints, lifecycle controls, SupraRec records/ledger,
  observability, UX/API/MCP surfaces, live proof). R1/DO is low priority; no capability counts as
  done on R1 evidence.
- Jobs are not ACID transactions: at-least-once steps with claims/idempotency and
  compensation. Jobs are definable as data through the catalog/definition store (one
  definition path); workflow classes and step handlers remain code.

### 5.1 Competitor-parity priorities (W1–W10, workflow-runtime first)

1. W1 determinism enforcement (#5280)
2. W2 version pinning (#5278)
3. W3 exactly-once edge (#5586)
4. W4 signals/queries (#5279)
5. W5 platform sleep/retry/rollback adoption (#5782/#5958)
6. W6 observability on every host (#5489)
7. W7 journal-as-spec (#3220/#4808)
8. W8 portability (#5277)
9. W9 UX control parity
10. W10 async-job convergence (#5769)

Each item's done test is end-to-end on R2 under the directive above.

## 6. Diagrams index

The execution-model report carries seven diagrams (indexed here; the durable
capability and sequence views live in [`supraflo.md`](supraflo.md) §1–§2 and §8):

1. Component diagram — execution-model layers and components.
2. Nesting diagram — platform ⊃ workflow/agent ⊃ host ⊃ engine ⊃ runner, residency as bracket.
3. BPMN 2.0 process diagram — SupraHub (SupraLab) pool, SupraFlo/j-stack.
4. UML sequence diagram — door → host → workflow → engine → step.
5. SupraFlo capability diagram — Orchestration Core trio inside the SupraHub frame.
6. Orchestration Core relationship diagram — SupraTik/SupraQue/SupraFlo directed edges.
7. SupraHub capability map — the pre-#7013 fifteen-capability snapshot by layer with supports-today status.

Only diagram 7 included all fifteen pre-#7013 capabilities; the current twenty-nine-capability map is §2–§4 above. Diagrams 5–6 show the
Orchestration Core trio; diagram 3 names SupraHub/SupraLab/SupraFlo; diagrams 1, 2,
and 4 carry no Supra capability names.
