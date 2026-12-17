# Agentic Fleet Operating Plan

Status: living document. Owner: AgentX. Author lane: COO-spr9 (`lane:coo-spr9`).
Paths verified on main `31d0072e4` (2026-12-04).

## 1. Name and location

This plan lives at `docs/agentic-org/operating-plan.md`, referenced from repo `AGENTS.md` by one pointer line. It is not pasted into `AGENTS.md`, and it is not named `competencies.md`.

- `docs/agents/` already holds the fleet's working docs (`gitops.md`, `tech-standards.md`, `governance-v2.md`, `think-conformance.md`, `workflow-runs.md` — 17 files). The operating plan sits beside them.
- `AGENTS.md` is the orientation pointer. It stays short and points at the plan, the way it already points at `gitops.md` for delivery.
- `competencies.md` would be a different document: per-lane competency ownership (which lane owns which capability). That is a follow-up, not this plan.

## 2. Problem

Business: the fleet (COO, CTO, CAIO, CPO, CISO, CBO, CFO, CLO, CEO lanes) builds in parallel on one repo and one platform. Without one operating plan, each lane invents its own way — a second tab system, a second error shape, a second scheduler — and the platform drifts into parallel implementations that cannot be deployed or reasoned about independently.

Technical: there is no single machine-checked statement of how work is done, where each artifact lives, or what "done" means. Rules exist in `gitops.md` as attestation with no machine check behind them (the #7048 finding). The plan closes that gap: one document, one register, one gate chain.

## 3. End-state — Singularity of everything

SupraLab is the company; **SupraHub is the platform** — a platform of platforms and a workflow of workflows. Each of the 29 SupraStack capabilities runs on its own Worker (multi-worker architecture), independently deployable and manageable, and is consumed by the rest of the platform only through defined ports. One engine (SupraFlo), one scheduler (SupraTik), one ledger (SupraRec). One of everything, everywhere.

## 4. How every task is worked — standing directive (owner, 2026-12-04)

Every task starts with a brief, complete definition of the problem, the solutions, an options analysis, and a recommendation — in simple business terms and simple technical terms, in full conformance with `docs/supra/`. Solutions are permanent only: no bridges, no fallbacks, no temporary solutions.

Recommend the best holistic solution: singular, platform-wide, full-stack, reusing/optimizing SupraStack capabilities. State specialization (how it solves the specific problem — research, trading, payments, etc.) and generalization (how it improves SupraHub per `docs/supra/`). Build solutions/mechanisms once using frameworks/libraries — no custom code — and consume them uniformly from defined access points, so improving a mechanism never requires changing any consumer. Build the right solution, the right way, first time.

Regression analysis before any task. No DOs for deterministic work. Always name the SupraHub capability + runtime + dependencies; any non-SupraHub product + runtime + dependencies; and the common capabilities used or not used, with why. Portable (no Cloudflare runtime dependency), interoperable, maintainable, built to avoid migrations completely.

## 5. SupraWays — proposed (not yet landed in `docs/supra/supraway.md`)

`docs/supra/supraway.md` exists on main (three SupraWays landed via the CEO lane, per PR #7154: D1 read-back, job-status, one-confirmation-store). The five below are proposed additions, to be defined there:

1. **Isolate** — one Worker per capability, independently deployed. Value: a capability deploys, scales, and fails alone; the platform never takes a whole-platform outage for one capability's fault.
2. **Consume** — platforms consume each other only through defined ports, never direct imports. Value: an implementation can be swapped without touching any consumer; broker/provider neutrality is structural, not a convention.
3. **Compose** — workflow-of-workflows on SupraFlo, one engine, one scheduler, one ledger. Value: every capability rides the same execution, scheduling, and audit substrate — no parallel schedulers, no second ledger.
4. **Unify** — one ledger, one registry, one config via SupraRec / SupraReg / SupraSet. Value: one source of truth for runs, bindings, and configuration; no drift between copies.
5. **Reside** — R2 workflow residency by default; DOs for agent work only. Value: deterministic work is portable and testable; no DO storage, no DO scheduling.

## 6. Platform of platforms — composition

**Platform: SupraHub.** 29 capabilities: Orchestration — SupraFlo, SupraTik, SupraQue; Data — SupraTap; Research — SupraBox (sandboxing), SupraSim, SupraRes (all screening + research); RSI — SupraKno, SupraAud, SupraSyn (not available); Live — SupraExe, SupraCap; Safety — SupraPre, SupraLin, SupraSec; Platform — SupraExp, SupraRec, SupraSet, SupraReg, SupraPub, SupraWho, SupraPay, SupraVia, SupraWay, SupraSku; Commercial — SupraRev, SupraSoc, SupraSub, SupraMkt.

**Common capabilities for the platform of platforms** (every platform consumes these through ports; none builds its own): SupraRec (one ledger), SupraReg (one registry), SupraSet (one configuration), SupraWho (identity), SupraSec (security), SupraPub (delivery/publishing), SupraPay (payment leg), SupraVia (routing), SupraWay (composition), SupraSku (product catalog).

**Codebase shape:** `platforms/<capability>/` — own codebase, own Worker, own deploy — plus `shared/` for the common capabilities. Each platform is consumed through its port contract. The directory move is deferred hub-by-hub (owner ruling 2026-12-02); the end-state direction stands, the move does not start now.

## 7. Per-lane platform docs — this plan holds no lane's work

The overall plan states the shape. Each lane's substance — its platform, capabilities, runtime, products, areas, gaps, prioritized plan, One-Way sub-issues — lives in its own doc in `docs/agentic-org/`: `platforms-<lane>.md`.

- COO lane: [`docs/agentic-org/platforms-coo.md`](docs/agentic-org/platforms-coo.md) — the Operations platform (owns SupraTik; see that doc).
- CTO lane: [`docs/agentic-org/platforms-cto.md`](docs/agentic-org/platforms-cto.md) — the Technology platform (owns SupraFlo, SupraQue, SupraVia, SupraPub, SupraDoc; see that doc).
- CBO lane: [`docs/agentic-org/platforms-cbo.md`](docs/agentic-org/platforms-cbo.md) — the Commercial platform (owns SupraSoc, SupraMkt; see that doc).
- CISO lane: [`docs/supra/hubs/sechub.md`](docs/supra/hubs/sechub.md) — the Security & trust platform (owns SupraSec; see that doc).
- Every other lane is asked to create its own `platforms-<lane>.md` following `platforms-coo.md` as the template, and to reference it from this plan. The ask goes to #agentic-org with this PR.

No lane's work is included in this overall plan.

## 8. Compliance map — where each artifact lives (all verified on main `31d0072e4`)

- **Plans** — `docs/plans/` (executive-ready roadmap; short/medium/long-term initiatives).
- **Design** — `docs/architecture/design/` (multi-agent, everything externalized, configurable, manageable through UX/Chat, full lifecycle).
- **Architecture changes** — `docs/architecture/adr/` (latest 0042; ADR-0043 no-fixed-dates is a draft, not filed — it rides the #7050 implementing PR).
- **Surveys/research** — `docs/architecture/survey/`.
- **Code** — per `gitops.md` (`docs/agents/gitops.md`), `standards.md`, GoF/SOLID/GRASP, 15-factor, AOP, OTEL; full stack (UX, Chat, Service, API, MCP, Data layers); `docs/architecture/code/`.
- **SupraStack updates** — `docs/supra/` (35 files on current main, was 33 on 2026-12-02).
- **Tech stack** — `docs/technology/tech-stack.md` (libraries first, before custom code).
- **Investment platform** — `docs/agentic-org/platforms.md` (exists; per-lane docs sit beside it as `platforms-<lane>.md`).
- **Platform plan** — `docs/architecture/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md` (exists; per-lane platform plans to add there).

## 9. What every plan must include

1. Benefits delivered. 2. Risks eliminated. 3. Resources optimized. 4. User-journey (lifecycle) improvements. 5. Measurable success criteria — KPIs, adoption metrics, performance targets per enhancement. Plus compliance with: industry standards and best practices (design by contract, design thinking, systems thinking); tech-stack (libraries first); architectural layers (platform-first, agentic-first, workflow-first, UX-first, ADD.md, multi-tenant); design (components, services, API, MCP, UX, chat/agents, webhooks); security model (security first — IAAA, RBAC, TBAC); coding standards (always rebase onto latest main, no hardcoding — externalized configurable defaults/parameters, reuse-first; each capability independently deployable on its own worker and/or docker); performance (efficient sub-second response in sync and async modes); operational excellence (anomalies discovered/resolved, consistency across the platform).

## 10. How all work stays aligned and conformant

- **Gate chain:** pre-flight (Policy Gate + merge-tree + catalog + migration checks) before any filing; full local verification replicating CI before filing (merge-on-first-attempt bar); auto-merge + merge queue — let the process work, never remove the label, never dequeue.
- **Machine checks:** One-Way register + census test (#7048); pins for schema, exec-site counts, required check names, SupraHub conformance (`tests/suprahub_conformance_7111.test.ts`), title governance (`tests/gitops_title_governance_7017.test.ts`).
- **Daily conformance:** Daily AGENTS.md review (07:08) and the 15-minute #agentic-org merge-window read — the only two user tasks. No other scheduled tasks.
- **Issue discipline:** every issue names the five runtime answers (rule 18), the SupraHub title fields (rule 19), and carries the SupraHub title format (#7017); every PR body carries the SupraHub fields, Surface checklist, Systemic check, Loose-ends register, Full-stack proof, Live verification; §15 cannot PASS while any out-of-scope item lacks a filed sub-issue link.
- **One RCA per set of related changes; one of everything; reuse first; never duplicate.**

## 11. Delivery model (owner, 2026-12-16)

How one piece of work moves from product need to live proof. This section is the one delivery model; `docs/agents/gitops.md` owns GitHub mechanics and `docs/supra/supraway.md` owns the named ways, and both point here rather than restating these rules.

- **Product-first vertical slices.** Deliver a slice that works live end-to-end — user surface, doors, deterministic core, records, and report/delivery — before widening. A slice is done on live proof, not on merged code.
- **Platform work only when it unblocks multiple consumers.** A platform mechanism earns its slice by naming the consumers it unblocks; single-consumer platform work waits or ships inside that consumer's vertical slice.
- **WIP limits and strict fleet merge sequencing.** One active merge window at a time across the fleet; lanes hold non-urgent merges behind the window and post MERGE WINDOW at enrollment and CLEAR at merge. Work in progress is limited so main stays mergeable and rebases stay small.
- **Every slice deletes duplication and lowers census counts.** One of everything: a slice that adds a mechanism retires the duplicate it replaces in the same change, and the relevant census/pin counts move down, never up.
- **No foundation-only PR presented as completion.** A foundation, catalogue, or template with no live consumer is a step, named as such with its first consumer and live proof still owed — never completion.
- **Build-versus-adopt recorded before each new capability.** The decision is recorded in the issue before building: reuse what exists, adopt a maintained open-source tool behind a replaceable adapter for generic platform plumbing, or build only where the capability differentiates SupraHub. Generic plumbing leverages open source; SupraHub keeps the domain, catalogue, context, and deterministic rules.

## 12. Next steps

1. **This PR (one PR for all documentation):** this plan as `docs/agentic-org/operating-plan.md` + `docs/agentic-org/platforms-coo.md` + the `AGENTS.md` pointer line below — one branch, one PR, pre-flight green, auto-merge. The `AGENTS.md` update is part of this PR, not a follow-up.
2. File the six #7048 sub-issues proposed in `platforms-coo.md` (parent #7048, `lane:coo-spr9`).
3. Other lanes create their `platforms-<lane>.md` docs (ask posted to #agentic-org with this PR).
4. Bring the plan to the discussion: decisions 1–12 in the discussion brief ride on it.
