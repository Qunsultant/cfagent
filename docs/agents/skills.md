# SupraHub skill — for fleet agents

> **Purpose.** One shared skill for every fleet coding agent building SupraHub work: for each thing you need to do, this document names the doc that owns it. It is a router, not a restatement — it points at owning docs and never copies their text. Where this document disagrees with an owning doc, the owning doc wins; fix this document in the same PR.
> **Not this.** This is the fleet's build skill, not the §17 runtime-agent skill catalogue (suprahub.md §17; the catalogue is empty and its home is undecided — see Open items). It is not a second gitops.md: delivery rules live in gitops.md, and gitops.md wins on any conflict (gitops §22).
> **Status.** Created 2026-12-05 (issue #7200). Placement: `docs/agents/skills.md` (alongside gitops.md), ruled by the user 2026-12-05.

## 1. The platform in one paragraph

SupraHub is hubs composing into one platform (suprahub.md §1, §5). Its ownable capabilities and their owners are single-sourced in suprahub.md (§3C) — counts live there, pin-enforced, and are never restated here (SupraWay is the pattern catalogue, not a capability, §2.1). Each capability is built once, owned by one hub, and consumed by the others through ports (suprahub.md §2, §2.2). Granularity is LOGICAL (user ruling 2026-12-04): a platform/capability is one logical unit that may deploy across one or many physical workers; "one Worker per hub" is the physical deployment shape, not a logical constraint (suprahub.md §4, §5).

| Hub | Owner | Domain — owns |
|---|---|---|
| OrgHub | CEO | Organization and strategy — owns no ownable capability; stewards the SupraWay catalogue (§2.1) |
| BizHub | CBO | Business architecture and commercial — SupraSoc, SupraMkt, SupraSku |
| ExpHub | CPO | Product and experience — SupraExp |
| OpsHub | COO | Operations and service-delivery — SupraExe, SupraTik (COO-owned; TekHub stewards its runtime) |
| TekHub | CTO | Technology and engineering — SupraFlo, SupraQue, SupraVia, SupraPub, SupraDoc (+ substrate stewardship of SupraSet, SupraReg; stewards the SupraTik runtime) |
| WisHub | CDO | Data and knowledge — SupraTap, SupraKno, SupraLin, SupraRec |
| RSIHub | CAIO | AI, agent, and improvement — SupraSyn, SupraRSI |
| FinHub | CFO | Finance and capital — SupraPay, SupraRev, SupraSub |
| GRCHub | CLO | Legal and obligation — SupraPre |
| InvHub | CIO | Investment and portfolio — SupraCap, SupraRes, SupraSim, SupraBox |
| SecHub | CISO | Security and trust — SupraSec, SupraAud, SupraWho, SupraIVV |

Capability inventory: groups by function in suprahub.md §3C; owner + consumers per capability in §3B; one doc per capability in `docs/supra/`, named after the capability. The inventory is single-sourced in suprahub.md — do not copy it here.

## 2. Router — trigger → owning doc

| When you need to … | Read … |
|---|---|
| Know what SupraHub is, who owns what | `docs/supra/suprahub.md` §1, §3, §3C |
| Combine capabilities into a run, gateway, schedule, or payment | `docs/supra/supraway.md`; named ways in suprahub.md §11 (SW-1…SW-18) |
| Lay out code or name a module | suprahub.md §4 (Principles, esp. 6: one barrel, one alias map, one registry) |
| Call another hub, or compose hubs | suprahub.md §5 (thin router, portable contracts) |
| Check a build against the requirements | suprahub.md §10 (REQ-1…REQ-13) |
| Name a registry identity | `docs/supra/suprareg.md` |
| Name or label anything | `docs/supra/supralab.md` |
| Execute a job | `docs/supra/supraflo.md` |
| Schedule work | `docs/supra/supratik.md` |
| Queue events | `docs/supra/supraque.md` |
| Record a run | `docs/supra/suprarec.md` |
| Generate a report | `docs/supra/supradoc.md` |
| Render a surface | `docs/supra/supraexp.md`; plan `docs/plans/supraexp-plan.md`; design `docs/architecture/solution/supraexp-solution.md` |
| Touch a UX surface — page, tab, sub-tab, menu, sub-menu | `docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md` §8 — the page-touch checklist (SW-49's verification) |
| Agent goals and skills (runtime agents) | suprahub.md §17 |
| File, branch, verify, merge, post a §15 | `docs/agents/gitops.md` — wins on any conflict |
| CI/CD machinery: workflows, merge queue, parameters, watchdogs | `docs/architecture/domains/cicd/machinery-reference.md` (machinery reference; gitops.md keeps the rules) |
| Start here; fleet collaboration; merge windows | Repo-root `AGENTS.md`; cadence in `docs/supra/supraone.md` |
| How the fleet works | `docs/plans/agentic-fleet-operating-plan.md` |
| Mission, collaboration, communication, documentation | `docs/agentic-org/mission.md`, `docs/supra/supraone.md`, `docs/documentation/index.md` |
| Which domain/hub a change touches | `docs/supra/hubs/README.md` |
| A lane's hub doc | `docs/supra/hubs/<hub>.md` (orghub, tekhub, opshub, bizhub, exphub, invhub, sechub) |
| Roles | `docs/agentic-org/agentic-roles.md` |
| Make an architecture decision | `docs/architecture/enterprise/ADD.md` (§16 target architecture; §10.1 fifteen-factor numbering) |
| Agentic structure — agents, task coordination, improvement control plane | `docs/architecture/domains/agentic/agentic-architecture.md` §11 (enforceable rules: `docs/architecture/standards/agentic-ai-standard.md`) |
| Design agentic product behavior / UX | `docs/architecture/solution/agentic-product-solution.md`; `docs/architecture/solution/ux-solution.md` (UX structure `docs/architecture/domains/UX/ux-architecture.md`; rules `docs/architecture/standards/ux-accessibility-standard.md`) |
| Follow a code standard | `docs/architecture/domains/code/` (01–15 + README) |
| Build an API or MCP | `docs/architecture/domains/application/api-model-stack.md` (one schema, one gateway, one docs page); `docs/architecture/domains/application/api-adapter-contract.md`; `docs/supra/supraway.md`; `docs/architecture/domains/code/` 09 API and 10 MCP standards |
| Agents, workflows, schedules, queues lifecycle | `docs/architecture/domains/agentic/agents-workflows-schedules-queues-platforms-lifecycle.md` |
| Settle what a word means | `docs/architecture/reference/vocabulary.md` |
| Retire or deprecate something | `docs/supra/supraone.md` (model) + `docs/agents/deprecation-process.md` §9/§10 (process); ledger `docs/architecture/planning/transition/deprecations.md` |
| Create, consolidate, or check for duplicates | `docs/supra/supraone.md` — Create on reuse proof, Survivor on evidence; identification on every issue/PR |
| Daily / agentic duty | `docs/supra/supraone.md` §5 — sole duty: prove SupraOne today; operating plan carries the definition |

Not pointers: the ~500 survey/RCA/plan/completion-report files under `docs/` — read a specific one only when its issue names it.

## 3. Rules that decide

- **One of everything.** Define once, implement once, reuse without duplication (suprahub.md §2 governing rule). Every issue names its generalization vs specialization split (suprahub.md §3.1).
- **No second anything.** A second registry, config path, ledger, gateway, context carrier, or payment path is drift even when it works (suprahub.md §4 Principle 4).
- **Capability code home.** Capability code lives under `src/supra/<capability>/` behind one barrel per capability; suprahub.md owns placement (§4).
- **Module resolution (Principle 6).** One barrel per capability, one alias map, one registry in SupraReg, lint-enforced. Enforcement does not exist yet (#7188); this skill points at it, it does not build it.
- **R2 is the default residency.** SupraFlo's workflow residency is the target; R2 first, to parity (docs/plans/supraflo-plan.md §2, R2 parity programme).
- **Broker/provider neutrality.** No broker or provider is ever assumed; the tenant's brokerId and dataProviderId are two independent selections used everywhere (user governing goal 2026-11-07; SupraHub grounding: REQ-1, REQ-3).
- **No DO execution except agent code.** All API/MCP endpoints live outside the DO; everything is extracted from DO storage into D1 (user ruling 2026-11-28).

## 4. Delivering work

- **Issue first**, SupraHub title grammar, §5 template fields (capabilities used/not used, workflows, residency R2, live-verification plan, conformance) — gitops.md §5.
- **One issue = one branch = one PR.** Rebase locally onto latest main before opening; merge only through the Merge Queue on green, never over red — gitops.md §9, §11.
- **Preflight before ready; Tier 1 + Tier 2 green.** Post-merge verification is the Deploy run, plus a rendered-file check — gitops.md §15, §17.
- **Merge windows.** Read #agentic-org every 15 min; post MERGE WINDOW in the final window only, CLEAR after — `docs/supra/supraone.md`.
- **§15 posts and issue closures each need separate user approval.** Never give commit hashes in chat; say "latest main".

## 5. Open items — flagged, not decided

- §17: the "PortThink agent" term, the registry home (SupraReg partition vs separate catalogue), the S.M.A.R.T. validator — undecided (suprahub.md §17).
- SW-19+ numbering for the five proposed ways — open follow-up (supraway.md).
- Principle 6 enforcement (#7188) and the suprareg.md module-binding line (#7187) — filed, unbuilt.
- Per-lane hub docs: orghub, tekhub, opshub, bizhub, exphub, invhub, and sechub exist in `docs/supra/hubs/`; WisHub, RSIHub, FinHub, and GRCHub hub documents are still owed.

## 6. Keeping this skill true

- **Line cap: ~150 lines.** If it grows past that, split by router section — never by restating.
- **Same-PR rule.** A change that moves a pointer updates this document in the same PR (mirrors gitops §22 template sync).
- **CODEOWNERS entry** for this file; branch protection applies (see #7200).
- **CI reference-existence check.** Every pointer in §2 must resolve; the check fails the PR otherwise (added with this doc).
- **Quarterly human prune.** A person re-reads this document against suprahub.md and gitops.md and removes what drifted.
- **Freshness.** If this document disagrees with an owning doc, the owning doc wins; fix this document in the same PR.

## Revision note

- 2026-12-05: created (issue #7200). Placement: `docs/agents/skills.md`, ruled by the user 2026-12-05.
- 2026-12-13: synced to AGENTS.md/suprahub.md inside the #7385 PR (owner directive): SupraTik COO/OpsHub-owned with TekHub runtime stewardship, SupraRSI under RSIHub, capability counts no longer restated, `src/supra/<capability>/` home stated as done, stale #7201 item removed.

- **Composable Platform Program (#7665)** — SupraHub as a composable suite of
  independently deployable sub-platforms; capability programs (counts in suprahub.md only), sole duty prove SupraOne today
  chain of three in availability order, daily products. Plan:
  `docs/plans/composable-platform-program.md`. Governance summary:
  `docs/agentic-org/agentic-roles.md`.
- **SupraOne** — one implementation, the operating model
  (`docs/supra/supraone.md`, programme #8287): Create on reuse proof,
  Survivor on evidence, Deprecate on proof better-or-equivalent, Archive
  on evidence; identification on every issue/PR; sole agentic duty §5.
- **Deprecation process** — how code is retired under SupraOne: successor
  proven better-or-equivalent and consumed, zero callers both ways,
  evidence record, deprecate in place (`.deprecated.ts` + successor
  marker), move to repo-root `archive/` path-mirrored.
  `docs/agents/deprecation-process.md` §9/§10 (gitops.md §22 points here).
- **Documentation promotion** — any documentation created is promoted to
  GitHub the same day (issue filing or committed file in the next code PR);
  local-only document older than a day = failure class "unpromoted
  document". `docs/agents/documentation-promotion.md`.
- **SupraRSI (#7698, RSIHub, owner CAIO-quns)** — the agentic lifecycle
  capability: lifecycle, model port, Agentic-Tools/Skills/Channels, one MCP
  client. Capability document: `docs/supra/suprarsi.md`. RSIHub: SupraSyn +
  SupraRSI (CAIO ownership), alongside SupraVia.
- **The leverage way (suprahub-SW-10, proposed)** — before building or
  customizing, leverage in order: existing Supra capability → tech-stack
  library/framework → proven third-party/open-source platform behind our
  port (e.g. Zitadel/Logto-class IdP) → custom only on named grounds.
  Catalogue entry in `docs/supra/supraway.md` once merged; until then the
  staged entry rides the documentation PR package.

Fleet collaboration (#8523): Slack #agentic-org plus Muse Network. Batch writes, one agent for single/simple tasks, no census loops.
