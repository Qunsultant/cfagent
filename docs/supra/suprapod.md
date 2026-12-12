# SupraPod — the base SupraHub platform

SupraPod is the base platform a consumer can use as-is, with extensions
as add-ons the consumer can buy later. It is a layer and product
definition: not a new hub, and not a capability. Naming: capabilities
start with Supra, platforms end with Hub; SupraPod is the named base
platform product, ruled as the exception that names the base itself.
Catalogue: [`suprahub.md`](suprahub.md). Ways:
[`supraway.md`](supraway.md).

## 1. What SupraPod is — base membership

The base is exactly twelve capabilities, in three groups. Nothing else
is in the base.

**Shared substrate** (suprahub.md §2) — common capabilities every
platform needs, defined and built once:

| Capability | What the consumer gets |
|---|---|
| SupraSec | Identity, access, membership, policy enforcement, threat detection — who may do what, enforced at every door. |
| SupraReg | One registered identity, one validating reader, one resolution path for every platform-selectable thing. |
| SupraSet | One canonical definition per configurable value, one resolution path, operator-manageable settings instead of code edits. |
| SupraRec | The single run-ledger contract: what a run record is, what each stage records, where records live. |
| SupraWho | The validated execution context: who is executing, initiated or delegated by whom, for whom, under which tenant/workspace/account scope. |

**Platform-wide shared capabilities, consumed through ports**
(suprahub.md §2.2):

| Capability | What the consumer gets |
|---|---|
| SupraPub | The one delivery/publishing path for run outputs — every channel through one sender. |
| SupraPay | The one payment leg — coverage checked before work is served, charged through one path. |
| SupraVia | The one routing/ingress discipline — named doors for API, MCP, chat, schedule, and event entry. |
| SupraSku | The product catalogue — what can be bought, listed once, resolved by canonical id. |

**Shared runtime** (TekHub):

| Capability | What the consumer gets |
|---|---|
| SupraFlo | Workflow execution — the one engine every job runs on. |
| SupraTik | Scheduling — cron, interval, and Run-now triggers fired into SupraFlo; it executes nothing itself. |
| SupraQue | Queues and events — signal carriage, stage events, retry and dead-letter handling. |

## 2. Admission test

A capability is in SupraPod only if every consumer and every hub needs
it and none may build its own. Anything else is an extension. A second
ledger, registry, config path, identity store, delivery path, payment
leg, routing discipline, catalogue, engine, scheduler, or queue is drift,
in the base and in every extension.

## 3. Extensions — buyable add-ons

The remaining seventeen ownable capabilities are extensions, grouped by
owning hub (suprahub.md §1). Each extension stands on the base and is
consumed through ports over portable contracts (HTTP, MCP, events,
resolved in SupraReg).

**Investment (InvHub)**
- SupraRes — research and screening: stock/options/goal/strategy screens
  and reports. Stands on SupraFlo, SupraTik, SupraRec, SupraPub.
- SupraCap — capital and position allocation. Stands on SupraRec,
  SupraSet, SupraWho.
- SupraSim — strategy evaluation and simulation. Stands on SupraFlo,
  SupraRec.
- SupraBox — sandboxing for evaluation. Stands on SupraFlo, SupraSec.

**Data and knowledge (WisHub)**
- SupraTap — data providers and feeds. Stands on SupraFlo, SupraQue,
  SupraRec.
- SupraKno — reports and memory. Stands on SupraRec, SupraReg.
- SupraLin — run lineage, audit, and observability over ledger records.
  Stands on SupraRec.

**Finance (FinHub)**
- SupraRev — revenue realization and benefits evidence. Stands on
  SupraPay, SupraRec.
- SupraSub — subscriptions and entitlements. Stands on SupraPay,
  SupraSku, SupraWho.

**Business and commercial (BizHub)**
- SupraSoc — social presence and publishing surfaces. Stands on
  SupraPub, SupraVia.
- SupraMkt — marketing surfaces and campaigns. Stands on SupraPub,
  SupraSku.

**Experience (ExpHub)**
- SupraExp — the human experience shell: GUI, chat, voice, notifications
  over the same doors. Stands on SupraVia, SupraWho.

**Operations (OpsHub)**
- SupraExe — broker order execution through the approvals door. Stands
  on SupraFlo, SupraSec, SupraRec.

**Technology (TekHub)**
- SupraDoc — report generation. Stands on SupraFlo, SupraRec, SupraPub.

**AI and improvement (RSIHub)**
- SupraSyn — tool and code synthesis. Stands on SupraReg, SupraSec,
  SupraBox when the sandbox extension is present.

**Legal and obligation (GRCHub)**
- SupraPre — risk limits, circuit breakers, kill switches. Stands on
  SupraSec, SupraSet, SupraRec.

**Security and trust (SecHub)**
- SupraAud — performance and alpha-decay audit; the verdict over ledger
  evidence. Stands on SupraRec, SupraLin when present.

## 4. Contract

Extensions compose onto SupraPod through ports only — HTTP APIs, MCP,
and events, resolved through SupraReg. No extension imports base
internals; no base capability depends on an extension. The base is
versioned and update-safe: a base release must not break an extension
built on the released contract. Extension onboarding is conformance to
the base contracts: registration in SupraReg, identity and policy
through SupraSec/SupraWho, configuration through SupraSet, records in
SupraRec, execution on SupraFlo, delivery through SupraPub.

## 5. Stewardship

TekHub stewards the runtime (SupraFlo, SupraTik, SupraQue, SupraVia,
SupraPub, and substrate stewardship of SupraSet, SupraReg, SupraWho).
SecHub stewards trust (SupraSec). WisHub stewards the ledger
(SupraRec). SupraPod itself is stewarded as the composition definition
in this document and suprahub.md; it has no implementation of its own
beyond its member capabilities.

## 6. Commercial boundary

Pricing and commercial terms are not defined here. SupraSku owns the
catalogue listing and SupraPay owns the payment leg; what an extension
costs is catalogue data, resolved through those capabilities, never a
term of this definition.
