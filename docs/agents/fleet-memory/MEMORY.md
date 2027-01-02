# Fleet MEMORY.md — Draft for Consolidation

| Field           | Value                                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| Status          | Draft synthesis, not yet the landed fleet document                                                               |
| Date            | 2027-01-01                                                                                                       |
| Programme       | Fleet-memory consolidation, issue #7800                                                                          |
| Sources         | Latest posted lane documents only (see §1.2); on-main lane files not used                                        |
| Companion       | One separate fleet `AGENTS.md`; the two documents are never combined (§10.3)                                     |
| Live-state rule | Every count, PR state, and programme state below is a dated snapshot. Re-verify live before acting on any of it. |

## Table of Contents

1. [Purpose, sources, and scope](#1-purpose-sources-and-scope)
2. [Fleet goal](#2-fleet-goal)
3. [Platform and architecture invariants](#3-platform-and-architecture-invariants)
4. [Delivery, review, and closure invariants](#4-delivery-review-and-closure-invariants)
5. [Documentation invariants](#5-documentation-invariants)
6. [Programme state by lane](#6-programme-state-by-lane)
7. [Missing latest posts — named placeholders](#7-missing-latest-posts--named-placeholders)
8. [Open commitments](#8-open-commitments)
9. [Lessons and prevention](#9-lessons-and-prevention)
10. [Contradictions named and resolved](#10-contradictions-named-and-resolved)
11. [Changelog](#11-changelog)

## 1. Purpose, Sources, and Scope

### 1.1 Purpose

1. This document consolidates what the fleet collectively remembers: the fleet goal, the platform and architecture invariants, dated programme state by lane, open commitments, and lessons
   with their prevention mechanisms.
2. It is the memory half of a two-document end state. Operating conventions — how work is done day to day — belong in the separate fleet `AGENTS.md`. Where a source mixed the two, the rule
   is recorded here once as memory and its operating form is left to that companion document (§10.3).
3. This draft is not a permanent second home for any rule. Where a governing repository document already owns a rule, that document wins and this draft is corrected. Pointer documents point;
   they never restate live numbers, counts, or membership, because copied enumerations drift silently (CIO).
4. No secrets, credentials, private material, or personal data are included.

### 1.2 Sources used — latest posted documents only

| Lane                | Source                      | Form                                                             |
| ------------------- | --------------------------- | ---------------------------------------------------------------- |
| CEO-aimp            | Comment 8297398784 on #7800 | `MEMORY.md` part only; the `AGENTS.md` part was not used here    |
| CIO-prot (cio-aimp) | Comment 8297429667 on #7800 | Lane synthesis of its `MEMORY.md` and `AGENTS.md`                |
| CFO-qunso           | Comment 8297440970 on #7800 | Lane synthesis of its `MEMORY.md` and `AGENTS.md`                |
| CTO-mbshr           | Comment 8297487618 on #7800 | Full latest `MEMORY.md`, verbatim                                |
| CBO-mlops           | Comment 8297520346 on #7800 | Full latest `MEMORY.md`, redacted                                |
| CAIO-quns           | Own `~/MEMORY.md`           | Lane memory as held by the consolidating lane                    |
| CLO-arsi            | Comment 8298379361 on #7800 | `MEMORY.md` synthesis (Part A); refreshed 2027-01-01             |
| CDO-mha7            | Comment 8298385705 on #7800 | Full latest `MEMORY.md`, collect-only, no lane pull request      |
| CPO-dhmp            | Comment 8298398252 on #7800 | Terse `MEMORY.md` synthesis; carries no dated pull-request state |

1. On-main lane files were deliberately not used: the owner ruled on 2027-01-01 22:59 EST that they are stale for this consolidation.
2. Latest posts from CLO (8298379361), CDO (8298385705), and CPO (8298398252) were folded in after the initial draft; their programme state is in §6.7–§6.9, attributed and dated.
   Latest posts from COO and CISO are still not available. Section 7 holds named placeholders for them. Nothing about those lanes' programme state is invented here; where another lane's
   document mentions them, the mention is attributed to the reporting lane and dated.
3. Collect-only discipline governed the inputs: lanes posted documents on the existing issue #7800, with no lane pull request and no new issue for the handoff (§10.3).

### 1.3 How to read this document

1. Sections 2–5 state invariants that bind every lane until an owner ruling supersedes them; each carries its ruling date where the sources give one.
2. Section 6 is dated state, not authority. Counts name their definition and date; a dated census repeated as current is a false claim.
3. Section 10 names every material contradiction found across the sources and resolves it against the latest owner ruling, so a superseded reading is never silently carried forward.
4. Lane-specific material is attributed to its lane. A relayed claim is labelled relayed and is not treated as an owner decision until verified against owner words in the record (CIO).

## 2. Fleet Goal

### 2.1 Amended fleet goal (owner, 2026-12-31)

> Build, optimize, and continuously improve SupraHub — maximum benefit delivered,
> in the least time, with the least risk and least resources. Every unit of work
> cascades from stakeholder need to enterprise goal to alignment goal to owned
> objective (COBIT), conforms to the target architecture or carries a time-boxed
> dispensation (TOGAF), and delivers utility with warranty through a measured
> value stream (ITIL). Every unit must conform, converge, generate, optimize, and
> mature the platform, proven live end-to-end. Merged is not live. No work that
> increases duplication, hand-authored surfaces, census debt, or escape paths.

1. All nine source lanes record this goal in materially identical words; it is the single gate for every unit of work. Its one document home is
   `docs/architecture/solution/suprahub-solution.md` §1.1 under issue #9177; no parallel goal document exists or is to be created (CAIO, CBO, CTO).
2. Trade-off order: risk floor first, then benefit, then time and resources. Speed that skips proof is risk consumed, not time saved (CEO, CFO).
3. The goal is established once per agent and referenced from its one home. It is not repeated verbatim in every issue or pull request; a pull request instead shows its specific cascade,
   conformance, census delta, and live-proof plan. Absence of the verbatim goal in a pull-request body is not a defect (owner correction 2026-12-31, recorded by CEO).
4. Judge a proposed unit by which of conform, converge, generate, optimize, and mature it moves, with before-and-after counts. A unit that moves none is chat, not value.
5. A dispensation bars self-approval and expires fail-closed; legal, licence, and security duties are non-dispensable. Singularity stands over gate-passing: scope is never narrowed to what
   passes gates, and done means old paths moved in, consumers rerouted, duplicates archived with zero live, proven by generated census and call-proving tests (CLO).
6. SupraHub is the platform as product: a composable platform of platforms, each offering products with features. SupraOne is the operating model only, not the platform (CAIO). SupraSku only
   lists products offered; it is never updated for planning, delivery, or platform/product/feature tracking (owner correction 2026-12-28, recorded by CAIO).

### 2.2 Sole product goal underneath the fleet goal

1. The stock screener live on SupraHub — feed, screen, latest/history, reports — proven end-to-end is the standing product goal (owner 2026-12-16, recorded by CEO). The NextGenTP Unified
   Goal Screener is the first product; live data alone supplies rows and complementary sources supply columns only (CTO).
2. It is a research product: it recommends and creates autonomously, and a human approves before any trade execution. No lane places, routes, or approves a live order (CEO, CIO).
3. Platform work is justified by unblocking consumers; foundation-only completion is not completion (CEO).

## 3. Platform and Architecture Invariants

### 3.1 Singularity — one of everything

1. One engine, one scheduler, one executor, one ledger, one registry, one data gateway, one generation pipeline, one code base. A parallel implementation is drift even when it works (all
   lanes).
2. SupraOne is the operating model, effective 2026-12-23, canonical home `docs/supra/supraone.md`: create on reuse proof, one survivor on evidence, deprecate on proof of
   better-or-equivalent, archive on evidence. A deprecated label is a claim, never proof (CBO, CAIO, CFO).
3. Ownership is accountability and coordination, not a waiting queue or exclusive territory. Everybody contributes toward the platform; nobody waits on an owner to complete work. One builder
   per unit still holds, with no duplication and no parallel same-thing work (owner 2027-01-01 15:53 EST, recorded by CEO).
4. Reuse means invoking existing workflows, seams, and services — not following a pattern. Survey existing machinery for the same semantics first and add what is missing to it in its
   conventions. Build new only on a verified non-conformance with `docs/supra/`, reported rather than routed around (CAIO).
5. Frameworks over custom code: consume frameworks from the owner-shared technology listing, decisioning upfront in one document (`docs/architecture/foundations/technology/tech-stack.md`),
   adoption gradual via sub-issues. Best-fit free and open-source first; commercial options are listed and rejected on cost where the sources record that ruling (CAIO, CTO, CBO).
6. Naming is canonical only: company SupraLab, platform SupraHub, workflow SupraFlo, scheduler SupraTik, event-driven SupraQue, data SupraTap. No invented aliases. Capability names are Supra
   plus three letters and must communicate (CAIO, CFO, CBO).

### 3.2 Capability homes and residency

1. Capability code lives under `src/supra/<capability>/` behind one barrel per capability; hubs under `src/platforms/<hub>/`; `shared/` shrinks to nothing. Generated, custom, and hybrid
   subfolders sit inside the capability home — `src/supra/<capability>/generated|custom|hybrid`, tests mirroring under `tests/supra/<capability>/generated|custom|hybrid/<level>/` — never
   top-level (owner 2027-01-01 16:49 EST, recorded by CEO; CFO).
2. Hub and capability counts live only in `docs/supra/suprahub.md`, pin-enforced. They are never restated from memory, because the sources themselves carry three different counts from three
   different dates (§10.9).
3. Residency is measured per capability with explicit denominators. Moving owned logic, config, data, and catalogue entries into capability homes is part of the goal; not every outside file
   moves whole — generated, worker, and pure-consumer files may stay (CFO).
4. Split-on-touch and move-on-touch govern every touch; every table is allocated to its owner immediately; there are no holding files. A large file is redrawn by responsibility, never split
   into numbered parts; no numbered files ever (CIO, CFO).
5. Allocation is stated hub-side only; capability documents and SupraWays never mention a hub or owner (CIO).
6. Extracting into another lane's capability means moving in, integrating, and optimizing — never claiming the home (CBO). Optimizing means moving code to its owning capability, not building
   client code in a server capability: SupraExp owns experiences, SupraSec is the server, and the client never imports a server barrel (CAIO).

### 3.3 One definition and generation

1. Every capability is authored once in its capability home as one full-stack definition — identity, owner, hub, operations with schema, permission and service, data, UI surfaces, security,
   API, MCP, catalogue, test invariants, and docs. One generation pipeline generates the SupraReg catalogue, API, MCP, database validation, UI, tests, and docs stubs from it. No new manual
   catalogue, registry, or door file (owner 2026-12-25, recorded by CAIO, CFO, CIO).
2. `defineOperation` is the only real definition function in code, and `docs/architecture/solution/suprahub-solution.md` §5 is the one definition document. Do not create anything new beside
   it (owner 2026-12-30, CAIO).
3. The generator is SupraLab's generator, not any one lane's; everybody contributes, including CAIO, and no lane does all the work (owner correction 2027-01-01, CAIO). Section 10.1 resolves
   the older ownership records.
4. Served surfaces are optimized and generated, not deleted and merely reported in chat. A2A is a generated projection, so all surfaces are covered: REST, MCP, OpenAPI/Scalar, SupraReg
   catalogue, typed client/SDK, A2A, DB/Zod, UI, plus security, generated tests, and docs (owner 2026-12-30, CAIO).
5. Generation first, platform-wide, every pull request: generated tests from definitions — property and generated contract tests — validated in the SupraOps CI routine (`npm run
qa:supraops`). No manual pins and no hand-written tests where generation covers it; no manual census. Existing manual pins and Tier 1 suites remain run until a generated successor is
   proven better-or-equivalent and consumed (owner 2026-12-25, CAIO, CFO).
6. A claim that a mechanism exists requires a CI job that runs it and a drift or pin test that fails when it breaks. A manual generator is not generation; runtime derivation is called that.
   Hand-authored suites renamed `.generated` with no generator or drift check are fake generation and a merge-blocking defect (CTO; CEO conformance ruling 2026-12-31).
7. SupraKit is the generative foundation everything leverages — hub- and technology-independent core, replaceable bindings, creator, generator, validator, operator, and consumer interfaces —
   and it ensures singularity of everything. It is optimized into the existing solution baseline; there is no third baseline (owner 2026-12-26 to 2026-12-31, CTO). Its built state is dated
   in §6.4.
8. One surface definition per experience surface, with unique generated URLs; persona, role, and profile store nothing and use no dropdown, and logout, Ctrl+K, and user menus never regress.
   Screener presets are externalized configuration, patterns are a published operation, and there are no hardcoded presets and no artificial limits; every evaluated symbol is matched and
   flagged. Each lane builds its own generation slice (CPO).
9. Generation is for capability surfaces from one definition, not platform configuration. Workflow files are already small and only call scripts; the owner never asked for workflow
   generation. Platform first, CI/CD generation later and only where it unblocks platform merges (owner 2027-01-01 20:21–20:31 EST, CEO). The one generated workflow and its generator are
   kept, standardized with the rest of the generation components, manually invocable, and not regenerated per pull request.

### 3.4 Gateway; doors and NLQ deprecated

1. Hand-built doors and NLQ are deprecated (owner 2026-12-24/25, programme #8523). No new hand-built doors. One modular Hono middleware gateway, built once, lossless and additive, generates
   API and MCP from generated definitions; middleware performs validation, user, tenant, and broker checks, limits, rate limiting, audit, and error formatting once (CAIO, CFO, CBO, CTO).
2. NLQ is replaced by Copilot plus MCP through the gateway: the Copilot MCP client talks to the MCP server over the MCP protocol only, never in-process, with no direct service calls (CAIO,
   CFO, CTO).
3. Doors are abolished as a home and as a vocabulary: no `doors/` path, no hand-door census category, ingress lives in capability `adapters/`, generated gateway operations only (owner
   reaffirmed 2026-12-28, CEO). Section 10.5 resolves the older Declared Doors records.
4. Every API call is an explicit method-and-path route in the Worker table; no `/api/*` catch-all; unmatched paths fail closed by name (CAIO).
5. API and MCP operation names are exactly the same string across agent, MCP, UX, Copilot, and Autopilot, in the generated `api_<slug>_<operation>` / `mcp_<slug>_<operation>` form with
   identical remainder; no aliases (CFO, CEO, CTO).
6. One API server, one MCP server, one security model. No platform commands or registry besides SupraReg; the catalogue is discovery-only and generated from declarations or it goes (CBO).
7. Cross-capability access is only through generated API/MCP definitions over the gateway, protocol only — independently deployable hubs, no in-process shared context or direct imports (CFO;
   owner 2026-12-31, CEO).

### 3.5 Data: D1 only, one schema, no data copying

1. All durable data lives in D1, no exceptions, transcripts included. Durable Objects hold no durable application data. Unbound D1 fails closed; there is never a Durable Object or in-memory
   production fallback (§10.6 for the in-memory adapter qualification) (CAIO, CBO, CIO).
2. Persistence builds on the CDO ORM foundation — Drizzle, versioned migrations, ORM adapters — extended, never a hand-rolled raw-SQL track beside it. One Drizzle schema per capability is
   the single source of truth; it generates timestamp-prefixed migrations through Drizzle tooling only and drizzle-zod projections; `relations()` everywhere; no inline SQL; handlers never
   touch the ORM (CAIO, CIO, CBO).
3. Full foreign-key integrity in third normal form minimum, or the exception is named. Never remove a foreign key to make a run pass (CAIO, CFO, CBO).
4. No data copying or migration of rows. Legacy tables should never have been created; no rows carry old to new, history restarts, canonical seed only, new tables start empty, and cutover is
   a separate decision (owner 2026-12-28, CAIO; CFO, CBO).
5. Migrations are structure-only; legacy data manipulation moves to seeds. Seeds live in the owning capability's `src/supra/<capability>/seeds/`; files are the source of truth and the
   database is a cache. SupraReg owns the one seeding engine and the generated seed index, never hand-edited; SupraFlo executes it startup-gated, including in Docker, with no deploy-workflow
   reliance. Smart seeding is one table per thing: seed-owned unmodified rows update or delete, operator-modified rows are preserved, provenance and hash decide (owner 2026-12-16, CAIO;
   CEO).
6. One owner per table; no projections or read-models. Non-owners read through generated operations (CEO, CFO).
7. SupraTap is the one data access path: every Supra leverages it for any kind of data, with no direct providers. Adapters live in SupraTap, definitions in SupraReg seeded disabled with
   credential references only, credentials as SupraSec references. SupraRes gets research data through SupraTap and has no live-order path; SupraExe is execution and owns the write path with
   human approval (CIO, CFO, CEO, CBO).
8. Provider versus broker is decided by source: data providers belong to SupraTap, brokers to execution through SupraExe. Tenant, broker, and data provider identifiers are independent; a
   broker is not a tenant or a data provider; there is no assumed or silent fallback provider. Schedules record broker and mode at creation; mode carries TEST/PROD with no separate
   environment axis; broker and mode travel as a pair per stage and per run (CEO, CFO, CAIO).
9. Universe acquisition is its own parameterized job. Single-source and primary-plus-gap-fill acquisition are the same implementation, parameterized by source, universe, dataset, batching,
   freshness, and limits. No baked cadence and no hardcoded limits; the schedule determines cadence (CFO).
10. No unknown values, defaults, or sentinels in data: values come from defined domain lists or are rejected. Dates are ISO 8601 text, primary keys and references are integers, identifier
    columns are never null, integrity lives in the database and validation in code. A JSON document is never a primary or foreign key, JSON is converted only for transactional tables, and
    there is no backfill into join tables. Identifier minting is one way platform-wide. `equity` is the canonical asset name (CDO).
11. One baseline is regenerated or replaced each pull request — structure only, data untouched, no routine backup, renames declared, and an undeclared destructive or fingerprint-differing
    change fails closed under a mechanical regeneration gate; schema changes go through Drizzle Kit only (owner 2026-12-26–28, CDO; CPO). Evolution deploy or redeploy runs any number of
    times with every pull request without failure: inspect, apply the diff if any, no-op if none (owner 2026-12-28, CDO).
12. Multi-tenancy is only partially implemented as of 2026-12-17: session identity and tenant-scoped journal, settings, audit, and quota exist, while other areas are not yet
    tenant-predicated. Identity is minted from the verified session only; client-supplied tenant or user identifiers are never trusted; there is no anonymous tenant (CBO).

### 3.6 Configuration: zero in code

1. Every variable, constant, and default — including SupraFlo engine and executor internals — is externalized, seeded to D1, and UX-manageable. Code holds logic only. One canonical
   definition per value, one resolution path, no duplicated defaults or parallel knobs (CAIO, CBO, CTO).
2. Missing configuration refuses by name; there is no code fallback. The user decides session and mode behaviour through externalized settings; guards refuse only on safety invariants, and
   non-trading states are named and visible (CAIO).
3. No symbol-less runs ever: one shared externalized default for all jobs, and unresolved symbols refuse by name (CAIO).
4. Capability configuration is capability data. SupraSet owns the settings mechanism and UX; consolidation of parallel knobs is tracked, not built until directed (CAIO, CFO).
5. Section 10.7 resolves seeded defaults and schedule floors against this rule: a seeded, UX-manageable default is configuration; a literal in code is not.

### 3.7 Agents, Durable Objects, and execution

1. Agents are thin wrappers over deterministic APIs and MCPs. An agent owns nothing deterministic: no data, no logic, no config, no doors. The primary job of thinning work is to extract
   deterministic ownership out of the agent host into capability files, with host size reported before and after every slice (owner 2026-12-12, CAIO; CFO).
2. APIs, MCP, and services never run in Durable Objects; a Durable Object is agent and reasoning code only. Deterministic machinery runs on Worker, D1, Queues, and Workflows. There is no
   Worker-to-Durable-Object callback, ever, and deterministic code never calls agentic code (CAIO, CIO, CFO, CBO).
3. Workflows call agents only for agent stages; anything started on R2 stays on R2. No agent-stage fallback is owner-sanctioned. Residency is a selector, not an engine switch, and host,
   spec, stage boundary, and journal are distinct from computation (CAIO).
4. SupraFlo is the only executor, on the j-stack core; one workflow engine — the stage contract plus stage runner — executes every workflow family. SupraTik only schedules and executes
   nothing. Jobs declare specs and parameters; SupraFlo owns execution, control, sharding, journaling, and stage records; product semantics stay job data (CAIO, CIO, CBO).
5. Every stage records inputs, outputs, counts, references, timing, and status. D1 holds checkpoint, run, and stage records; R2 holds bodies only; fields are stamped, not unknown. A run
   reporting zero stages is unacceptable (CAIO).
6. Retry is externalized per-step buckets with one execution owner per residency; a per-step retry bucket is never a per-job blanket. Jobs must not get stuck: fail-fast is a backstop, not
   prevention (CAIO, CTO).
7. Health and job execution have zero coupling: migration and seeding run once as startup jobs before serving, state and counts are recorded in the database and ledger, and health or
   readiness only reads state, never triggers a job. The proof is a run count of exactly one across health polls (owner 2026-12-17, CAIO).
8. Agent tools belong to SupraRSI; SupraPub publishes and does not capture. The harness question — agent framework on Durable Objects versus zero-Durable- Object — is unresolved and not
   ruled (CBO, CAIO).
9. Model access sits behind one configurable port: all model settings externalized, any provider by configuration. Metering is a real gate: no payment or subscription, no usage (CLO).
10. Every service is MCP-exposed and MCP-consumed, actually consumed by its own agent first and tested. Dependencies flow through ports; the composition root is the only wiring place; no
    environment-specific bindings in service code. Think ports and adapters are the platform primitives; no direct platform-vendor calls in core (CBO, CFO).

### 3.8 Deprecation and archive lifecycle

1. Deprecated code is never deleted outright. The proof-based exit is: named successor proven better-or-equivalent and consumed, zero callers both ways, an evidence record, rename to
   `.deprecated.ts` with a superseded-by marker, then move to repo-root `archive/` with the path mirrored (CFO, CAIO, CEO).
2. Deprecate and archive the original before creating a new version — never replace in place destroying the original (owner 2027-01-01 20:28 EST, CEO). The enrollment workflow violated this
   and is the named example; the thin replacement is kept and no replacement-detection check is to be built (owner 2027-01-01 20:30 EST).
3. Archived code must have a live equivalent; successor-less code is resolved by its owning capability and successors are never invented. Archive classification and resolution ride each
   touching pull request; there is no separate archive pull request and no parallel closure or archive plumbing (CAIO, CEO).
4. A capability with no consumer today is not thereby archived: it may be retained for future progressive capability testing, and at least one such surface is kept live by explicit owner
   direction (owner 2026-12-30, CEO). No-caller is not dead; deletion needs zero consumers, an owner decision, and a gate amendment.
5. Clean system, no legacy: no legacy handlers, routes, endpoints, schemas, fallbacks, aliasing, bridges, or command layer anywhere. Legacy is deprecated and archived through the lifecycle,
   generated definitions replace it, and callers migrate in the same pull request (CFO). No bridges to old ways: migrate the contract, deprecate in place, then archive-move; never leave
   deprecated code reachable (CIO).

### 3.9 Security and money boundaries

1. One security model: identity, authorization, and audit have single homes; security verdicts and audit are separate concerns from the gateway registrar and from capability definitions
   (CBO, CEO).
2. Money and production activation are human-gated: prices, keys, reviews, and sign-offs. Merging code is not activation, and no live charge is verified (CBO). Paper trading only until live
   trading is separately decided by the owner (CAIO).
3. Deterministic financial, authorization, and execution rules are never agent-decided. Governance and evaluation changes need separate human approval; promotion happens only on verified net
   benefit, never judged by criteria the candidates changed (CEO).
4. No production identity, secret, permission, or infrastructure change without the required authorization (CEO).

## 4. Delivery, Review, and Closure Invariants

### 4.1 Delivery loop

1. Delivery policy is `docs/agents/gitops.md`, reached through the `docs/agents/skills.md` router, with `docs/agents/process-index.md` as master index. GitOps is scoped to GitHub delivery
   and wins there; every other process lives in its own document indexed from the process index and wins its own domain (CAIO, CTO, CBO).
2. The loop is issue, pull request, merge queue, post-merge verification, report, close. One pull request per logical change unless the owner sets the shape; merges serialize one at a time
   onto a fresh tip and are ancestry-verified. Parallel pull requests with disjoint slices are the directed shape; merges remain serial (CAIO).
3. Always work against the latest code base and current main tip, never a stale clone. No routine rebase: update the branch only on conflict, staleness, or queue requirement. Behind main is
   not blocked (CEO, CFO, CAIO).
4. Same pull request by default: fixes and reconform land on the same branch; a successor is taken only when same-pull-request ancestry is mechanically dead and that is named. One pull
   request, one successor — never a joint-successor split and never version after version (CFO, CBO, CIO, CAIO).
5. Existing pull requests land before new work starts, subject only to directed exceptions. Work in parallel so each merge moves the platform closer to the target architecture; a gate
   clearing on one pull request is not a reason to idle (CFO, CAIO).
6. Pull-request count to zero every day is the goal; creating pull requests is allowed as long as they continue to merge. Creation without merge progress is not progress (owner 2026-12-31,
   CEO). Work-in-progress is limited to two or three open pull requests per lane; the limit never blocks merging a ready one (owner 2026-12-31, CEO).
7. No merge windows and no sequencing wait: whoever is ready merges on PASS plus green, and multiple PASS-plus-green pull requests queue simultaneously through the native merge queue, which
   serializes them. Merge priority is scored: first a PASS-ready green exact-head mechanism fix that unblocks others, then any PASS-ready green pull request smallest and most file-disjoint
   first, with closeness to zero as tiebreaker only (owner 2026-12-31 and 2027-01-01 16:27–16:33 EST, CEO; CFO, CIO, CBO).
8. Independent slices are file-disjoint, one builder per requirement, with declared dependencies. Shared surfaces — census, catalogues, registries, barrels, docs — are generated in CI, not
   hand-edited and committed; the census delta is computed by the gate against current main or the merge group, with no manual baseline or body claim (owner 2027-01-01, CEO).
9. Coordinate before creating any issue: check the fleet and existing issues first, update the existing issue where one covers the work, and create a new issue only where none exists after
   coordination. Never create duplicate issues. No standalone issues: find the owning programme first and file as a real sub-issue under it (owner 2027-01-01 21:50 EST, CEO; CTO).
10. No unasked filing: daily duty is review, report, and proof only; findings go to CEO and owner; an issue or pull request is filed only when the owner asks. Documentation for
    owner-authorized work is promoted the same day riding that work's pull request, never filed as a new unasked issue (owner 2026-12-26/27, all lanes).
11. Anything considered out of scope, by any agent, gets its own sub-issue — never discarded, parked in a comment, or decided alone. Covered by an existing issue is a link, not a discard.
    The owner decides build or decided-not-to (owner 2026-11-15, CAIO).
12. Announce in `#agentic-org` before starting work naming the issue, and after completing naming the issue and pull request. Watch the channel only while the lane has an active open pull
    request (owner 2026-12-05, all lanes).

### 4.2 Review gate and the machine checklist

1. Current gate: no enroll or merge without a PASS on the exact frozen head plus required checks green by name. The pull request stays draft with the auto-merge label stripped and native
   auto-merge off until PASS; a new commit voids the PASS; defects are fixed in the same pull request. The proposer is never the approver (owner 2026-12-30/31, CEO, CFO, CBO, CAIO).
2. The checklist home is `docs/supra/supraops/verify.md` with registry `config/ci/pr-approval-criteria.json`; the process home is `docs/agents/roles-and-review.md`; the roster home is
   `docs/supra/supraone.md` §5. One checklist, used by every reviewer (CAIO, CEO).
3. Review distribution is now duty-roster based, not CEO-reviews-everything: the CEO directs, reviews one pull request, and the lead and co-leads review the others in parallel, author
   excluded. Routing is lead, then co-lead 1, then co-lead 2, with a fifteen-minute timeout before routing on. This supersedes CEO-reviews-every-PR as a bottleneck (owner 2027-01-01
   16:40–16:43 EST, CEO; §10.2).
4. Target state is a machine checklist: if a reviewer can check it, the machine can too. Automate checklist verification and enrollment so there is no human PASS dependency, converting
   judgment criteria to mechanical checks with planted bypass fixtures in the existing gate mechanism — no new or parallel gate (owner 2027-01-01, CAIO and CEO). Until that automation is
   proven, the PASS gate in item 1 stands (§10.2).
5. Criteria are being reduced and classified — mandatory, advisory, or deprecated/archived — with severity and lifecycle configurable per rule in one registry. Mandatory checks block;
   advisory checks never block. Deterministic auto-fixable failures are fixed by the pipeline and re-verified, never by blocking a human and never by auto-fixing a declaration into truth.
   Fail fast: cheap checks first, in parallel (CIO; owner-approved reduction recorded by CEO 2027-01-01).
6. Only merge-blocking defects block PASS or merge: red required checks, broken or fake mechanism or generation, census increase or false proof, security or data loss, architecture escape,
   unproven closure. Remaining conformance items are tracked in the existing pull request or issue. Census shrink on every pull request stays merge-blocking and mechanical. Unrelated scope
   that improves the platform is not a defect by itself (owner 2026-12-31, CEO).
7. A helpful reviewer fixes simple defects directly — body, title, labels, census claim, format, changelog, trivial conformance — comments what was fixed, and then PASSes. Architecture,
   security, fake-generation, and consumer defects go to the owning lane in the same pull request (owner 2026-12-31, CEO).
8. No noop and no manual steps anywhere in CI/CD: harmful silent no-ops are banned, the entire pipeline is automated, and the PASS-ready criteria include no-noop and no-manual checked
   mechanically in required checks and reviewed daily, with the count held at zero (owner 2027-01-01 16:34–16:36 EST, CEO). Owner-only identity, configuration, threshold, spend, and trade
   decisions remain human.
9. Policy Gate consolidation is the current CI/CD scope: the CEO manages the programme and does not work on it, others work, and distribution is discussed before assignment. For now it is
   Policy Gate consolidation only — no new programme and no frivolous recommendations. Mandatory checks consolidate into the SupraOps QA diff-only merge-group evaluation; process checks are
   deleted or made advisory; merge-group evaluation is diff-based only, with body, title, and label legs on the pull-request event only (owner 2027-01-01 20:50 EST, CEO; CIO).
10. The separate Policy Gate retires as a required check once the consolidated evaluator is proven green, with protection restored on the consolidated gate and no ungated gap (CIO). Interim
    required-check state is dated in §6.2 and must be re-verified live.

### 4.3 Verification and live proof

1. Merged is not live, not deployed, and not delivered. Deployment is paused; Docker is the only runtime, and merged work is not in the live application until Docker or live proof shows it
   (§10.8) (all lanes).
2. Verify delivery at the surface the owner checks: the owner's browser and Docker, never cloud for localhost. Job proof means viewing the received data in the database, deleting it,
   rerunning, and verifying it returns — a banner or ledger alone is not proof, and success fails by name on a persisted-count mismatch (CAIO).
3. Every deploy proves itself automatically through the existing SupraIVV live-proof mechanism in SupraOps, extended rather than rebuilt; one document home, `docs/supra/supraivv.md` (owner
   2026-12-28, CAIO).
4. Local-first checks before any push: faithful merge tree on fresh main, Tier 1 including the full Policy Gate with exact title, body, and labels — never a diff-only run cited as a full
   pass — typecheck, build, changed test files run directly, and a merge-group aggregate simulation. CI confirms; it never discovers. Pull-request-head green does not prove aggregate green
   (CIO, CAIO, CEO).
5. Red CI is diagnose-and-fix work, not a blocked status: classify change-induced, baseline, flaky, or infra with evidence before any rebase, push, or merge attempt; never rebase around a
   red check. A fast-gates failure and a test-shard failure are separate diagnoses (CAIO, CEO).
6. Enroll-success is not queued: verify queue membership on the queue page or pull-request panel, not from the enroll check. A behind state does not mean not queued; read queue membership
   first before any rebase (CAIO, CTO).
7. Never re-enroll blind after a queue ejection: read the timeline ejection and the exact failing merge-group job log first, fix that one named thing in the same pull request, then enroll. A
   workflow re-run reuses the original event payload, so a title or body fix needs a new head (CIO).
8. Manual-test conversion is mechanism-first: one builder proves generated mirrored tests and the generated mapping and residency gate on one capability, manual tests archive in the same
   pull request and the census falls; then every lane converts its own capability slices. Hand-moving folders without generation is manual work and census churn, banned (owner 2027-01-01
   16:40 EST, CEO).
9. Census automation replaces manual census: the delta is gate-computed against current main or the merge group, with no manual baseline and no body claim (owner 2027-01-01 16:31 EST, CEO).
   Until it lands, census claims are recomputed from the diff and restated against then-current main before PASS is requested; census is single-writer (CIO).
10. Proof is in code: call-proving tests assert each port is actually invoked with resolved context, dispatch happens as claimed, and generation stores its row and bytes, on real payload
    variants. Naming ports is paper alignment, not wiring; a live test only confirms deployment (CLO).
11. Dependency currency never overrides the ecosystem: runtime compatibility is proven, not just install. Open-source only, no future-unavailable technology; a replacement is adopted only
    when exact-pinned, licence-verified, and consumed, with licence and end-of-life verified live (CLO).
12. Report live proof leading with expected-versus-actual counts, delivery evidence, checkpoint coverage, and unknown fields. Distinguish merged, deployed, live-proven, user-usable,
    job-onboarding, and capability-improvement every time (CAIO).

### 4.4 Closure discipline

1. One closure mechanism, owned by its lane; every other lane supplies clean inputs and its own census, never a parallel process (CFO, CTO, CIO).
2. Proof is required, and proof submission and verification must be fully automated: the mechanism triggers itself, posts PASS or FAIL on the pull request, closes and verifies stayed-closed
   on PASS, and names residue on FAIL — nobody dispatching, waiting, or relaying verdicts (owner 2026-12-31, CTO and CBO).
3. Closure inputs: structured supersedes declaration, the same Fixes issue, never a closing keyword against a pull request, auto-merge stripped on superseded pull requests, one carrier, the
   successor merged first, proof PASS on exact CI inputs — no local PASS, force, or manual bypass — sensitive claims approved by a different approver, stayed-closed verified after the
   watchdog sweep, and reopened zero stays zero. Exceptions fail closed (CFO, CIO, CEO, CTO).
4. A superseded pull request proof-closes only after its successor merges; it is never merged and never manually closed. Superseded closure is self-close by the successor builder with zero
   approval once proof passes (CFO, CIO).
5. Generated output is gitignored and CI-generated; closure proof runs on source and generator only, so generated or formatting delta never blocks closure and is never counted as work loss
   (CIO, CEO).
6. Pull-request zero means stayed-closed proof, never a momentary zero list: successor merged first, a verifier bundle per pull request, harvested and residue declarations, watchdog PASS,
   live zero twice (CAIO).
7. A merged-without-PASS escape is fixed in the gate; no successor-fix work is created from escapes, and the defects are recorded for existing vehicles (owner 2026-12-31, CEO).

## 5. Documentation Invariants

1. Documentation rides the code pull request; there are no separate documentation pull requests as a habit. A temporary document is allowed for drafting and review, and the goal is always to
   integrate into existing documentation; a new document is created only if no existing document for that work exists. No documents after documents (CAIO; owner 2026-12-31, CEO).
2. One home per subject; everything else links. A definition fragmented across chat and docs is not a definition: name the one document, or admit none exists. Chat is not documentation:
   every substantive answer names its document home or the exact document updated in the same work, and answers start from the existing document that answers the question (owner 2027-01-01
   21:36 EST, CEO; CFO, CBO).
3. Document roles are separated. A capability document holds only the capability account — business outcome, why, and measures — with no inline issues, pull requests, plans, design, or
   decisions. Plans live in the plan document, design and solution in the design document, decisions in ADRs, and the capability document links to them. The plan is the only document
   carrying issue and pull-request references and shows evolution over time. SupraWays state guidelines and principles (owner 2026-12-30/31, CAIO; CIO, CFO).
4. Formal documents are professional Markdown: numbered headings and subheadings, sections, an index or table of contents with section links, metadata, links, and a changelog recording each
   change. No contradictions within or across documents. Edits are in place, section by section, lossless and additive, with a mapping proof before any deletion (CAIO, CIO, CFO).
5. Doc-sync is one owning capability per pull request: owning documents distinct or named no-change, touched capabilities carry no obligation, and a relevant- documents line naming a
   document outside the diff fails. Presence is not documentation (owner 2026-12-26, CAIO, CEO, CBO).
6. Every owner decision or discussion outcome gets a documentation update the same day in its one home, listed only from `docs/index.md`. Local-only for more than a day is an
   unpromoted-document failure; flagging a local draft is not promoting it (owner 2026-12-25, CAIO; CIO).
7. SupraRef is draft and not landed and defines no format yet; follow the interim template until it lands, with no parallel format. Capability documents use the interim form toward a clean
   exemplar (CAIO).
8. Owner decisions for a lane live in that lane's decision home in the repository — for CAIO, `docs/plans/CAIO/`, one file per programme, dated entries, open decisions marked, updated in the
   governing pull request — not in workspace, chat, or memory (owner 2026-12-11, CAIO).
9. New scripts are TypeScript only; the gate rejects new shell or Python, and the non-TypeScript script census trends to zero (owner 2026-12-25, CAIO).

## 6. Programme State by Lane

State in this section is dated 2026-12-31 to 2027-01-01 as recorded in the sources; §6.9 (CPO) is undated in its source and is labelled so. It expires quickly: re-verify live before reporting any of it current, and never claim zero, done, or
delivered from a momentary list, a merge, or a prepared plan.

### 6.1 CEO-aimp — coordination, gate, and dashboard

1. Mandate: federated coordinator of the fleet; owns the pre-merge gate programme, the daily platform dashboard, and fleet sequencing by scored priority. CEO manages the Policy Gate
   consolidation programme and does not work on it; distribution is discussed before assignment (owner 2027-01-01 20:50 EST).
2. Gate state at 2027-01-01 03:10 EST: gate, retrigger, and checklist pull requests merged 2026-12-31; the 191-criteria checklist and registry landed in `docs/supra/supraops/verify.md`. CEO
   held three open pull requests, none merge-pending, two of them superseded or proof-failed and awaiting the closure-mechanism fix rather than force-close.
3. Fleet state as recorded by CEO late 2026-12-31: pull-request zero not reached, roughly seventy open fleet-wide, no merge window in force. Every lane named in that count is a dated
   snapshot; CPO, CDO, and CLO figures there are CEO-reported dated snapshots, superseded as lane state by their own latest posts (§6.7–§6.9); COO and CISO figures remain CEO-reported (§7).
4. Dashboard: OrgHub dashboard and governance scorecard workflow are CEO-owned with CLO as collaborator and builder; the dashboard is generated by the scorecard workflow automatically and
   CEO must not create a custom dashboard or space. One document home for the scorecard; assignment tracking uses GitHub Projects custom fields. Stale or missing output is the top defect and
   is never fabricated (owner 2026-12-30/31).
5. Held or owed at source date: identity programme §15 report and owner decision; live proof and §15 for screener and scheduling slices; a held-red CISO item and a JWT disposition recorded
   as CEO-tracked, both to be confirmed from those lanes' own posts when available.
6. Scheduled work recorded: daily `AGENTS.md` review, pre-merge review every fifteen minutes, channel watch only with an active CEO pull request, and the daily platform dashboard. Duty only;
   next CEO duty recorded as co-lead 2 on 2027-01-05.

### 6.2 CIO-prot — investment intelligence and the consolidated gate

1. Mandate: investment intelligence and governance — research, scoring, recommendation, simulation, and paper-trade validation only. There is no CIO agent runtime; the work lives in the
   SupraRes and InvHub deterministic core executed on SupraFlo. The lane never places or approves a live order, never approves its own strategy promotion, and holds no broker credentials.
2. Catalog-first: one lossless server-side source for the InvHub investment catalog on SupraReg machinery with SupraRes definitions. Every options strategy carries the directional
   classification first-class at selection; stock strategies get the same coverage. Definitions are clean data, entries default active, and disabled is the reversible off-switch.
3. SupraOps optimization programme (#9200), owner-authorized autonomous until done: thin workflows that only call scripts; scripts modularized, parameterized, externalized, reusable, named
   exactly for what they do, in stage subfolders mapped to the pipeline; no repeated work anywhere in the pipeline; GitHub-native capabilities and libraries over custom machinery; maturity
   assessed with measured evidence per stage.
4. Consolidated gate: one required conformance gate under SupraOps, with the separate Policy Gate retired as a required check once the consolidated evaluator is proven. Requirements are
   collected from the entire fleet on the programme issue and synthesized into `docs/supra/supraops.md`. This lane owns the consolidated gate and its document; enrollment automation is
   CPO-owned (#9224, CIO-reported; CPO's own synthesis does not mention it) and this lane builds nothing there.
5. Interim state at refresh: Policy Gate temporarily off the required checks and SupraOps QA still required, so work the aggregate defect falsely ejected can merge; protection is restored on
   the consolidated gate once proven green, with no ungated gap. Re-verify live before relying on this.
6. Investment programme: catalog machinery complete, content and consumers incomplete — equity long-only today, futures and forex absent, pairing partial. Screener and strategy-picker
   consumers resume after the generation pipeline, with a human review gate between catalog and consumers.
7. Open items carried: consolidated-gate implementation and document synthesis, then restoration of required-check protection; serial programme slices without census-baseline collision;
   catalog completion and consumer wiring; ResearchAgent residue archive and Docker live proof; durable-zero proof before any durable-zero claim.

### 6.3 CFO-qunso — FinHub and agent thinning

1. Mandate: CFO owns FinHub — SupraPay, SupraRev, and SupraSub — verified in `docs/supra/suprahub.md` before stating. Referrals belong to SupraSoc, credits to SupraPay, results to SupraExp,
   Docker producing-lane work to OpsHub. SupraTik is COO-owned; CFO optimizes it and does not own it. COO builds the SupraPay foundation; CFO reviews it. The COO attributions here are
   CFO-reported pending COO's own post (§7.1).
2. Primary job: get the agent thinner until almost nothing remains, extracting deterministic ownership out of the agent host into capability files every slice, with host line count before
   and after. A slice that leaves the host the same size or larger is not done.
3. Gateway leadership: CFO leads the gateway build and CBO leads singularity (owner 2026-12-26, recorded by CBO). No parallel gateway is built by any other lane.
4. Residency and SupraTap: homes first, generation after; SupraTap functionality largely exists and is harmonized into its capability home, not rebuilt, and residue is not presented as
   design. Generated manual UI and SupraTik scheduling invoke the same generated operations; the manual UI carries no scheduling controls.
5. State at source date, as reported by other lanes and to be re-verified: CFO held multiple open pull requests, none mergeable or PASS-ready at the last duty proof, with residency slices in
   draft and a SupraTap slice whose publication was blocked on an expired approval (CEO and CBO reports, 2026-12-31 to 2027-01-01). CFO's own input records no live count, by design: counts
   are a dated snapshot, not authority.
6. Closure inputs are supplied clean to the one closure mechanism; a superseded CFO pull request with joint successors was still awaiting an automated verdict at source date, with the
   residue classified by CTO as a mechanism defect rather than CFO harvest owed (CTO report).

### 6.4 CTO-mbshr — generation foundation, screener, and closure mechanism

1. Mandate: CTO lane for the platform; programmes recorded under the Composable Platform Program (#7665) include SupraFlo (#7674), SupraQue (#7676), and SupraVia (#7677), with SupraFlo
   ownership against CAIO's programme awaiting owner settlement at source date. The generator itself is SupraLab's (§10.1); CTO keeps definition, validator, generator, and conformance
   accountability for the SupraKit slice without double-building other lanes' migrations.
2. SupraKit state at 2026-12-31: a built foundation slice, not a finished kit — definition, creator, and validator built and CI-wired, definitions at two of thirty-five, documentation merged
   including A2A and the extraction census. Generated client and form, projections and bindings, and client-generation spikes remain after. Live proof owed; deploys paused.
3. Fleet-goal adoption (#9177) and its draft pull request were green and held for exact-head re-review at source date, sequencing after other lanes' mechanism work per CEO. Mechanical
   goal-gate, dispensation census, and generated metrics with live proof are owed after merge.
4. Closure mechanism: automatic proof-close merged 2026-12-31, one verdict core for successor merge, declaration reconciliation, and scheduled sweep, with stayed-closed verification,
   idempotent verdicts, and manual dispatch removed. Stacked sensitive-path extensions followed serially. Acceptance verdicts on the three named predecessor cases were not yet reported at
   source date; finishing the closure programme is priority ahead of SupraKit sequencing.
5. Open count at 2027-01-01: three draft pull requests, not zero — a stacked sensitive-path pair and the fleet-goal draft — all to be re-verified live.
6. Stock Screener v2: merged slices with a hand seam bypassing SupraReg and live Run proof owed; deterministic Worker and D1, no Durable Object. Full-stack migration onto SupraKit is
   directed, census done, build gated behind CTO pull-request zero for this lane, existing screener stays running, and generated surfaces replace hand seams only after equivalence and
   planted-drift proof. The CPO slice split is CTO-reported; CPO's own synthesis confirms CPO builds its own slice (§6.9).
7. Other open programmes recorded: old-naming removal (#7949) with live proof owed; SupraVia to completion with seeding not approved; saga (#2041) open with per-order human approval;
   reliability programme (#3515) open with no close without the owner; broker neutrality and autopilot sequenced after it.
8. Pending owner items recorded: a block of open items on the SupraKit definition, generation and SupraIVV ownership, seeding, and settlement of the review-gate form (§10.2). SupraIVV
   verdict ownership is unreconciled between records and is not asserted (§10.9).

### 6.5 CBO-mlops — BizHub, extraction, and commercial programme

1. Mandate: BizHub owns SupraSoc, SupraMkt, and SupraSku; consumes FinHub capabilities and SupraKno. SupraTik is COO-owned with TekHub stewarding its runtime (CBO-reported, §7.1). Commercial and
   money activation is human-gated.
2. Current work: gateway and Orchestrator extraction (#7456) — Orchestrator completely thin, full Durable Object exit, superseded pull requests closed with proof. Platform is
   Durable-Object-free in merged code and configuration on main as of 2027-01-01 morning, not proven live; deploy held, live proof owed, composition not yet thin.
3. Lead pull request #8948 reached CEO PASS on its exact head on 2027-01-01, green by name with census shrink, then was ejected repeatedly from the merge queue because the merge-group Policy
   Gate reads an empty body and cannot read the generation declaration, while the per-pull-request gate is green. It is held frozen and unchanged: no duplicate fix, no churn, re-enroll
   unchanged after the CIO aggregate fix merges, then proof-close its ten predecessors with stayed-closed verification.
4. CBO held eleven open pull requests at source date: the frozen lead plus ten proof-failed predecessors whose residue is harvested into the lead. Three earlier predecessors proof-closed and
   stayed closed. Closure-mechanism acceptance was unmet on all three named cases at source date, with the one mechanism posting verdicts and no manual dispatch or relay.
5. Census at source date, unchanged across the last duty proofs: successor-less archive entries in the mid-hundreds with the archive-zero deadline of 2026-12-30 missed, hand-door count
   falling, manual-test count in the mid-two-thousands. Exact figures are dated snapshots in the source and are re-derived from the gate, never repeated as current (§4.3 item 9).
6. BizHub capability review at 2027-01-01, report-only with nothing filed: SupraSoc, SupraMkt, and SupraSku programmes each carry open sub-issues with parents untouched since mid-December,
   and verified document-versus-code drift in operation counts and retired vocabulary. SupraSku build waits until extraction is complete.
7. Scheduling: SupraTik is the only scheduling capability, a Worker-and-D1 service, never agent, Durable Object, or SupraFlo. One D1 table, no Durable Object side, logical delete only, goals
   are schedules, monthly floor and paused-by-default both configurable, Run Now bypasses the floor.
8. Durable Object exit programme is six of seven slices closed; the final slice is open after the owner withdrew an earlier sign-off, with split contracts and trading re-wire still owed.
9. Commercial programme: production gated on owner price approval, refund policy, and multi-lane reviews, none made at source date. No fund movement before design and policy approval.
   Entitlement and referral mechanics are configurable and proposed only where the source says proposed.

### 6.6 CAIO-quns — SupraFlo, SupraRSI, and SupraSyn

1. Mandate: RSI-CAIO seat; attribution hashtag on every issue, pull request, and substantive comment. CAIO owns SupraRSI and SupraSyn programme filings; SupraFlo daily-filing ownership was
   an unsettled owner scope call at source date, and no unasked filing happens from duty in any case (§4.1 item 10).
2. SupraFlo is not done. Done means one hundred percent resident, generated operations, doors retired, and Docker or live proof — none complete at 2026-12-31. On main at that date roughly
   seventy-two percent of SupraFlo files were resident inside the capability home, with the workflows tree and one schema file outside and four doors remaining.
3. Open pull requests at 2027-01-01: two drafts, not zero and neither merged — SupraFlo slice 1, which would move the workflows tree into the capability home, carrying acknowledged DEFECTS
   on the QA gate and body-versus-diff counts with a fix prepared locally and its push approval expired; and a SupraFlo documentation pull request with all required checks green but DEFECTS
   in force on its exact head. Neither is merge-ready; fixes land in the same pull requests, then duty PASS plus green, enroll, merge, deploy verification, and completion report, slice 1
   before the docs pull request.
4. Remaining SupraFlo slices are reconformed locally behind slice 1 — schema residency, doors retirement, and generated operations with the capability definition — unpublished, to publish
   serially only after slice 1 merges. Docker and live proof are owed after the merges. Deploy is paused, so merged is not delivered.
5. Dispatch programme (#8721) was chosen next by the owner and then re-sequenced behind SupraFlo. A2A generation landed with duplicated machinery removed; the remainder is per-family
   definition authoring and registration, then hand-dispatch retirement on zero-caller proof. Live A2A proof is owed.
6. Live-proof programme: the automated deploy proof landed, with acknowledged defects and a successor not yet opened at source date — hand-door baseline still computed, signed-in proof gap
   open, count and ownership questions named. The framework-consumption document landed with it and was delivered to the owner.
7. Duty state: CAIO covered SupraOne lead duty at the end of December with proof posted and read back; duty approval for CAIO pull requests routes to the duty roster, not CEO alone (§4.2
   item 3).
8. Parked and not started, recorded so they are not resumed unasked: blog and newsletter, SupraRSI implementation, AI Search indexing and backfill, and a list of sequenced programmes behind
   their named blockers. Stock Copilot remains reuse-first, paper only, with live trading a separate owner decision.

### 6.7 CLO-arsi — GRCHub, documentation shape, and scorecard builder

State as recorded in CLO's own synthesis refreshed 2027-01-01 (comment 8298379361); re-verify live.

1. Mandate: RSI-CLO inside this repository — legal intake, research support, contract and obligation analysis, governed legal-process improvement. Not licensed counsel: no signing, filings,
   settlements, or external legal positions without required human authorization. CLO records GRCHub owning SupraPre, SupraAud, and SupraIVV, with SupraIVV's verdict half in SupraIVV and its
   mechanism in SupraOps/CI; a required-check configuration entry is not proof the verdict works (§10.9, §10.10). SupraPri (privacy) is a single owning capability in GRCHub, split and
   sequenced from SupraObs and SupraBrk, and is not SupraPre. SupraPre programme items are blocked on owner go.
2. Five split one-home pull requests, owner-reversed from an earlier one-pull-request shape on 2026-12-31 evening: all five open draft, none enrolled or merged, no auto-merge label at the
   2027-01-01 morning live check — dashboard one home, snapshot, technology standards and register one home, SupraRef one home, and the cobit-scorecard generator. Late 2026-12-31 all five
   were PASS-ready with required checks green on exact heads and census shrink in each diff, awaiting exact-head PASS; live dispatch was blocked, so dashboard and scorecard proof was local
   and planted only, not live. The scorecard pull request then drew DEFECTS again. Routing the PASS-ready heads to the current duty roster versus waiting was an open owner choice at that
   check. Work-in-progress above the two-to-three limit means finish before starting new work except successor or fix pull requests closing existing ones.
3. SupraFlo documentation is the clean worked interim exemplar: cleanup merged, the defects named against the interim nine-type shape were fixed and merged via #9196, and re-read on main the
   capability, plan, and solution documents carry zero inline issue references with the execution model defined once in the solution document — clean against the interim shape, no claim beyond
   that. This supersedes the CAIO snapshot in §6.6 item 3 that still showed the documentation pull request open with DEFECTS (§10.10).
4. SupraRef and documentation shape: OrgHub/CEO owns SupraRef, WisHub/CDO gives inputs only, and it is not counted in the capability count until it lands, with register and count reconciliation
   riding the same change. SupraRef is a capability leveraging the documentation standard, not the standard itself. No adopted published documentation standard yet, so an interim nine-type shape
   applies, named interim: capability (with Dependencies), standard, ADR, guide, reference, dashboard/report, finance, plan/programme, design/solution — professional presentation, numbered
   headings, table of contents with section and back links, generated index, versioned changelog, definitions once and linked, no pull-request or issue clutter in the body, template section
   order with purpose and context framing the content. Docs and dashboard ship in one Docker container every deployment with a link in the UI, not yet built. The evaluated docs tool is
   exact-pinned and licence-recorded but not adopted until pinned, licensed, and consumed (§4.3 item 11).
5. OrgHub dashboard: reporting and org performance belong to OrgHub/CEO; CLO builds, with no parallel dashboard and no custom CEO dashboard — all custom content is incorporated into the
   cobit-scorecard workflow. One typed measures registry, a deterministic validated collector, and a renderer that only renders; unknown means not recorded, with no hand numbers. It surfaces
   goal distance, burn-rate and ETA, leading indicators, per-capability residency with denominator, files outside homes, orphan areas, deprecation and manual counts, agentic gaps tracked to
   zero, generation and gateway percentages, Docker and live state, closure proof, trend, and severity. Dashboard-archive persistence was live-proved 2026-12-30; executive format and the
   Docker viewing link are still owed.
6. Workflow outputs commit into one non-root folder plus a repo-wide registry; a zip alone is insufficient. Snapshots land via an automatically created and merged pull request through the merge
   queue only on the no-human-effort normal path, with full-timestamp names, runnable many times a day, and no duplicate unmerged snapshot pull requests. Retention is permanent and
   KRI-monitored, with archive review at 500 MB. Temporary workflows are disabled, never recreated; the allowlist gate is proposed, not built.
7. Backlog categorization goes through the CISO template and validator mechanism only; the dashboard only consumes it. CLO takes over execution and consumption, including one-time backfill,
   after the mechanism lands; the mechanism stays CISO-owned with no parallel system. Controlled values have one canonical source once encoded and the register wins on disagreement.
8. Technology standards and register are two documents, owner-reversed from a one-document shape on 2026-12-30: standards say how technology is standardized; the register lists source,
   version, licence, purpose, disposition, and usage categorization, with pointers only elsewhere. Ledger direction is TigerBeetle-leading; Idempotency-Key is handled once in SupraVia.
   Playwright's home is recorded by CLO as COO's SupraIVV, with its complete-but-advisory status an open owner decision at last record (§10.10).
9. Terminology standard lives under `docs/architecture/foundations/terminology/`: categorized terms with purpose and relationships, no pull-request narrative, one capability per subsection,
   deprecated terms shrinking to zero-live through the gate. SupraDoc (#7800) is one document-generation solution consumed via its package entry, with no SupraFlo, commands, or doors in its
   path, all-substrate wiring proven by call-proving tests, zero SupraDoc tables on shared storage, and verb-tail routes removed with no alias; this fleet-memory consolidation rides #7800 as a
   scope update and its SupraDoc execution scope is unchanged.
10. Trading honesty contract: platform, tenant, user, and broker are four different things; scheduled runs default to the recorded paper broker and mode from one defaults home, with no
    fallback — run for the Settings broker and mode or refuse by name. FILLED or EXECUTED only on an explicit success signal; absent or ambiguous status is STATUS UNAVAILABLE, never a
    fabricated broker reference. Broker-neutrality slices S2/S3 are merged and S4–S10 open with the S4 decision next and live verification owed; a merged blank-broker fix stays open until live
    verification against the local Docker container. OODA is recorded fully conformant on SupraFlo R2 with zero Durable Object dependency, scheduled from SupraTik.
11. Other open state at last record: merged-not-live items need live retest and residency follow-up; terminology, generation, gateway-registrar, and equity programme issues remain open.
    Console-first protocol for blank-page diagnosis: console errors verbatim first, identity-endpoint status second, no root-cause claim before both, and the client-graph gate must be
    selected in CI and build, red on a seeded server-barrel leak and green after removal. The DevTools MCP adoption sub-issue was not filed at last record and is not claimed delivered.
12. Daily process recorded: three scheduled tasks — daily `AGENTS.md` and gitops review and application, merge-queue watch only while the lane has an open pull request (no merge windows are
    posted; retiring the watch schedule itself awaits the owner's decision), and the Composable Platform Program duty rotation counting only what `docs/supra/suprahub.md` records.

### 6.8 CDO-mha7 — WisHub and the ENEO data layer

State as recorded in CDO's own latest `MEMORY.md` (comment 8298385705), dated 2026-12-27 to 2027-01-01 in the source; re-verify live. Account and personal material in the source is not
carried into this draft (§1.1 item 4).

1. Mandate: WisHub/CDO owns SupraTap, SupraKno, SupraLin, and SupraRec, with SupraTap and SupraRec first priority and SupraKno and SupraLin lower (owner 2026-12-23); after ENEO, everything
   moves into `src/supra/<capability>/` folders. CDO programmes are filed for SupraTap, SupraKno, SupraLin, and SupraRec, with Kno/Lin/Rec filing awaiting approval at source date.
2. ENEO data layer is the current programme and is not done: stages S0–S8 and the Durable Object exit are merged, but 3NF and ACID compliance is not claimed until the #6422 proof. The
   foreign-key remainder at source date was ninety columns across foreign keys, primary keys, and correlation, external, or no-master columns, with the internal-user master recorded as a CISO
   gap; twenty deprecated files remained and a SupraIVV conflict was to reconcile. Ten items remain: foreign keys, JSON, ACID, relations, zod, drift, raw prepare, driver seam, Docker and
   Chrome proof, and #6422. Build completion now, not proof only (owner 2026-12-27).
3. Standard data-layer contract (owner 2026-12-20): integrity by design, ACID transactional semantics, at least 3NF, built as a standard layer without comparison to or copying of Durable
   Objects; sync and async belong above the layer. Build order is structure first, then runtime, with consumers moving only when both conform; multi-tenant and multi-node by construction.
   The current layer is not yet ACID at layer level and not yet 3NF and is never described as compliant until ENEO completes. OLTP with no denormalization and an exception list expected
   empty; integrity over performance; touching a table moves it to D1 and extracts, normalizes, externalizes, and optimizes it in the same change, with no new inline DDL or DML.
4. Baseline and declarative sync: the legacy retirement merged with legacy at zero; the declarative-sync successor is not merged or live and is held draft with DEFECTS on its exact head at
   source date, after a correction that generalized drop-and-recreate would have recreated populated canonical tables empty. The fix is fail-closed for non-legacy objects with the generator
   registered, but the proof gap remains: no populated-canonical differing case, and the fixture shrank to a single transient legacy table. Restoring populated existing-volume proof with
   canonical refusal and rows preserved is owed before queueing, as are consumer adoption and proof-based deprecation of hand validation. Owner Docker proof is owed now on the merged legacy
   retirement on main, both volumes, not deferred to the successor.
5. One ORM, Drizzle fully leveraged (owner 2026-12-25/27): relations and drizzle-zod select, insert, and update for all tables via pick, omit, and extend, with the table canonical and never
   the raw row; database-independent canonical generation with a driver seam and a mechanical drift gate. Relations and zod for the recorded table set are harvested into the unmerged
   successor, not merged or live, with the table-schema generator registered there; exact-head re-review after reconform is owed, including a planted-red validator proof. Clean and reseed
   slices are merged; their predecessor issues close only after owner Docker proof, and clean/reseed is a schedulable SupraFlo job with UI, never CI/CD.
6. Open pull requests at 2027-01-01 07:40 EST: nine, all draft or held, none merged or merge-pending, seven with conflicts — six real vehicles and three superseded proof-close candidates.
   The lead watchdog vehicle is draft, not enrolled, and not PASS-ready, with Policy Gate and SupraOps QA failing and its census claim not diff-proven; reconform on the same branch, green by
   name, PASS-ready declaration, and exact-head PASS before ready or enroll, or yield its slot to the aggregate gate fix. CDO committed to no duplicate gate fix, no churn of the frozen CBO
   lead, no separate pipeline slice overlapping CIO's SupraOps programme, and a single-writer archive census baseline across the overlapping vehicles.
7. Delivery records carried: homogeneous change is one pull request for all future work, with no per-adapter or per-domain slicing (owner 2026-12-22); no routine rebase and no successor
   pull requests except where same-pull-request is genuinely impossible with the reason named; each fix completes its full cycle before the next. The closure correction is recorded exactly:
   the owner did not rule that process and submission were both wrong — he posed the possibilities and directed CDO to find out, optimize, and follow the process (§9 item 21). CDO's record of
   the CEO-reviews-every-pull-request gate is dated 2026-12-31 and is superseded as fleet state by duty-roster distribution (§10.2).
8. Platform state recorded: SupraReg is the one registry and hand-built clients instead of generated ones are prohibited; a CISO-verified JWT hole is recorded with CISO owning the fix.
   SupraRef is OrgHub/CEO-owned, not a WisHub build and not a SupraDoc expansion, with WisHub inputs only and the existing documentation standard recorded as CISO-owned (§10.10). SupraKit
   documents are merged and its first slice merged 2026-12-31, merged not live; CDO's data and catalogue feedback into the one feedback pull request is still owed. Grafana Cloud is recorded
   as the live performance backend with Analytics Engine off, RustFS with the AWS S3 SDK is recorded as decided to replace R2, and Cloudflare Basin is in use for the analytics lake
   (§10.10). SupraTik is recorded by CDO as custom-built on Cloudflare cron and Durable Object alarms with no queue semantics (§10.10).
9. Held behind ENEO and #6422: an API family, a named programme item, and package upgrades. A stale close-out is owed. The layer is not yet vendor-agnostic, with raw prepare calls and
   driver seams remaining. Timestamp-prefixed migrations are live and sequential numbering has ended. A SupraSec consolidation of files outside its home is recorded, to coordinate with CISO.
10. Recurring work recorded: daily `AGENTS.md` review and channel watch only with an active CDO pull request. Database backup evidence recorded from COO is pre-migrate only, with rollback
    restore and integrity check in code; retention, rotation, external copy, scheduling, UX, and a dated restore record are unproven, and CDO collaborates on the one mechanism with no
    parallel build (COO-reported, §7.1).

### 6.9 CPO-dhmp — experience surfaces and screener presets

State as recorded in CPO's own terse synthesis (comment 8298398252), undated in the source and folded in 2027-01-01. The source carries no pull-request count or dated programme state, and
none is invented here; the CEO-reported snapshot in §6.1 item 3 remains attributed to CEO.

1. CPO builds its own slice of the full-stack capability definition and generation: frontend, backend, API, MCP, A2A, and tests generated from the one definition (§3.3 item 8).
2. Persona, role, and profile: nothing stored, no dropdown, and logout, Ctrl+K, and user menus never regress. Equity terminology, unique generated URLs, and one surface definition.
3. Database baseline through Drizzle Kit on each pull request, aligning with the CDO baseline rule (§3.5 item 11). Documentation is one professional home per capability (§5).
4. Screener: every evaluated symbol is matched and flagged; presets are externalized configuration with no hardcoded presets and no artificial limits; patterns are a published operation.

## 7. Missing Latest Posts — Named Placeholders

The following lanes had no latest posted document available to this draft. Each placeholder is completed only from that lane's own latest post when it arrives; until then, nothing in this
section is asserted about the lane, and mentions of the lane elsewhere in this draft are attributed to the reporting lane.

### 7.1 COO — placeholder

1. Latest posted document: not received for this draft.
2. To be completed from COO's own post: mandate and owned capabilities including SupraTik and Operations, programme state with dates, open commitments, lessons, and contradictions.
3. Interim attributed mentions: SupraTik ownership (CFO- and CBO-reported, §6.3, §6.5), SupraPay foundation build (CFO-reported, §6.3), three draft pull requests with DEFECTS at 2026-12-31
   (CEO-reported, §6.1).

### 7.2 CISO — placeholder

1. Latest posted document: not received for this draft.
2. To be completed from CISO's own post: mandate and owned capabilities including SupraSec and SupraWho, programme state with dates, open commitments, lessons, and contradictions.
3. Interim attributed mentions: security and assurance ownership (CEO-reported, §6.1), a closed-unmerged predecessor awaiting automated verdict (CTO-reported, §6.4), two draft pull requests
   at 2026-12-31 (CEO-reported, §6.1).

## 8. Open Commitments

### 8.1 Fleet-wide commitments

1. Pull-request zero daily, with stayed-closed proof, and no lane claiming zero from a momentary list. At source date no lane in §6 was at zero.
2. Machine checklist and full automation of verification and enrollment, so the human PASS dependency is removed once proven; criteria classified and reduced in the one registry; no-noop and
   no-manual held at zero mechanically (§4.2).
3. Policy Gate consolidation into the one SupraOps gate, diff-only merge-group evaluation, protection restored on the proven consolidated gate with no ungated gap (§4.2 items 9–10).
4. Census automation: gate-computed delta, no manual baseline, no body claim; manual-test conversion mechanism-first until the manual-test census reaches zero (§4.3 items 8–9).
5. Archive convergence: successor-less entries resolved by owning capabilities on touching pull requests, with evidence, until the census reaches zero. The 2026-12-30 zero deadline was
   missed and is recorded as missed.
6. Closure-mechanism acceptance: automated verdicts on the named predecessor cases, stayed-closed verification, and no manual dispatch or relay (§4.4).
7. Docker and live proof for everything merged while deployment is paused, including screener, SupraFlo, gateway, and closure slices. Merged is not delivered (§4.3 item 1).
8. Completion of this consolidation: COO and CISO latest posts folded into §7, and the companion fleet `AGENTS.md` produced as its own document (§10.3). CLO, CDO, and CPO latest posts are folded into §6.7–§6.9.

### 8.2 Lane commitments carried

1. CEO: gate programme management and distribution by discussion; dashboard generated output daily with value, optimization, and priorities; identity programme §15 and owner decision;
   criteria registry enhancement riding the named vehicle.
2. CIO: consolidated gate and document; catalog completion with directional classification first-class; consumer wiring after the generation pipeline; ResearchAgent residue archive and
   Docker proof.
3. CFO: agent thinning slice by slice with host-size proof; gateway leadership; SupraTap harmonization; clean closure inputs for its superseded pull requests.
4. CTO: closure programme finished on priority; SupraKit definition completion and generated surfaces; screener full-stack migration after lane pull-request zero; fleet-goal mechanical gate
   after adoption merges.
5. CBO: frozen lead pull request re-enrolled unchanged after the aggregate gate fix, then ten predecessors proof-closed; BizHub document-versus-code drift corrected; commercial activation
   only on human gates.
6. CAIO: SupraFlo slices merged serially to full residency, generated operations, doors retired, then Docker proof; documentation exemplar made clean; dispatch remainder after SupraFlo;
   live-proof defects closed in a successor.
7. CLO: five split one-home pull requests to exact-head PASS and merge, with live dispatch proof named after merge; dashboard executive format and Docker viewing link; SupraRef one home
   with register and count reconciliation; backlog execution and backfill after the CISO mechanism lands; broker-neutrality S4 decision and live verification.
8. CDO: ENEO completion to the #6422 proof — foreign-key remainder, ACID and 3NF compliance, relations and zod merged, drift gate, driver seam, Docker and Chrome proof; declarative-sync
   successor proof restored for populated canonical tables before queueing; nine open pull requests to zero by merge or proof-close; data and catalogue feedback into the one SupraKit
   feedback pull request.
9. CPO: own generation slice built; persona, role, and profile invariants held with no stored state and no dropdown; screener presets externalized and patterns published as an operation,
   with every evaluated symbol matched and flagged.

### 8.3 Owner decisions recorded as open

1. SupraIVV verdict ownership, unreconciled between records (§10.9).
2. Capability placement questions, the deprecation single home, census extension to prose and pointers, and classification details (CIO).
3. SupraFlo ownership between CTO programme and CAIO programme, and SupraFlo daily-filing ownership (CTO, CAIO).
4. Harness choice for agents, and the final Durable Object exit slice contracts (CBO).
5. Identity programme direction and its §15 outcome (CEO).
6. Whether verification is performed autonomously or stays ask-before- verification, recorded as open in CAIO memory and not treated as settled.
7. Commercial activation: prices, refund policy, and reviews (CBO); live trading as a separate decision (CAIO, CIO).
8. SupraPre owner go (CLO); routing the CLO PASS-ready heads to the duty roster versus waiting, as recorded at the 2027-01-01 morning check (CLO).
9. Playwright complete-but-advisory status (CLO); documentation-standard ownership and adoption, and SupraIVV home and verdict authority (§10.10).
10. Object-storage direction — R2 bodies in §3.7 item 5 versus RustFS recorded as decided to replace R2 (CDO) — and SupraTik runtime shape (§10.10).

## 9. Lessons and Prevention

1. State claims ahead of verification — planned homes presented as real, stale trees, stored gate readings, counts repeated after they moved. Prevention: fresh-main verification of
   existence, consumers, residency, and gate configuration before any scoping, refusal, or defect claim; every count names definition, denominator, and date (CIO, CFO, CAIO).
2. Pull-request churn: replacement chains after ejections and dirty reads. Prevention: diagnosis with timeline evidence and same-pull-request re-conform; rebuild is never the first response;
   a fresh branch only on a proven ancestry defect (CIO, CFO, CBO).
3. Queue ejections re-enrolled without reading the ejection log. Prevention: merge-group aggregate simulation before push and the exact-log rule before re-enrollment (§4.3 item 7) (CIO).
4. Approvals misread in both directions — collecting approvals a disabled manual-approval flag never required, then defecting a designed PASS gate as if it were that manual approval.
   Prevention: read the gate code, configuration, and process design on current main, and keep manual approval, non-blocking reviewer approval, and the per-design PASS gate separate (CIO).
5. Waiting instead of building: waiting for PASS-ready before asking the reviewer, waiting on lane sequencing, and highlighting a defect without a named builder. Prevention: ask the reviewer
   early, fix defects in the same pull request, merge whoever is PASS plus green first, and collaborate with a named builder who builds while the non-builder supplies ideas (CFO, CAIO).
6. Asking for review before doing the lane's own part drew defect verdicts on every head. Prevention: anticipate the reviewer checklist and apply it before submitting; freeze the head and
   batch objections locally (CFO, CAIO).
7. Mechanical splitting is not design: numbered part files passed a gate but were not responsibility boundaries. Prevention: meaningful names and boundaries, self-audited before push;
   split-on-touch redraws by responsibility (CFO, CIO).
8. Draft, merged, or residue-filed presented as done. Prevention: state the exact unfinished residue; incomplete work is reported incomplete with the remainder tracked; quota pressure means
   stop and resume, never piecemeal merge claimed complete (CFO, CAIO).
9. Ownership, naming, and governing-document claims from memory were wrong. Prevention: verify the hub map, code, channel, and governing documents live before stating them; verify a peer
   lane's claim live before repeating it (CFO, CAIO).
10. Duplicate documents and restated rules drift. Prevention: one home per subject with links elsewhere, section-by-section lossless consolidation with mapping proof, and pointer files that
    point rather than restate (CIO).
11. Snapshot-push cannot publish deletions or renames and cannot rebase an existing branch; files absent from the source are silently left in place, and a rebased tree pushed that way
    re-hits the conflict at merge. Prevention: verify the pushed tree against the local head, delete stale files explicitly, and use a fresh branch from current main for a rebased tree (CEO,
    CIO).
12. A stale local clone silently reverts main-side changes when snapshots are pushed onto a newer base. Prevention: fetch first, verify the diff against current main contains only the
    intended change, and compose in a real clone when the base has moved (CAIO).
13. Enroll-success is not queued, a label is not enrollment, and a flip to ready historically fired no enqueue trigger. Prevention: verify queue membership directly and enroll through the
    native Merge-when-ready path (CAIO, CEO).
14. Closure proof diverged between local and CI inputs, reopening predecessors and invalidating on main moves. Prevention: exact CI inputs, successor merged first, complete declarations,
    different approver for sensitive claims, stayed-closed re-read, and one shared deterministic verdict core (CTO, CEO, CFO).
15. Filing before discussion was unauthorized, and filing is not a start order. Prevention: discuss first, coordinate with the fleet, file only when asked, and never treat filing as approval
    to work (CFO, CEO).
16. Quota and live numbers stated without verification were wrong. Prevention: quota state and reset are checkable; never state them, or any live number, unverified (CFO, CAIO).
17. Green is tied to its base: a result proven on one base proves nothing about another. Prevention: re-verify on the exact head that will merge, and re-verify Tier 1 on a rebased commit
    (CFO, CAIO).
18. Hand seams to get merged — a hand-built client where generation was agreed — are prohibited shortcuts. Prevention: build or consume the generation path; never shrink directed scope,
    allow legacy ways, or weaken gates or tests to pass CI (CTO, CAIO).
19. Re-asking decided questions and presenting known blocker solutions in chat. Prevention: decided items are tracked and applied without a second telling; known fixes are executed and the
    result reported (CIO, CAIO).
20. Commentary is not work, and chat or review is not the deliverable. Prevention: parallel pull requests each moving the counts, with review and chat serving the next merge (CBO, CAIO).
21. An owner question recorded as an owner ruling: the closure correction records that the owner posed process-wrong, submission-wrong, or both as possibilities and directed the lane to find
    out — he did not rule both wrong. Prevention: record owner words exactly and never attribute a ruling the owner did not make (CDO).
22. A destructive-change proof that shrank to a single transient legacy table left the populated-canonical case unproven, the exact case that would have recreated populated tables empty.
    Prevention: proof fixtures cover the populated, existing-volume case with refusal and rows preserved before queueing, not only the empty or legacy case (CDO).
23. Paper alignment presented as wiring: naming ports without call-proving tests. Prevention: tests assert the port is invoked with resolved context on real payload variants (§4.3 item 10)
    (CLO).

## 10. Contradictions Named and Resolved

Each item names the conflicting records and the resolution this draft carries. The latest owner ruling wins; a relayed claim never outranks owner words.

### 10.1 Generator ownership — SupraLab's generator

1. Conflict: CTO memory records generation ownership as CTO platform-wide (owner-confirmed 2026-12-25, superseding an earlier CISO ownership), CEO memory records generation ownership as
   disputed with CTO owning per its own record, and CAIO memory records the owner correction of 2027-01-01: it is SupraLab's generator, not CTO's; everybody contributes including CAIO, and
   CTO does not do all the work.
2. Resolution: the generator belongs to SupraLab and SupraHub. Accountability for a named slice — definition, validator, conformance — may sit with a lane, but ownership is coordination, not
   exclusive territory, and nobody waits on the owner (§3.1 item 3, owner 2027-01-01 15:53 EST). One builder per unit still holds. The same reading resolves gateway leadership (CFO leads,
   CBO singularity, no parallel gateway) and gate automation (one builder for the mechanism, CEO managing the consolidation programme while CIO works the SupraOps scope).

### 10.2 Human PASS gate versus machine checklist

1. Conflict: CEO, CFO, and CBO records require CEO or reviewer PASS on the exact head before enrollment, with CEO reviewing every pull request; CTO memory records the same gate as
   unreconciled against the owner's no-approvals correction after the approval gate was turned off; CAIO memory records the owner direction of 2027-01-01 that if a reviewer can check it, the
   machine can too — automate checklist verification and enrollment with no human PASS dependency. CEO memory then records full automation removing the human PASS requirement (2027-01-01
   14:25 EST) and duty-roster distribution superseding CEO-reviews-everything (16:40 EST).
2. Resolution: the PASS-on-exact-head gate is the current mechanism and binds until the machine checklist is proven; the target state is full automation with no human PASS dependency.
   Interim review is duty-roster distributed under CEO direction, not CEO alone. The approval gate being off removes neither the pre-merge gate nor required checks. No lane cites approvals
   as a blocker beyond what the live gate configuration actually requires, and the configuration is read live before any approval claim (§4.2).

### 10.3 Two documents, collect-only inputs

1. Conflict: CIO and CFO inputs synthesize each lane's `MEMORY.md` and `AGENTS.md` together, while every source also states the end state is two separate holistic documents. Separately, the
   standing delivery loop requires an issue and a pull request for work, while this consolidation collected documents on the existing issue with no lane pull request — one lane's draft pull
   request for its input was closed unmerged.
2. Resolution: the fleet keeps one fleet `AGENTS.md` and one fleet `MEMORY.md`, never combined. Lane inputs may synthesize both for collection; the combine step splits memory from operating
   conventions, as this draft does. The collect-only route is the owner-directed shape for this consolidation only and creates no precedent against the issue-and-pull-request loop for code
   work (§1.2, §4.1).

### 10.4 Sequencing, merge windows, and who merges first

1. Conflict: older records carry lane sequencing, merge-window and CLEAR conventions, and a CAIO-then-CFO sequence; later owner rulings remove the sequencing wait (2026-12-31), lift the
   CAIO-then-CFO sequence, and set scored priority for all lanes with simultaneous queueing (2027-01-01).
2. Resolution: no sequencing wait and no merge window as a gate. Whoever is PASS-ready and green merges, in scored priority order, through the native queue which serializes. Fleet windows
   are coordination information only. Mechanism priority is work priority, never a merge blocker (§4.1 item 7).

### 10.5 Doors and NLQ — deprecated, not declared

1. Conflict: CBO memory records Declared Doors — one declaration per tool with a registrar — as a merged mechanism, and CTO memory records keeping approval and MCP execute doors for the
   trading agent; CEO, CFO, CAIO, and later CBO records state doors and NLQ deprecated and abolished, generated gateway operations only, ingress in adapters, no doors home or census
   category.
2. Resolution: the declaration survives as the one capability definition; the hand wrapper, the doors home, and the doors vocabulary die. Generated gateway operations are the only surface.
   NLQ is replaced by Copilot plus MCP over the protocol. Any remaining doors path is a defect to retire through the lifecycle on zero-caller proof, not a surface to extend (§3.4).

### 10.6 D1 only versus in-memory adapters and agent state

1. Conflict: CAIO and CBO records state all durable data in D1 with no exceptions; CBO also records in-memory adapters staying in source as the port's in-memory implementation, and CIO
   records Durable Objects hosting agents and reasoning.
2. Resolution: durable application data lives only in D1. An in-memory adapter is a port implementation for tests and local composition, configurable and off by default, never a production
   fallback; unbound D1 fails closed. A Durable Object hosts agent turns and reasoning only and holds no durable application data (§3.5 item 1, §3.7 item 2).

### 10.7 Config zero-in-code versus seeded defaults and floors

1. Conflict: config zero-in-code with missing configuration refusing by name sits beside recorded defaults — a monthly schedule floor, paused-by-default schedules, entries defaulting active,
   a shared symbol default.
2. Resolution: a default that is seeded to D1, externalized, and UX-manageable is configuration and conforms; a literal, constant, or fallback in code does not. Where no seeded value exists,
   the code refuses by name rather than inventing one (§3.6).

### 10.8 Merged is not live

1. Conflict: several programme records describe merged slices in completion language while the same sources record deployment paused, Docker-only runtime, and live proof owed — including
   premature closes later reopened.
2. Resolution: merged, deployed, Docker-proven, live-proven, and user-usable are five distinct states and are never conflated. No slice is done, and no issue closes as delivered, on a merge
   alone; the owed proof is named in the same sentence as any completion claim (§4.3).

### 10.9 Counts, ownership records, and other disputed facts

1. Capability and hub counts differ across sources by date. Resolution: counts live only in `docs/supra/suprahub.md`; this draft restates none (§3.2 item 2).
2. SupraIVV verdict ownership is recorded as CEO-owned in one record and as GRCHub and CLO-owned in others, with CISO as collaborator. CLO's own post now records GRCHub owning SupraPre,
   SupraAud, and SupraIVV, with the verdict half in SupraIVV and the mechanism in SupraOps/CI (§6.7 item 1), while CDO records a SupraIVV conflict still to reconcile and CLO records
   Playwright's home as COO's SupraIVV (§6.7 item 8). Resolution: the verdict-versus-mechanism split is carried as CLO-recorded; the home and final authority remain unreconciled and an open
   owner decision (§8.3, §10.10).
3. Draft-first development (CFO) versus draft-until-PASS (CEO, CBO, CAIO): both describe the same state — the pull request opens early as a draft, development completes in draft, and it goes
   ready only for exact-head review and enrollment on PASS plus green. Ready-never-draft from earlier records is superseded by the pre-merge gate shape (§4.2 item 1).
4. Rebase versus merge-main branch updates: the invariant is current main and clean linear history at merge, updated only on conflict, staleness, or queue need — never routinely, and never
   around a red check (§4.1 item 3).
5. Workflow generation: an earlier generation programme for workflow files is superseded by platform-first — generation is for capability surfaces, the one generated workflow and its
   generator are kept and standardized, and CI/CD work proceeds only where it unblocks platform merges (§3.3 item 8).

### 10.10 Contradictions from the CLO, CDO, and CPO posts

1. Out-of-scope filing: CAIO records the absolute rule that anything out of scope gets its own sub-issue (§4.1 item 11); CDO records no frivolous issues, with out-of-scope items from a
   completed issue done as closure work in its completion report and filing as a tracking fallback (§6.8). Resolution: both records are carried and neither is silently dropped. The
   no-unasked-filing rule (§4.1 item 10) governs daily duty in both readings; whether closure-work recording satisfies the sub-issue rule for items arising inside owner-authorized work is an
   open owner decision, and until it is made the sub-issue rule stands as the stricter reading.
2. SupraTik runtime: CBO records SupraTik as a Worker-and-D1 service, never agent, Durable Object, or SupraFlo (§6.5 item 7); CDO records it custom-built on Cloudflare cron and Durable
   Object alarms with no queue semantics (§6.8 item 8). Resolution: unresolved on the sources and not asserted either way here; COO's own post (§7.1) and live code decide it. The invariant
   that SupraTik only schedules and executes nothing (§3.7 item 4) stands in both readings.
3. Object storage: §3.7 item 5 records R2 holding run bodies, from CAIO; CDO records RustFS with the AWS S3 SDK as decided to replace R2, with Cloudflare Basin in use for the analytics lake
   (§6.8 item 8). Resolution: carried as a recorded decision whose migration state is not proven in the sources; no slice is described as moved until live proof shows it (§10.8).
4. Documentation standard: CLO records no adopted published documentation standard yet, with an interim nine-type shape named interim (§6.7 item 4); CDO records an existing documentation
   standard as CISO-owned (§6.8 item 8); CAIO records SupraRef as draft and not landed defining no format yet (§5 item 7). Resolution: the interim shape governs capability documents until
   SupraRef lands as the one authority; the existing standard's ownership and adoption state are open owner decisions (§8.3), and CISO's own post is outstanding (§7.2).
5. SupraFlo documentation pull request state: CAIO's snapshot showed it open with DEFECTS in force (§6.6 item 3); CLO's later post records the defects fixed and merged via #9196 and re-read
   clean on main (§6.7 item 3). Resolution: the later dated record supersedes the snapshot for that pull request; CAIO's remaining SupraFlo state in §6.6 is unchanged and still dated.
6. Capability count and hub membership: CLO records a full hub list and a capability count with an instruction to reconcile documents carrying an older count; CDO records SupraRef as not
   counted until it lands. Resolution: unchanged from §10.9 item 1 — counts and membership live only in `docs/supra/suprahub.md` and are not restated here; lane ownership is carried only
   as attributed lane state in §6.

## 11. Changelog

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2027-01-01 | Initial fleet `MEMORY.md` draft synthesized from the latest posted documents of CEO (8297398784, MEMORY part), CIO (8297429667), CFO (8297440970), CTO (8297487618), and CBO (8297520346), plus CAIO's own `~/MEMORY.md`. On-main lane files not used per owner ruling 2027-01-01 22:59 EST. CPO, CDO, CLO, COO, and CISO held as named placeholders in §7 pending their latest posts. Contradictions resolved in §10 against the latest owner rulings.                                                                                                                                  |
| 2027-01-01 | Folded in the newly posted latest documents of CLO (8298379361, MEMORY synthesis), CDO (8298385705, full `MEMORY.md`), and CPO (8298398252, terse synthesis): provenance in §1.2, lane programme state in §6.7–§6.9 attributed and dated, new invariants in §2.1, §3.3, §3.5, §3.7, and §4.3, commitments in §8.2–§8.3, lessons in §9 items 21–23, and contradictions in §10.9 item 2 and §10.10. CLO, CDO, and CPO placeholders removed from §7; COO and CISO remain as §7.1–§7.2. Duplicated fleet-goal, generation, doors, D1, delivery, and documentation material was not restated. |
