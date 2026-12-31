# SupraLab / SupraHub Architecture

**Status:** Architecture record, 2026-11-27. Issue: #6704. Updated 2026-11-30 (#6947):
SupraExp named as the fifteenth capability. Updated 2026-12-01 (#7013):
SupraRec, SupraSet, SupraReg, and SupraPub named as the one-ledger,
one-configuration, one-registry, and one-delivery/publishing capabilities;
SupraWho, SupraPay, SupraVia, and SupraWay named as the one execution-context
carrier, one payments path, one ingress discipline, and ways-of-working
catalogue, with a capability × W matrix added.
Updated 2026-12-03 (#7107): SupraRes, SupraSoc, SupraSub, SupraRev, and
SupraMkt seated in the map — §1 to twenty-eight names, §2 definitions
table to twenty-nine rows. SupraSku's §1 seat remains open.
Updated 2026-12-03 (#7107): SupraSku seated in §1, the residency table,
and the §4 availability table — §1 to thirty names (29 ownable
capabilities + the SupraWay catalogue, which is not a capability); the §1
seat flagged open in the previous update is now closed.
Verified 2026-12-03 (#7152): §1 holds 30 names under SupraHub (29 ownable
capabilities + the SupraWay catalogue); §2, §4, the Capability × W matrix,
and the Cloudflare-stack mapping each hold 30 rows on the same 30 names;
SupraDoc is seated in all of them (TekHub, the 29th ownable capability).
Updated 2026-12-17 (owner ruling): hub reallocation — SupraAud/SupraIVV
SecHub → GRCHub, SupraDoc/SupraPub TekHub → OpsHub (TekHub keeps runtime
stewardship); allocation is stated in [`suprahub.md`](suprahub.md) §1/§3
and each hub's own document, not restated in capability documents.
**Owner direction 2026-11-30 (#6947):** name the UX capability **SupraExp** — the UX
platform, agentic, independently deployable, highly cohesive, loosely coupled,
composable — and make it prominent in this record. Its account lives in
[`supraexp.md`](supraexp.md).
**Docs home:** `docs/supra/` is the home for Supra capability docs going forward
(moved here from `docs/architecture/enterprise/` and `docs/operations/` by #6947);
the agentic engine accounts stay in `docs/architecture/domains/agentic/` as linked neighbours.
**Governing neighbours (linked, never duplicated):** the IROS target system and its
technology needs live in [`agentic-IROS.md`](../architecture/enterprise/agentic-IROS.md); the execution engine
account lives in [`../architecture/agentic/j-stack-workflow-engine.md`](../architecture/domains/agentic/j-stack-workflow-engine.md);
the one-engine job doctrine lives in [`../architecture/agentic/job-system.md`](../architecture/domains/agentic/job-system.md).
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
    ├── SupraBox   — research and hypothesis work
    ├── SupraSim   — strategy evaluation and simulation
    ├── SupraRes   — screening and research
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
    ├── SupraDoc   — one report-generation capability: parameterized engine
    ├── SupraWho   — one execution-context carrier
    ├── SupraPay   — one payments path
    ├── SupraSub   — billing servicing
    ├── SupraVia   — one ingress discipline: gates and gateway
    ├── SupraWay   — ways of working: operating-pattern catalogue
    ├── SupraLin   — lineage, observability, audit trace over SupraRec records
    ├── SupraSec   — security and trust
    ├── SupraExp   — experience (the UX platform)
    ├── SupraSoc   — referrals and social
    ├── SupraSku   — products as managed items: product master, product codes
    ├── SupraMkt   — marketing
    └── SupraRev   — revenue reporting
```

- **SupraLab** is the company. **SupraHub** is its platform — the boundary containing
  the thirty names above (29 ownable capabilities + the SupraWay pattern
  catalogue, which is not a capability). SupraHub is not a thirty-first capability and not an
  executor.
- **SupraFlo** is the entire workflow capability: the j-stack core plus the
  residency/host/platform composition around it. **j-stack** names only the core
  inside SupraFlo (`JobPipelineControl` engine + stage runner + journal ports +
  aspects). The whole workflow capability is never called j-stack.
- These thirty names are canonical. Alias variants (SupraHypo, SupraMem, SupraEval,
  SupraForge, SupraExec, SupraAlloc, SupraGuard, SupraTrace) are not used.

### Governing rule — full-stack, platform-wide, once

Every SupraStack capability change is **full-stack and platform-wide by default**:
defined once, implemented once and only once, and reused without duplication across
UX/API/MCP, application services, data/storage, workflows, observability, security,
and operations surfaces it touches. A change that names a capability boundary must
state the one definition, the one implementation, the reused surfaces, and the
full-stack coverage it affects. A local copy, parallel implementation, second
registry/config/ledger/gateway/context/payment/delivery path, or surface-specific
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
| SupraFlo | Orchestration Core | Durable, controllable execution of every job family as data: define once, run in a chosen residency, pause/resume/cancel/retry/replay with one ledger | Execution semantics, lifecycle controls; writes run/stage records under SupraRec's contract | Does not decide when work fires (SupraTik), carry signals between systems (SupraQue), own the ledger contract (SupraRec), or publish outputs (SupraPub) |
| SupraTik | Orchestration Core | Temporal scheduling: cron triggers, schedule ticks, cadence | When work starts | A dispatcher/gateway; executes nothing |
| SupraQue | Orchestration Core | Event-driven transport: queues, events, DLQs | Work signals in flight: triggers, stage events, delivery | Carries signals, not execution |
| SupraTap | Data & Features | Market-data ingestion and normalization: providers, feeds, universes/index lists, feature inputs | Provider data and its stored copies | Does not evaluate strategies |
| SupraBox | Research & R&D | Research and hypothesis work: reading, factor/strategy formulation, iteration | Research artifacts and hypotheses | Isolated sandbox compute is not available today |
| SupraSim | Research & R&D | Strategy evaluation and simulation before capital is risked | Evaluation results | Tick-level market replay is not available today |
| SupraRes | Research & R&D | Screening and research: every screen that selects symbols from a universe, every hypothesis and research artifact, and every discovery run that turns data into a candidate (see [`suprares.md`](suprares.md)) | Screen definitions, universes as data, research artifacts, discovery runs | Defines what a screen looks for; does not execute jobs (SupraFlo), decide when they fire (SupraTik), evaluate strategies (SupraSim), or judge live performance (SupraAud) |
| SupraKno | RSI & Evolution | Institutional memory: reports, search, stored knowledge | The searchable record | Does not judge performance (SupraAud) |
| SupraAud | RSI & Evolution | Performance evaluation and alpha-decay auditing: live vs simulated, drift detection | Audit verdicts | Does not allocate capital (SupraCap) |
| SupraSyn | RSI & Evolution | Tool and code synthesis: agents writing, testing, registering new tools/parsers/indicators | Synthesized tools | Not available as a controlled capability today |
| SupraExe | Live Execution | Broker order execution | Orders and fills | Does not size positions (SupraCap) or set risk limits (SupraPre) |
| SupraCap | Live Execution | Capital and position allocation across strategies | Allocation decisions | Does not place orders |
| SupraPre | Safety & Audit | Deterministic pre-execution and real-time risk: limits, circuit breakers, kill switches | Risk refusals, by name | Guards refuse only on safety invariants; it is not a policy engine for trading decisions |
| SupraRec | Safety & Audit | One ledger: the run-record and stage-record contract, D1 checkpoint/run/stage home, D1→R2 linkage, run-detail stamping, ledger malformation rules (see [`suprarec.md`](suprarec.md)) | The single run ledger contract and its record validity rules | Records evidence; does not execute (SupraFlo), publish outputs (SupraPub), or judge performance (SupraAud) |
| SupraSet | Platform Core | One configuration: canonical configurable values, one resolution path, settings > env > default where that resolver applies, UX-manageable settings, zero-config-in-code end state (see [`supraset.md`](supraset.md)) | Configuration definitions, resolution, validation, operator settings | Resolves values; does not register identities (SupraReg), execute (SupraFlo), or keep run evidence (SupraRec) |
| SupraReg | Platform Core | One registry discipline: job catalogue/definition specs, capability registry, vocabulary/picker registry, step registry identities (see [`suprareg.md`](suprareg.md)) | Registered identities, validating readers, canonical selection resolution | Proves what exists and what it is called; does not execute, configure values, or render pickers as a second list |
| SupraPub | Orchestration Core | One delivery/publishing path for run outputs: Slack/email/webhook/store-backed channel outcomes, deliver→store evidence, named skip reasons (see [`suprapub.md`](suprapub.md)) | Publication resolution, per-channel outcomes, duplicate suppression, delivery evidence | Publishes run outputs; does not render/gather UX (SupraExp), carry in-flight signals as its record (SupraQue), or own the ledger home (SupraRec) |
| SupraDoc | Orchestration Core | One report-generation capability: a parameterized engine producing reports in different formats (UX, chat, PDF, CSV, JSON) and different types (screener, options, research, opportunity-hunt, goal-screen, discovery) from persisted stage outputs + configuration, deterministically (see [`supradoc.md`](supradoc.md)) | Generate stage, format/content renderers, canonical writer, fetch, serve/verify seam | Generates reports; does not deliver (SupraPub), remember (SupraKno), render UX (SupraExp), or judge (SupraAud) |
| SupraWho | Platform Core | One execution-context carrier: validated actor/initiator/tenant/workspace/task/run/trace/dispatch/exec-mode context carried through gateway, jobs, agents, tools, and ledger writes (see [`suprawho.md`](suprawho.md)) | The validated ExecutionContext carrier and narrowing/revalidation contract | Carries identity/scope; does not decide trust policy (SupraSec), execute (SupraFlo), resolve config values (SupraSet), or keep run records (SupraRec) |
| SupraPay | Live Execution | One payments path: approved-price gate, budget/coverage/payment proof, receipts, compensation, and saga payment leg (see [`suprapay.md`](suprapay.md)) | Payment gating, proof, receipt, and reconciliation outcomes | Charges/covers priced actions; does not execute broker orders (SupraExe), size allocation (SupraCap), set trading-risk limits (SupraPre), or approve prices |
| SupraSub | Live Execution | Billing servicing: subscriptions, invoices, and refunds as a commercial surface — what a subscriber owes and what a refund returns; it does not collect the money (see [`suprasub.md`](suprasub.md)) | Subscription/plan bindings, billing policy, refund policy decisions | Services the commercial relationship; does not move money (SupraPay), approve prices, or allocate capital (SupraCap) |
| SupraVia | Platform Core | One ingress discipline: explicit Worker routes, mesh gateway, chat/MCP/API gateway, schedule/event gateway, fail-closed unmatched API paths (see [`supravia.md`](supravia.md)) | Entry gates, route explicitness, caller resolution at ingress, origin naming | Admits and dispatches; does not execute (SupraFlo), carry identity policy (SupraWho/SupraSec), decide cadence (SupraTik), or carry in-flight signals as its record (SupraQue) |
| SupraWay | Platform Core | Ways of working in SupraHub: named operating patterns combining SupraStack capabilities — determinism, dispatch, residency, exec-mode, attendance, agent-backed/HITL, paid/saga variations (see [`supraway.md`](supraway.md)) | The operating-pattern catalogue and validity rule for claimed ways | Catalogues How; does not execute the chosen way (SupraFlo), register selections (SupraReg), resolve values (SupraSet), or record evidence (SupraRec) |
| SupraLin | Safety & Audit | Lineage, observability, audit trace over SupraRec records | The trace from decision to record | Observes and traces; never executes and does not own the run ledger (SupraRec) |
| SupraSec | Safety & Audit | Security and trust: identity, access, membership, policy enforcement, threat detection | Identity, membership, policy state, access control | Guards the platform; security findings cannot be overruled by an agent seeking release (hubs/README.md §2, CISO) |
| SupraExp | Experience | The UX platform: the human-facing surface of SupraHub — GUI, Chat, Voice, Notifications — composed from one shell, one primitive set, one token system, under one control plane (see [`supraexp.md`](supraexp.md)) | Products (compositions), channels, the agentic UX surface, the approvals queue as human-in-the-loop | Renders and gathers; executes nothing (SupraFlo), decides nothing about when work fires (SupraTik) or allocation (SupraCap); risk refusals are SupraPre's, shown by name, never overridden |
| SupraSoc | Experience | Growth through people: the referral program and the social pipeline — referrals earn trial extensions; the social pipeline publishes the daily social post and carries the rewards program (see [`suprasoc.md`](suprasoc.md)) | Referral rules, reward accounting, social pipeline | Owns the program and its pipeline; does not execute jobs (SupraFlo), publish run outputs (SupraPub), or render UX (SupraExp) |
| SupraSku | Product Management | Products as managed items: product master, product codes, lifecycle (propose/build/optimize/retire), product↔capability mapping (see [`suprasku.md`](suprasku.md), [`product-master.md`](product-master.md)) | The product master and product codes | Executes nothing; answers what products exist and which capabilities each exercises |
| SupraMkt | Product Management | Marketing: the demand side of the platform — ads, the curated partner marketplace, developer sponsorships, and the deal feed (see [`supramkt.md`](supramkt.md)) | Marketing content, listings, demand | Brings the audience; does not define products (SupraSku), publish run outputs (SupraPub), or collect payment (SupraPay) |
| SupraRev | Product Management | Revenue reporting: what the platform earned, from which channels, in which amounts — ad network yield, CPM/CPC metrics, external ads, and the revenue summary (see [`suprarev.md`](suprarev.md)) | Revenue reports and their source records | Reports revenue; does not collect it (SupraPay), allocate it (SupraCap), or judge whether it is good (SupraAud) |

## 3. Relationship matrix

| Question | SupraFlo | SupraTik | SupraQue | Others |
|---|---|---|---|---|
| Who triggers work? | Accepts dispatch | Fires schedules into SupraFlo | Delivers event triggers into SupraFlo | SupraBox/SupraSim request runs through SupraFlo; SupraExp requests runs through SupraFlo |
| Who executes? | Yes — the only executor | No | No | No other capability executes jobs |
| Who records? | Writes run/stage records under SupraRec's contract | Schedule state | In-flight messages, DLQs | SupraRec owns the run ledger, checkpoints, D1→R2 linkage, stamping, and malformation rules; SupraKno stores reports/knowledge; SupraLin traces lineage over SupraRec records |
| Who configures? | Consumes resolved policy | Consumes cadence configuration | Consumes event/queue configuration where registered | SupraSet resolves canonical values (settings > env > default where that resolver applies); SupraExp renders settings surfaces over SupraSet's key lists |
| Who registers? | Executes registered definitions/steps | Fires registered jobs | Carries registered event identities where selectable | SupraReg owns job catalogue/definition specs, capability registry, vocabulary/picker registry, and step identities; SupraExp renders pickers from SupraReg readers |
| Who publishes? | Runs the deliver stage | May fire a deliver job | May carry delivery triggers/signals | SupraPub owns run-output publication outcomes and named skips; SupraRec records the evidence; SupraExp renders delivery state and gathers UX |
| Who admits work? | Accepts dispatch after ingress | Schedule gateway firing | Event gateway delivery | SupraVia owns explicit routes/mesh/chat/MCP/API/schedule/event gates and origin naming; SupraWho carries caller context inward |
| Who carries identity? | Executes under context | Fires under schedule context where recorded | Carries context references on signals where present | SupraWho owns the validated ExecutionContext carrier; SupraSec owns trust policy/PDP decision |
| Who pays? | Runs paid workflows/stages | May fire paid schedules | May carry payment events | SupraPay owns price/budget/proof/receipt/compensation outcomes; SupraExe still executes broker orders |
| Who defines the way? | Executes the chosen way | Supplies time variation | Supplies signal variation | SupraWay catalogues operating patterns; SupraReg registers selections, SupraSet resolves values, SupraRec records the way that ran |
| Who observes? | Emits stage events | — | Carries stage events | SupraLin observes/traces over SupraRec records; SupraAud judges performance; SupraExp renders lineage and verdicts for the human |
| Who decides when? | No | Yes (cadence) | On event arrival | SupraCap decides allocation timing within its mandate |
| What does failure look like? | Named run failure in the ledger | Missed/late tick, visible in schedule state | DLQ entry, named | SupraPre refusal by name; never silent |
| What products exist, and which capabilities does each exercise? | — | — | — | SupraSku (product master, [`product-master.md`](product-master.md)) |

### Directed edges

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
- SupraTap → SupraBox / SupraSim → SupraAud → SupraCap → SupraExe
- SupraPre gates SupraExe (pre-execution and real-time risk)
- SupraLin traces/observes over SupraRec records
- SupraSec guards every capability above (identity, access, policy enforcement)
- SupraExp → renders → every capability's surfaces (the human sees each capability through SupraExp)
- SupraExp → commands/queries (REST sync) and state subscriptions (WebSocket async) → SupraHub
- SupraFlo → run/job state (W9 UX control parity) → SupraExp
- SupraQue → events → SupraExp; SupraExp → subscriptions → SupraQue
- SupraPub → delivery state → SupraExp (rendered/gathered UX; SupraPub owns the publication outcome)
- SupraKno → reports/search → SupraExp; SupraAud → verdicts → SupraExp; SupraLin → lineage/observability → SupraExp
- SupraPre → risk refusals, by name → SupraExp (shown, never overridden)
- SupraSec → identity/access → SupraExp (sign-in gates every surface)
- SupraSku → product master/codes → every capability (what products exist, which capabilities each exercises)

Non-edges: SupraTik never executes; SupraQue never executes; SupraExp never executes. Scheduling and queues
are gateway/carriers into SupraFlo, not alternative executors; the UX renders and gathers, it is not an executor.
SupraSet resolves values but does not register identities; SupraReg registers identities but does not resolve
tunable values; SupraRec owns the ledger contract but does not execute or publish; SupraPub publishes run outputs
but does not render/gather the UX. SupraVia admits work but does not execute it; SupraWho carries context but
does not decide trust policy; SupraPay gates payment but does not execute broker orders; SupraWay catalogues
operating patterns but does not run them.

### Capability × W matrix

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
| SupraBox | Why; What; How | Legitimate | Research pattern spans hypothesis, artifact, and method; execution delegates to SupraFlo/SupraSim |
| SupraSim | How well; How much (simulated outcome); How | Legitimate | Evaluator spans simulated quality and outcome; live judgment is SupraAud's |
| SupraRes | What; Which (screen definition) | Legitimate | Defines what a screen looks for and which universe it scans; registered screen/universe identities are SupraReg's, execution is SupraFlo's |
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
| SupraDoc | What (report); Which (format/type); Whence (persisted stage outputs) | Legitimate | Generator spans type + format from one engine |
| SupraWho | Who; By whom; Whom; Whose | Legitimate | Carrier spans actor/initiator/beneficiary/scope by design |
| SupraPay | How much; Whether; Whom; Whither | Legitimate | Money path spans amount, authorization, attribution, and rail; price approval and trading risk stay outside |
| SupraSub | What; Which (plan/price binding); How much (amounts owed) | Legitimate | Servicing spans subscription content, plan binding, and amounts owed; money movement is SupraPay's, price approval is the operator catalogue's |
| SupraVia | Where; Whence | Legitimate | Ingress spans entry gate and origin by design |
| SupraWay | How | Single-W | Pattern catalogue answers How only; execution remains SupraFlo's |
| SupraLin | How well; Whence; What (trace) | Legitimate | Observer spans lineage source, trace content, and observability quality over SupraRec records |
| SupraSec | Who; Whether; Whose | Legitimate | Guard spans identity, access decision, and ownership scope as one trust fact |
| SupraExp | Who; Whom; How | Legitimate | Human surface spans actor, recipient, and interaction method; run-output publication is SupraPub's |
| SupraSoc | Whom; What | Legitimate | Growth motion spans recipient and program content; rewards are time recorded as SupraRec ledger entries, money movement is SupraPay's |
| SupraSku | What (products/features); Which (product codes) | Legitimate | Product master spans product content and product-code identity; execution remains with the owning capabilities |
| SupraMkt | What; Whom | Legitimate | Demand side spans marketing content and audience; products are SupraSku's, run-output publication is SupraPub's, payment is SupraPay's |
| SupraRev | What; Whence; How much | Legitimate | Report spans revenue content, earning source, and amount; collection is SupraPay's, allocation SupraCap's, judgment SupraAud's |

#### W-to-capability index

Reverse index derived from the Capability × W matrix above: every capability/W pair in that table appears here under its W, and no pair appears here that is not in that table.

| W | Capabilities |
|---|---|
| Who | SupraWho; SupraSec; SupraExp |
| By whom | SupraWho |
| Whom | SupraWho; SupraPub; SupraPay; SupraExp; SupraSoc; SupraMkt |
| Whose | SupraWho; SupraSec |
| What | SupraTap; SupraBox; SupraRes; SupraKno; SupraSyn; SupraRec; SupraReg (catalogue entries); SupraLin (trace); SupraSoc; SupraSku (products/features); SupraMkt; SupraRev |
| Which | SupraRes (screen definition); SupraKno (search selection); SupraSyn (registered tool identity, Should-split to SupraReg); SupraSet (effective value); SupraReg; SupraSub (plan/price binding); SupraSku (product codes) |
| Where | SupraFlo (residency); SupraVia |
| Whence | SupraQue; SupraTap; SupraKno (provenance refs); SupraRec; SupraVia; SupraLin; SupraRev |
| Whither | SupraQue; SupraExe; SupraRec; SupraPub; SupraPay |
| When | SupraTik; SupraQue (event arrival); SupraRec |
| How often | SupraTik; SupraSet |
| How long | SupraFlo (lifecycle); SupraRec; SupraSet |
| Why | SupraBox |
| Whether | SupraAud (verdict); SupraCap (allocate within mandate); SupraPre; SupraSet (toggles); SupraPub (delivered/skipped outcome); SupraPay; SupraSec |
| How | SupraFlo; SupraBox; SupraSim; SupraSyn; SupraExe; SupraWay; SupraExp |
| How much | SupraSim (simulated outcome); SupraExe (order terms); SupraCap; SupraPre (limits); SupraSet; SupraPay; SupraSub; SupraRev |
| How many | SupraTap (data counts); SupraCap (positions); SupraRec |
| How well | SupraSim; SupraAud; SupraLin |

### Cloudflare-stack mapping

Verified against `wrangler.jsonc` and ADD §7.2. Current bindings named below are
the deployed Worker shape today: Worker `ai-search-agent` (`src/server.ts`),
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
| SupraBox | Workers research services; Workflows for durable research; D1 metadata; R2 research artifacts; DO/Think ResearchAgent/SandboxAgent where agent-backed |
| SupraSim | Workers bounded computation; Workflows for long simulations; D1 run/results metadata; R2 artifacts |
| SupraRes | Workers screen/research services; Workflows `JOB_PIPELINE_WORKFLOW` for screen/research runs on R2 (A3, #6798); D1 `mas_index_lists` universes and screen/run records; R2 research artifacts |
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
| SupraDoc | Workers stage services (generate.apply); FOSS format renderers (pdf-lib, @e965/xlsx); D1 agent_reports canonical rows; R2 REPORTS_BUCKET bytes |
| SupraWho | Workers context resolution at gateway; D1 membership/policy state through SupraSec authorities; DO/Think SessionStore for session/credential runtime state; context carried as data across Workflow/Queue boundaries with revalidation |
| SupraPay | Workflows `PAYMENT_WORKFLOW`/`SAGA_WORKFLOW`; Workers payment gates/services; D1 price catalogue/payment records where D1-backed; DO/Think PaymentsAgent + OrchestratorAgent `mas_transactions` ledger owner today; Queues/Workflows for saga/payment events where wired |
| SupraSub | Workers billing routes/services (`billingPolicyApi`); D1 billing policy (`PROPOSED_SEED_BILLING_POLICY`) and subscription records; Stripe session minting via Workers routes (`billing-checkout`, `billing-purchase`) |
| SupraVia | Workers explicit routes and fail-closed `/api/*` terminus; ASSETS for static UX files; DO/Think only behind explicit gateway for agent/chat surfaces; Queues/Workflows receive dispatched work after ingress |
| SupraWay | No separate Cloudflare runtime; patterns compose Workers/Workflows/D1/R2/Queues/DO-Think through the owning capabilities and are recorded in D1 run records |
| SupraLin | D1 audit/lineage records over SupraRec; Analytics Engine `OBSERVABILITY`; OTel traces/metrics/logs; R2 evidence artifacts where linked |
| SupraSec | Workers identity/policy enforcement; D1 non-secret policy/membership state; secret bindings for key material; DO/Think SessionStore for sessions/credentials; no KV binding declared |
| SupraExp | ASSETS client bundle served by single Worker today; standalone UX Worker target (#6946 in progress); Workers routes/chat/MCP gateway; DO/Think agent surfaces behind SupraVia |
| SupraSoc | Workers social routes/services (`socialPostingApi`); `src/agents/social/` agent surfaces; D1 referral/reward ledger entries; cron trigger for the daily-social-post goal (paused, `enabled: false`) |
| SupraSku | Repository docs: product master (`docs/supra/product-master.md`, edited by PR); Worker routes + job catalogue (`src/supra/supraflo/core/jobDefinitionCatalog.ts`) and D1 job stores for product evidence; D1 definitions/schedules for runtime product state; R2 report bodies; no separate runtime — a future registry surface ships as Worker routes under SupraVia discipline, reading the same master |
| SupraMkt | ASSETS client bundle (Marketing Hub); Workers marketing routes; affiliate/ad-unit cards (`AssociatesAdCard`, `AmazonAdUnit`, `GoogleAdUnit`, `HouseAdCard`); no separate runtime |
| SupraRev | ASSETS client bundle (Revenue Analytics tab); Workers read (`fetchRevenueSummary`) over SupraRec records and payment facts; no separate runtime |

### ADD alignment and divergences

Alignment with [`ADD.md`](../architecture/enterprise/ADD.md) is explicit:

- **Execution invariant (ADD §7 preamble): aligned.** SupraFlo is the one logical
  executor for durable jobs; SupraTik decides when to dispatch; SupraQue carries
  event signals; neither executes jobs. SupraExe performs broker-order side
  effects as an authorized step within a SupraFlo run, not as a second engine.
- **ADD §7.2 crosswalk: aligned for the fifteen pre-#7013 capabilities'
  Cloudflare placement**, with the divergences below. ADD §7.2 is a
  capability-to-runtime/owner crosswalk, not independent runtime verification.
- **ADD §7.3 ownership map: aligned as proposed ownership, not approved
  delegation.** New #7013 capabilities follow the nearest ADD platform boundary
  (CTO shared runtime for SupraVia/SupraWay/SupraReg/SupraSet mechanics, CDO data
  boundary for SupraRec records, COO/CTO operations for SupraPay payment
  operations, CISO boundary for SupraWho trust carriage), but ADD §7.3 does not
  yet name them.

Divergences flagged by name, not silently adopted:

1. **Capability count:** ADD §7.2 follows the fifteen-name map. This record now
   names thirty names (29 ownable capabilities + the SupraWay catalogue). ADD §7.2/§7.3 need a follow-up crosswalk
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
   requirement above is therefore a target/boundary rule, not a claim that every
   capability is independently deployed today.

## 4. Supports today

| Capability | Status | Caveat |
|---|---|---|
| SupraFlo | Available | Feed jobs run on workflow residency since #4171 (PR #6702) |
| SupraTik | Available | — |
| SupraQue | Partial | Queues carry stage events/delivery; event-driven execution paths are not the production norm |
| SupraTap | Partial | Providers/feeds/universes live; point-in-time feature store incomplete |
| SupraBox | Partial | Research flows exist; isolated sandbox not available |
| SupraSim | Partial | Strategy evaluation exists; tick-level replay not available |
| SupraRes | Partial | Stock/options screens, goal screen, OODA, opportunity hunt, and discovery run on R2 (A3, #6798); #3959, #5828, #6448 remain open; Russell holdings hydration in flight |
| SupraKno | Partial | Reports + search live; unified knowledge graph incomplete |
| SupraAud | Partial | Evaluation exists; continuous alpha-decay auditing incomplete |
| SupraSyn | Not available | No controlled tool/code synthesis capability |
| SupraExe | Partial | Broker execution exists (paper-first); institutional routing algorithms incomplete |
| SupraCap | Partial | Position sizing exists; dynamic multi-strategy allocation incomplete |
| SupraPre | Partial | Guards exist; full deterministic risk engine incomplete |
| SupraRec | Partial | Checkpoint/stamping/stage-view contracts landed (#6763/#6762/#6760); `mas_async_jobs` second-ledger retirement (#5769), ledger malformation (#6276), and one-store/read-seam decision (#5852) remain open |
| SupraSet | Partial | Pipeline-policy resolver/settings UX landed; zero-config-in-code consolidation is #6899 (open), with #6755 open; #6756 covered by #6799; #6757 landed |
| SupraReg | Partial | Job catalogue/specs/vocabulary/capability/step registries exist; #5880, #6897, #3959, #6448/#6683 remain open |
| SupraPub | Partial | Manual delivery resolution, deliver stage/dataset, and deliver→store evidence landed (#6761/#6895); per-stage delivery notifications are #6896 (open) |
| SupraDoc | Partial | One PDF dispatch, canonical writer, serve/verify stage, and FOSS renderers exist; tabular legs, fetch paths, and the OODA generate stage are not yet consolidated |
| SupraWho | Partial | ExecutionContext contract/universal fields landed in code; #1078 enforcement staging, #6998 consolidation, and #6739 carrier threading remain open |
| SupraPay | Partial | Price gate, payments ledger/BudgetGuard derivation, paid submission, receipts, and saga facts exist; #2041, #3554, and #3555 remain open |
| SupraSub | Partial | Billing tab, servicing panel, and D1-backed billing policy live; checkout routes exist but fail closed until the operator maps a Stripe price (`stripePriceByPlan` empty); #2405 line 6 open |
| SupraVia | Partial | Worker fail-closed API terminus and #6914/#6920/#6921 explicit routes landed; #6924 route gaps remain open |
| SupraWay | Partial | Deterministic/non-deterministic gateway modes, dispatch/residency/exec-mode mechanisms exist; #6844, #6910, #3554/#3555, #6998, #6899, and #6897 remain open for broader ways |
| SupraLin | Partial | Audit/OTel/trace over SupraRec records exist; end-to-end lineage incomplete |
| SupraSec | Partial | SecurityHub/IAAA live; threat detection and containment incomplete |
| SupraExp | Partial | The UX platform exists (GUI, Chat, Voice, Notifications); standalone deployment is #6946, in progress — UX still deploys as part of the single Worker |
| SupraSoc | Partial | Referral trial-extension model live (#6141, closed); social pipeline exists; daily-social-post goal paused (`enabled: false`); #3476 social rewards program open |
| SupraSku | Partial | Product master live (23 products, verified 2026-12-01 census); title validation against the master in flight; no runtime registry surface — a future Worker route set under SupraVia; no code reads the master today |
| SupraMkt | Available | Marketing Hub live with marketplace/sponsorship/deal-feed scope; sponsored surface live (#6976); ads route retired and redirected (#4682); no campaign-management surface (boundary, not tracked work) |
| SupraRev | Available | Revenue Analytics tab live (ad yield, external ads, revenue summary); no open issue carries revenue-reporting gaps; per-product attribution and forecasting are out of scope by boundary |

## 5. SupraFlo execution model (summary)

The full capability account is [`supraflo.md`](supraflo.md); the engine account is
[`../architecture/agentic/j-stack-workflow-engine.md`](../architecture/domains/agentic/j-stack-workflow-engine.md).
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

### Competitor-parity priorities (W1–W10, workflow-runtime first)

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
4. UML sequence diagram — gateway → host → workflow → engine → step.
5. SupraFlo capability diagram — Orchestration Core trio inside the SupraHub frame.
6. Orchestration Core relationship diagram — SupraTik/SupraQue/SupraFlo directed edges.
7. SupraHub capability map — the pre-#7013 fifteen-capability snapshot by layer with supports-today status.

Only diagram 7 included all fifteen pre-#7013 capabilities; the current thirty-name map (29 ownable capabilities + the SupraWay catalogue) is §2–§4 above. Diagrams 5–6 show the
Orchestration Core trio; diagram 3 names SupraHub/SupraLab/SupraFlo; diagrams 1, 2,
and 4 carry no Supra capability names.
