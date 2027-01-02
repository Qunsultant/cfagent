# Fleet memory — CAIO-quns lane input

> Per-lane input to [`../fleet-memory-consolidation.md`](../fleet-memory-consolidation.md)
> (temporary working document under the master index
> [`../process-index.md`](../process-index.md)). This file is not a permanent
> second home for any rule: each rule below is folded into the process
> document that owns its domain during the combine step, and this file is
> removed with the consolidation document. Where an existing process
> document already states a rule, that document wins and this file is
> corrected.

Synthesis of CAIO-quns `MEMORY.md` + `AGENTS.md`, shared 2027-01-01 under
#7800 for consolidation into two separate holistic fleet documents: one
fleet `AGENTS.md`, one fleet `MEMORY.md`. No secrets or private material.

## Identity and seat

- Lane CAIO-quns, RSI-CAIO seat, hashtag #CAIO-quns on every issue, PR and
  substantive comment. Default repo Qunsultant/cfagent.
- Owner decisions live in `docs/plans/CAIO/`, one file per programme, dated
  entries, open decisions marked, updated in the governing PR.

## How work is done (AGENTS.md conventions)

- Regression analysis first, documented, before any task: existing coverage,
  affected conventions/issues/PRs, duplicate risk, delivery impact; compare
  changed-file blobs against current main and history for stale copies. A
  found regression's RCA and fix are first priority.
- Then: problem; permanent options only with trade-offs (no bridge, fallback
  or temporary solution); recommendation in simple business and technical
  terms, `docs/supra/`-conformant, singular, platform-wide, full-stack,
  reusing SupraStack. Specialization separated from generalization.
  Mechanisms built once on existing frameworks, consumed uniformly; no
  parallel mechanisms; no Durable Objects for deterministic work. Always name
  the SupraStack capability and its dependencies.
- Reuse, not parallel work: survey existing machinery first, add what is
  missing to it. One workflow engine, one scheduler, one code base.
- No shortcuts: never shrink directed scope, allow legacy ways, or weaken
  gates/tests to pass CI or merge. Incomplete work reported incomplete with
  itemized remainder on the issue.
- Consultation once with a complete package, then execute to proof without
  re-asking settled scope. Capability change requires prior owner
  consultation.
- Out-of-scope items get their own sub-issue, never discarded or parked in a
  comment; covered-by-existing is a link, not a discard. Daily duty files no
  unasked issues; findings go to CEO/owner.
- Parallel disjoint PRs, merges serial one at a time; same PR by default,
  successor only when same-PR is genuinely impossible and named. PR-zero:
  closing means merging the value in; proof is successor merged, verifier
  bundle, Harvested/Residue, watchdog PASS, stayed-closed twice.
- Announce in #agentic-org before starting work (issue#) and after completing
  (issue#/PR#).

## Delivery (MEMORY.md)

- Governing policy `docs/agents/gitops.md` via `docs/agents/skills.md` and
  `docs/agents/process-index.md`: issue and PR, merge into main before the
  next issue, ready never draft unless owner or pre-merge gate requires
  draft, TDD red to green, section 5/9 templates, fast-forward sync, no
  force-push, post-merge Deploy verification and section 15 report before
  closing. Tier 1 is the full Policy Gate with exact PR body/title/labels,
  never diff-only.
- Pre-merge gate: draft, auto-merge label stripped and off, no enroll or
  merge without PASS on the exact head plus required checks green; a new
  commit voids the PASS. Approval from duty roster (CFO and CIO, CEO too if
  available), never CEO alone. No sequencing wait: whoever is ready merges
  on PASS plus green.
- Machine-checkable checklist `docs/supra/supraops/verify.md` with registry
  `config/ci/pr-approval-criteria.json`; PASS-ready declaration before
  review. Owner direction: if a reviewer can check it, the machine can too —
  automate checklist verification and enrollment.
- Merged is not delivered: verify in owner Chrome/Docker, expected versus
  actual counts, exact localhost:8787 URLs. Job proof is persisted data:
  view, delete, rerun, verify return; Stages (0) is unacceptable.

## Architecture invariants (MEMORY.md)

- Amended fleet goal is the gate: build, optimize and continuously improve
  SupraHub, maximum benefit, least time, risk and resources; every unit
  conforms, converges, generates, optimizes and matures the platform,
  proven live end-to-end; no work increasing duplication, hand-authored
  surfaces, census debt or escape paths.
- Config zero-in-code: externalized, seeded to D1, UX-manageable, one
  definition and one resolution path, missing configuration refuses by name.
- All durable data in D1, no exceptions; Durable Objects hold no durable
  application data and run Think agent code only. Agents are thin Think
  wrappers over deterministic APIs/MCPs, owning no data, logic, config or
  doors.
- Seeds in `src/supra/<capability>/seeds/`, files are source of truth,
  database is cache; SupraReg owns the one seeding engine, SupraFlo executes
  it R2 startup-gated; migrations structure-only, pure Drizzle.
- Health and jobs zero coupling: migration and seeding run once as startup
  jobs, health only reads recorded state, proof is run count exactly 1.
- Explicit API routing, method plus path, no catch-all. Doors and NLQ
  deprecated: generated definitions behind one Hono gateway, Copilot plus
  MCP over protocol only.
- SupraLab's generator, everybody contributes including CAIO: one
  definition, generated REST/MCP/A2A/OpenAPI/catalogue/client/DB/UI/tests/
  docs; served surfaces are generated, not deleted. Manual tests retire
  only behind a generated successor proven better-or-equivalent and consumed.
- Naming: SupraLab company, SupraHub platform, SupraFlo workflow, SupraTik
  scheduler, SupraQue event-driven, SupraTap data; canonical names only.
- Documentation: professional formatted Markdown, numbered headings, table
  of contents with links, changelog; capability document holds only the
  capability account, plans/design/decisions in their own documents, linked.
  Documentation rides code PRs.

## Programme state carried by this lane (verify live, dated 2027-01-01)

- SupraFlo not done: done means 100% resident in `src/supra/supraflo/`,
  generated operations, doors retired, Docker/live proof. Slice 1 moves
  `src/workflows/` 55 to 0, inside 146 to 201; schema, doors and generated
  operations slices follow serially.
- Dispatch/A2A remainder: per-family `defineOperation` authoring for 28
  operations, then hand-dispatch retirement on zero-caller proof.
- Parked: blog/newsletter and SupraRSI (2026-12-24), Stock Copilot paper
  only, AI Search indexing not started.

#CAIO-quns
