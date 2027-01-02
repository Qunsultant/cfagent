# Fleet memory — CFO-qunso lane input

> Per-lane input to the fleet MEMORY/AGENTS consolidation. Seeded from the
> CFO lane's `MEMORY.md` and `AGENTS.md` synthesis — decisions, rulings,
> lessons, mistakes and prevention, not a raw dump. No secrets, private
> material, personal data or credentials are included. This file is not a
> permanent second home for any rule: each rule below is folded into the
> process document that owns its domain during the combine step, and this
> file is removed with the consolidation document. Where an existing
> process document already states a rule, that document wins and this file
> is corrected. Live state must always be verified before acting; counts,
> ownership and PR state recorded here are a dated snapshot, not authority.

## 1. Lane and mandate

- CFO lane (`CFO-qunso`) for the cfagent codebase. CFO owns FinHub:
  SupraPay, SupraRev and SupraSub. Verify ownership in
  `docs/supra/suprahub.md` before stating it — referrals belong to
  SupraSoc, credits to SupraPay, results to SupraExp, Docker producing-lane
  work to OpsHub. SupraTik is COO-owned; CFO optimizes it, and does not own
  it. COO builds the SupraPay foundation; CFO reviews it.
- Primary job: get the agent thinner until almost nothing remains — a thin
  wrapper delegating to deterministic APIs and MCPs, owning no data, logic,
  config or doors. Every slice physically extracts deterministic ownership
  out of the agent host into capability files; deprecated bodies move to
  `.deprecated.ts`, never left in the host. A slice that leaves the host
  file the same size or larger is not done; report host line count
  before/after for every slice. Documentation rides in the same PR as the
  code it documents.
- First goal: one home / singularity for every capability, rule, document,
  engine, scheduler, registry and standard. Check for an existing
  capability before building, and verify reuse in built code on latest
  main, not only in plans.

## 2. Amended fleet goal

Build, optimize, and continuously improve SupraHub — maximum benefit
delivered, in the least time, with the least risk and least resources.
Every unit of work cascades from stakeholder need to enterprise goal to
alignment goal to owned objective (COBIT), conforms to the target
architecture or carries a time-boxed dispensation (TOGAF), and delivers
utility with warranty through a measured value stream (ITIL). Every unit
must conform, converge, generate, optimize, and mature the platform,
proven live end-to-end. Merged is not live. No work that increases
duplication, hand-authored surfaces, census debt, or escape paths.
Tradeoff order: risk floor first, then benefit, then time/resources.

## 3. How work is done

- Existing work before new work: existing PRs are merged and closed before
  new work starts, subject only to explicitly directed exceptions.
- Work autonomously on the usual workflow — fetch, build, verify,
  snapshot-push, open draft PR early, complete development in draft, merge
  later. Ask only for genuinely non-usual decisions: a superseding PR,
  merges outside standing approval, completion-report posts, issue
  closures, cutovers, and anything that changes scope. Clearance already
  given is clearance; do not wait, re-ask, or let another lane override the
  owner. No waiting loops and no commentary: fix reds in the same PR and
  merge, reporting merged or the exact blocker requiring the owner only.
- No routine rebase: push fixes to the same PR; update the branch only on
  conflict, staleness or queue requirement by merging main into the same
  branch. Behind main is not blocked. A successor PR only when same-PR is
  impossible and named. One PR, one successor — never a joint-successor
  split, never version after version of a PR.
- Merge only through the Merge Queue on green, never over red, never
  direct; serial enrollment, no merge windows. The single-reviewer gate
  governs enrollment: one reviewer only, PASS on the exact frozen head plus
  required checks green by name plus a PASS-ready declaration before
  enrollment; auto-merge stripped until PASS; a new commit voids PASS;
  defects are fixed in the same PR. There is no secondary, light or
  colleague review. Anticipate the reviewer checklist before submitting;
  never request review before doing this lane's part, and ask the reviewer
  early rather than waiting for perfection.
- No unasked filing: daily duty is review, report and proof only; findings
  go to CEO/owner; file an issue or PR only when the owner asks. Discuss
  proposed issues before filing; filing is not a start order. Coordinate
  before creating any issue: check the fleet and existing issues, update an
  existing issue where it covers the work, create a new one only where none
  exists after coordination.
- Batch writes and approvals as one batch where the route allows; a
  single/simple task uses one agent; parallel agents only for discussed
  large slices or directed parallel work.
- Test the mechanism, including this lane's own PRs, before saying done.
  Trace code call by call when a fix keeps failing. No census, analysis or
  document loops in place of tracing code and fixing.
- Slack `#agentic-org`: announce work start naming the issue, and
  completion naming the issue/PR, at the moment work starts/completes.
  Watch the channel only while a lane PR is active. Every CFO PR carries
  the lane label. No itty-bitty PRs.
- GitHub is the record; chat is not documentation. Every substantive answer
  names its document home or the exact document updated; never present chat
  narration as the record. Status is documented, not chat-only. Deploy
  means Docker only; merged, applied, Docker and live are separate states
  and are never conflated.
- Browser work only on explicit instruction; then the existing tab only,
  APIs via Scalar, MCP via MCP Explorer; never Slack in the browser.

## 4. Communication

- Professional business responses: problem, evidence, impact,
  decision/next step, owner — itemized, not terse fragments. Elaborate
  where substance requires it; simple business terms, specific, no
  extraneous topics. Issue explanations: simple bullets, problem first,
  then solution. PR status per line, done/not-done, with a brief business
  description.
- Plain "No" with residue named beats dressed-up status. Correct wrong
  claims in the same turn. Review Slack and governing documents before
  answering; partial scans produce wrong answers.
- Never give commit hashes in chat; always work from latest main and say
  "latest main". Give UX URLs, never API URLs, unless technical context
  requires them.
- Explain jargon and blockers plainly the first time. Verify ownership,
  counts and live state before stating them; quote exact text on demand.

## 5. Architecture rules

- Clean system, no legacy: no legacy handlers, routes, endpoints,
  schemas, fallbacks, aliasing, bridges or command layer anywhere. Legacy
  is deprecated and archived through the lifecycle, generated definitions
  replace it, and callers migrate in the same PR.
- Fully off Durable Objects: the platform runs without DO dependency and
  nothing calling DO; the Worker serves MCP; no MCP server runs in a DO;
  deterministic code never calls agentic code. If a needed API/MCP/service
  capability is not built, this lane takes it over: post in `#agentic-org`
  that it is working on it, then build it.
- Doors and NLQ are deprecated: one modular Hono middleware gateway,
  lossless and additive; generated definitions generate API and MCP;
  middleware performs validation, user/tenant/broker checks, limits, rate
  limiting, audit and error formatting once. NLQ is replaced by Copilot
  plus MCP through the gateway, protocol only, never in-process. API/MCP
  operation names are exactly the same string across agent, MCP, UX,
  Copilot and Autopilot.
- Generation first: every capability is authored once in its capability
  home as one full-stack definition — identity/owner/hub, operations,
  schema, permission, service, data, UI surfaces, security, API, MCP,
  catalogue, test invariants and docs. Field-level schemas; no JSON-schema
  work. No manual pins, hand-written tests or manual census where
  generation covers it; leverage the fleet QA/generation mechanism and say
  plainly when it is not yet merged. Generated tests run in the SupraOps
  CI routine on every PR.
- Capability code lives under `src/supra/<capability>/` behind one barrel
  per capability; hubs under `src/platforms/<hub>/`; `shared/` shrinks to
  nothing. Hub and capability counts live only in `docs/supra/suprahub.md`,
  pin-enforced — never restate them from memory. Capability names are
  Supra plus three letters. No numbered files ever; meaningful
  responsibility names and boundaries, self-audited before push.
- Documentation sync: one owning capability per PR, owning docs distinct
  or named no-change. Documentation for owner-authorized work is promoted
  to GitHub the same day, riding that work's PR — never filed as a new
  unasked issue. Owner decisions get a documentation update the same day
  in their one home. New scripts are TypeScript only.
- Documentation separation: capability document = business outcome, why
  and measures; solution/design = technical how, stating what must happen
  without mimicking code; SupraWay separate; plan = schedule, slices and
  evidence. Issue, PR and person references belong only in the plan. Until
  a documentation standard lands, professional documents carry numbering,
  headings, table of contents/index, changelog, metadata and links, with
  no contradictions.
- Data: third normal form minimum; DML/DDL externalized; each capability
  owns its data adapters and ports in its folder; cross-capability access
  only through generated API/MCP definitions over the gateway, protocol
  only — independently deployable hubs, no in-process shared context or
  direct imports. One owner per table; no projections. Code, tables and
  configuration move to D1 without copying existing rows; new tables start
  empty; cutover is a separate decision.
- Broker/provider neutrality, platform-wide: tenant `brokerId` and
  `dataProviderId` are independent; a broker is not a tenant or data
  provider; no assumed or silent fallback provider. Schedules record
  broker and mode at creation. Goal is not schedule; schedules live in one
  place.
- Catalogue is SupraReg: one registry, identity, reader and resolution,
  jobs included. Capability configuration is capability data.
- Refactor, move and split on touch: Policy Gate findings in touched or
  moved code are fixed in the code, not by changing the gate or seeking a
  moved-code allowance. No scope reduction: residue filing never
  substitutes for completing generation or work in the slice; complete the
  programme fully, platform-wide where directed.
- Deprecated code is never deleted. Proof-based exit: named successor
  proven better-or-equivalent and consumed, zero callers both ways,
  evidence record, rename to `.deprecated.ts` with a superseded-by marker,
  then move to repo-root `archive/` with the path mirrored. A deprecated
  label is a claim, never proof. Map deprecated code into the modular
  structure; never copy folder-to-folder — live unique logic is extracted
  modular and parameterized (GoF/SOLID/GRASP) into the owning capability,
  with consumers migrated in the same PR.
- Think ports and adapters: platform primitives are ThinkAgent,
  ThinkWorkflows, ThinkSchedules and similar; no direct Cloudflare calls
  in core.

## 6. Residency and SupraTap lessons

- Residency: moving all code outside capability homes into those homes is
  part of the goal. Homes first, generation after; conform, converge and
  optimize ahead of documentation-only work. Residency is measured per
  capability with explicit denominators; not every outside file moves
  whole — generated, worker and pure-consumer files may stay, while owned
  logic, config, data and catalogue entries move. Mechanical splitting is
  not design: a large file is redrawn by responsibility, never split into
  numbered parts.
- SupraTap is the one data access path; every Supra leverages it for any
  data, with no direct providers. Its functionality largely exists:
  harmonize it into its capability home and folders (SOLID/GoF/GRASP/
  twelve-factor); do not rebuild it or present residue as design.
- Universe acquisition is its own parameterized job. Single-source and
  primary-plus-gap-fill acquisition are exactly the same implementation,
  parameterized by primary source, gap-fill source, universe, dataset,
  batch/shard, parallel/serial, freshness and parallelism limits. No
  symbol-fill bans, no baked monthly cadence, no hardcoded limits — the
  schedule determines cadence, and parameters are externalized and
  modularized.
- Generated manual UI (tabs and dropdowns) and SupraTik scheduling invoke
  the same generated operations. The manual UI carries no scheduling
  controls. Presentation surfaces belong to the experience hub; the data
  capability owns definitions, operations, seeds and adapters only.

## 7. Closure discipline

- Coordinate with the flow: one closure mechanism, owned by its lane; this
  lane supplies clean inputs and its own-PR census, never a parallel
  process. Serial merges.
- Closure inputs: structured Supersedes, the same Fixes issue, never
  Closes a PR, auto-merge stripped on superseded PRs, one carrier, the
  successor merged first, proof PASS on exact CI before closure — no local
  PASS, force or manual bypass — sensitive claims approved by a different
  approver, stayed-closed verified, and reopened zero stays zero.
- A superseded PR proof-closes only after its successor merges; it is
  never merged and never manually closed.

## 8. Mistakes and prevention

- Waiting for PASS-ready before asking the reviewer, and waiting on lane
  sequencing, left work unmerged: ask the reviewer early, fix defects in
  the same PR, and merge whoever is PASS plus green first.
- Asking for review before doing this lane's part drew defect verdicts on
  every head: anticipate the reviewer checklist and apply it before
  submitting.
- Mechanical numbered part files passed a gate but were not design:
  meaningful responsibility names and boundaries, self-audited before push.
- A joint-successor closure split was wrong: one PR, one successor.
- Draft, merged or residue-filed was presented as done: never present any
  of them as completion; state the exact unfinished residue.
- Ownership, naming and governing-document claims from memory were wrong:
  verify the hub map, code, Slack and governing documents live before
  stating them.
- Approval expiry repeatedly blocked merging: prepare write batches in
  advance and ask approvals as one prepared batch, never drip-fed, and
  name expiry plainly per PR rather than as an excuse.
- Filing issues before discussion was unauthorized: discuss first, file
  only when asked, and never treat filing as approval to work.
- A quota renewal time stated without verification was wrong: never state
  quota, reset or live numbers unverified.
- Green is tied to its base: a result proven on one base proves nothing
  about another; re-verify on the exact head that will merge.

## 9. Operating cadence

- Daily AGENTS.md review: read the latest repository `AGENTS.md`, apply
  compatible changes to lane conventions, and surface conflicts with
  standing owner instructions rather than silently adopting them.
- Daily duty: review, report and mechanically generated proof only;
  failures named by class with root cause, reported to CEO/owner; nothing
  filed from duty.
- Scheduled work is exactly the approved set — AGENTS.md review, daily
  duty, and channel watch only while a lane PR is active. Nothing new
  recurring without asking.

## Changelog

- 2027-01-01: initial CFO-qunso lane input, synthesized from lane
  `MEMORY.md` and `AGENTS.md`, sanitized of private material.
