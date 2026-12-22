# SupraHub capability flow

How the platform capabilities relate, how a user request flows through them, and
which capabilities are wired today versus defined but not yet consumed. Counts
verified against `main` on 2026-12-22: 34 capability folders (32 ownable
capabilities plus SupraPod base composition and SupraWay pattern catalogue,
neither of which is an ownable capability), 19 homes with a wired consumer,
15 homes defined only. The must-enabled base is 17 capabilities; three of them
(SupraSku, SupraSub, SupraPay) are must-enabled but their homes are not wired
yet — that is an enablement gap, not an acceptable unused state.

## Reading the diagram

- Green, thick border: must-enabled base capability, wired today.
- Green fill, red dashed border: must-enabled base capability whose home is
  not wired yet. The capability must exist and be enabled for the platform to
  work; its logic still lives outside its Supra home.
- Plain: extension capability, wired today.
- Grey dashed: defined only, no consumer imports the home yet.
- The user appears exactly once. Every return path (result, notification,
  document download) leads back to that one user node.

## Flow diagram

```mermaid
flowchart TD
  SKU[SupraSku product master, codes, lifecycle]:::mustUnused --> SUB[SupraSub subscription, entitlement, billing]:::mustUnused
  SUB --> PAY[SupraPay price gate, charge, credits, receipt]:::mustUnused
  SKU --> PAY
  U[USER] --> EXP[SupraExp experience shell, user interface]:::must
  EXP --> VIA[SupraVia ingress, named doors]:::must
  VIA --> WHO[SupraWho who executes, actor and tenant]:::must
  WHO --> SEC[SupraSec identity, access, policy, audit]:::must
  SEC --> SET[SupraSet one configuration, platform context]:::must
  SET --> REG[SupraReg one registry, catalogue]:::must
  REG --> PAY
  PAY -->|covered or paid| TIK[SupraTik scheduling, when work starts]:::must
  TIK -->|dispatches directly, does not use SupraQue today| FLO[SupraFlo only executor, workflows]:::must
  QUE[SupraQue queues, events, dead-letter]:::must -->|event triggers| FLO
  FLO --> TAP[SupraTap data ingestion, providers and brokers]:::must
  TAP --> RES[SupraRes screening and research]:::must
  RES --> REC[SupraRec one ledger, run records]:::must
  RES --> KNO[SupraKno knowledge and report stores]
  REC --> LIN[SupraLin lineage and trace]
  RES --> DOC[SupraDoc document generation]:::must
  DOC --> SRV[SupraSrv serve stored and historical artifacts on request]:::unused
  KNO --> SRV
  SRV -->|authorized pull| EXP
  DOC --> PUB[SupraPub delivery and publishing]:::must
  PUB -->|retry envelope| QUE
  PUB -->|notification, links resolve through SupraSrv| U
  RES --> SIM[SupraSim simulation before capital]:::unused
  SIM --> AUD[SupraAud performance verdicts]:::unused
  RES --> CAP[SupraCap capital allocation and sizing]:::unused
  CAP --> PRE[SupraPre pre-execution risk refusal]:::unused
  PRE -->|human approval| EXE[SupraExe broker orders and fills]
  EXE --> REV[SupraRev revenue reporting]:::unused
  PUB --> SOC[SupraSoc social and referrals]
  SOC --> MKT[SupraMkt marketing and marketplace]:::unused
  FLO --> BOX[SupraBox isolated sandbox]:::unused
  BOX --> RSI[SupraRSI improvement lifecycle]:::unused
  RSI --> SYN[SupraSyn tool and code synthesis]:::unused
  RSI --> IVV[SupraIVV independent verification]:::unused
  POD[SupraPod base platform composition, not a capability] -.-> EXP
  WAY[SupraWay pattern catalogue, not a capability]:::unused -.-> REG
  classDef must fill:#c8f7c5,stroke:#1a7f1a,stroke-width:3px
  classDef mustUnused fill:#c8f7c5,stroke:#c00,stroke-width:3px,stroke-dasharray:5
  classDef unused fill:#ddd,stroke:#999,stroke-dasharray:5
```

## How the flow works

### Product, subscription, and credits come first

No platform can sell or run a priced product that is not defined.
SupraSku is the product master: product codes, lifecycle
(propose, build, optimize, retire), and the product-to-capability mapping.
SupraSub binds a plan, subscription, and entitlement to a SupraSku product —
a product without a code has nothing to subscribe to. SupraPay holds the
price catalogue and gates, charges, or covers each priced run, checks budget,
issues the receipt, and compensates credits when paid work cannot start.
The chain SupraSku to SupraSub to SupraPay must be enabled before any paid
screen can run. Today these three homes have no wired consumer; the logic
still lives outside the homes. Closing that gap is enablement work, and the
diagram marks it red-dashed so it cannot be mistaken for optional.

### The user enters through the experience shell

The first thing a user touches is SupraExp, the experience shell. Requests
enter through SupraVia, the ingress of named doors. SupraWho establishes who
executes — actor, tenant, selected provider or broker, mode. SupraSec decides
identity, access, and policy, fail-closed, and records audit. SupraSet
composes the one configuration and platform context. SupraReg is the one
registry and catalogue that resolves what exists: screens, providers,
brokers, jobs, and doors. This governance spine is consumed by every
capability, not only by screening: feed jobs, options, goals, reports, and
schedules all pass through the same who, permission, context, and catalogue
before any work runs. SupraWho is wired narrowly today (seeding access);
identity and session still live in SupraSec.

### Scheduling, queueing, and execution

SupraTik decides when work starts and dispatches directly into SupraFlo, the
only executor. SupraTik does not use SupraQue today. SupraQue is a separate
event door into SupraFlo, and its one wired consumer today is SupraPub
delivery retry. SupraFlo runs the workflow and its run record; deterministic
work runs there or as a stateless function, never in an agent.

### Data in, research, records

SupraTap ingests data through provider and broker adapters — the distinction
is by source: public provider feeds versus data through a brokerage account —
normalizes it, and stores it. SupraRes consumes that data to screen, rank,
and collate opportunities. Every run is recorded in SupraRec, the one ledger
of run records; SupraKno holds knowledge and report stores; SupraLin traces
lineage from result back to inputs. Latest and history read the run record,
never a recomputation.

### Documents: generated, served, published

SupraDoc only generates documents. It is not the reporting flow and it does
not serve. SupraSrv is the one shared retrieval service that serves stored
artifacts on request — including historical documents and reports —
authorized and audited, after generation and storage and before the user:
SupraDoc generates and stores, SupraSrv serves on request, SupraExp renders
or the user downloads. SupraPub pushes delivery and notifications, and its
links resolve back through SupraSrv; failed deliveries retry through
SupraQue. Today serving still lives in a SupraDoc adapter and the SupraSrv
home is not wired; moving it is extraction work, and the diagram places
SupraSrv where it belongs so the move has a target.

### Capital path: allocation, risk refusal, execution

Research output does not place orders. SupraCap is capital allocation: how
much, how many positions, within mandate. It sizes; it never places an
order. SupraPre is pre-execution and real-time risk: limits, circuit
breakers, and kill switches. Its product is the refusal, by name — it is not
premium, and allocation never overrides a refusal. Only after SupraCap
sizing, SupraPre clearance, and human approval does SupraExe place broker
orders and record fills. Both SupraCap and SupraPre homes are unwired today;
sizing and guards exist outside the homes. They must gate every order, so
wiring them is enablement, not decoration. SupraSim simulates before capital
is committed and SupraAud renders performance verdicts; SupraRev reports
revenue after execution.

### Growth and improvement extensions

SupraSoc carries social and referral doors; SupraMkt is marketing and
marketplace. SupraBox is the isolated sandbox in which SupraRSI runs the
improvement lifecycle, with SupraSyn synthesizing tools and code and
SupraIVV verifying independently — candidates are promoted only on verified
net benefit, never judged by criteria they themselves changed. SupraPod is
the base platform composition underneath the base capabilities, and SupraWay
is the pattern catalogue; neither is an ownable capability.

## Capability register

| Capability | Primary job | State today |
|---|---|---|
| SupraSku | Product master, codes, lifecycle | Must-enabled base, home not wired |
| SupraSub | Subscription, entitlement, billing | Must-enabled base, home not wired |
| SupraPay | Price gate, charge, credits, receipt | Must-enabled base, home not wired |
| SupraExp | Experience shell, user interface | Must-enabled base, wired |
| SupraVia | Ingress, named doors | Must-enabled base, wired |
| SupraWho | Who executes, actor and tenant | Must-enabled base, wired narrowly |
| SupraSec | Identity, access, policy, audit | Must-enabled base, wired |
| SupraSet | One configuration, platform context | Must-enabled base, wired |
| SupraReg | One registry, catalogue | Must-enabled base, wired |
| SupraTik | Scheduling, when work starts | Must-enabled base, wired |
| SupraQue | Queues, events, dead-letter | Must-enabled base, wired |
| SupraFlo | Only executor, workflows | Must-enabled base, wired |
| SupraTap | Data ingestion, providers and brokers | Must-enabled base, wired |
| SupraRes | Screening and research | Must-enabled base, wired |
| SupraRec | One ledger, run records | Must-enabled base, wired |
| SupraDoc | Document generation | Must-enabled base, wired |
| SupraPub | Delivery and publishing | Must-enabled base, wired |
| SupraKno | Knowledge and report stores | Extension, wired |
| SupraLin | Lineage and trace | Extension, wired |
| SupraSoc | Social and referrals | Extension, wired |
| SupraExe | Broker orders and fills | Extension, wired narrowly |
| SupraSrv | Serve stored and historical artifacts on request | Defined only |
| SupraSim | Simulation before capital | Defined only |
| SupraAud | Performance verdicts | Defined only |
| SupraCap | Capital allocation and sizing | Defined only, must gate execution |
| SupraPre | Pre-execution risk refusal | Defined only, must gate execution |
| SupraRev | Revenue reporting | Defined only |
| SupraMkt | Marketing and marketplace | Defined only |
| SupraBox | Isolated sandbox | Defined only |
| SupraRSI | Improvement lifecycle | Defined only |
| SupraSyn | Tool and code synthesis | Defined only |
| SupraIVV | Independent verification | Defined only |
| SupraPod | Base platform composition, not a capability | Wired inside seeding |
| SupraWay | Pattern catalogue, not a capability | Defined only |

Counts: 34 folders, 19 homes wired, 15 defined only, must-enabled base 17.
"Defined only" means the home has no wired consumer yet; it does not mean
the capability does not exist or is not required. Where the diagram marks a
capability must-enabled or must-gate, enabling and wiring it is the work.
