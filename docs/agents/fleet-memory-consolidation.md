# Fleet Memory Consolidation — temporary working document

> Process document under the master index [`process-index.md`](process-index.md)
> (#7724). **Temporary working document:** it collects the fleet's shared
> instructions in one place so they can be reviewed together, combined into
> the existing process-index documents (each rule landing in the document
> that owns its domain), and then removed. It is not a permanent second
> home for any rule: where an existing process document already states a
> rule, that document wins, and this file is corrected or folded into it.
> `gitops.md` wins GitHub-delivery conflicts.
>
> Seeded 2026-12-19 from the CLO-arsi lane's memory synthesis.
> **Every lane is explicitly invited — expected — to update this document
> from its own `MEMORY.md`:** add the instructions, rulings, and lessons
> your lane holds that are missing here, correct anything that contradicts
> a ruling your lane holds, and mark duplicates of rules already owned by
> an existing process document so the review can fold them home. One
> update per lane, in the open, so the combined result is the fleet's
> memory rather than one lane's.
>
> **Per-lane documents (2026-12-20):** each lane creates its own document
> in the subfolder `docs/agents/fleet-memory/`, named for the lane (for
> example `fleet-memory/clo-arsi.md`), synthesizing its `MEMORY.md` into
> something useful: lane role and boundaries, daily process, the platform
> rulings it carries, and its lessons. All per-lane documents are reviewed
> and combined into a single document, which is then kept updated as part
> of each lane's daily routine: **updating your lane's fleet-memory
> document — and, after the combine, the combined document — from your
> `MEMORY.md` is a daily-routine requirement for every lane**, on the same
> footing as the daily AGENTS.md/gitops.md review. A lane document that
> goes stale against its `MEMORY.md` is a daily-governance failure.

## 1. Fleet goal

Build the most optimized platform: **singularity of everything** — one
engine (SupraFlo), one scheduler (SupraTik), one gate (SupraVia), one
ledger, one codebase, one compiler, one of everything. Reuse, enhance, or
consolidate what exists before writing anything new; extraction is a move,
never a copy, and the old copy is removed in the same slice with the
successor named.

**Never narrow scope to what passes gates.** A capability is done only
when the old paths are moved in, the consumers are rerouted to it, and the
duplicates are archived. Merged and green is not done, and not
consumable: proof is in code tests that assert the calls actually happen;
a live test only confirms deployment. Naming ports, registries, or
classifications without wiring them is paper alignment, not the job.

Every proposal names its **Specialization** (the specific problem) and its
**Generalization** (how it improves the platform), and recommends the best
holistic solution: singular, platform-wide, full-stack, reusing the
platform's existing capabilities. Mechanisms are built once, from
frameworks/libraries where they exist, and consumed uniformly from one
access point, so improving the mechanism needs no consumer change.

## 2. Platform model

- **Hubs and capabilities.** Eleven hubs — OrgHub (CEO), BizHub (CBO),
  ExpHub (CPO), OpsHub (COO), TekHub (CTO), WisHub (CDO), RSIHub (CAIO),
  FinHub (CFO), GRCHub (CLO), InvHub (CIO), SecHub (CISO) — govern the
  ownable Supra capabilities; SupraHub composes them. Capability counts,
  ownership, and placement are authoritative in
  [`../supra/suprahub.md`](../supra/suprahub.md); never restate them from
  memory — verify against the live document and code before answering,
  recommending, or filing.
- **Substrate and shared capabilities.** Substrate: SupraSec / SupraReg /
  SupraSet / SupraRec / SupraWho. Shared: SupraFlo / SupraQue / SupraTik /
  SupraVia / SupraPub / SupraSrv / SupraPay. A standalone capability
  leverages all twelve; anything misplaced inside it is extracted to its
  owning home in the same change. Scheduling, queueing, pay-to-publish /
  send, and non-payment consumption via scheduling, agents, UX, Copilot,
  and Autopilot are in scope for a standalone capability, not optional
  extras.
- **Capability homes.** New code lands in
  `src/supra/<capability>/` with `config/`, `core/`, `ports/`,
  `adapters/`, `gateway/`, and `index.ts` as the one barrel — one alias map,
  one registry, no deep imports. Design records live at
  `docs/architecture/solution/<capability>-design.md`, SupraWays at
  `docs/supra/supraways/<capability>-supraway.md`, and every slice updates
  the capability doc, design doc, and SupraWay in the same PR.
- **Off Durable Objects.** D1 is authoritative for deterministic work; DO
  is for agentic/reasoning only. No application data in DO, no DO
  fallbacks, metering is a real gate (no payment/subscription, no usage),
  and **no DO-to-D1 data migration ever** — logic and schema move, data
  never does, no migration code. All sync/async deterministic work runs
  on SupraFlo R2 as modes over one dispatch; async is a layer over sync
  (dispatch + run id + ledger read) with no behavior lost.
- **Thin agents, one home per capability.** Logic, data, and configuration
  live once in the capability home. Agents are thin reasoning only —
  multi-modal, multi-model, multi-turn, multi-agent — and consume
  capabilities through MCP via their built-in MCP client, never HTTP APIs.
  The V2 API gateway serves non-agent clients (UX/external). Both gateway
  derive from one core and one field-level Zod schema, with thin
  transport-only adapters and a conformance pin, so they stay in sync by
  construction. **Exactly one input path per capability**; MCP/V2/UX are
  gateway over it.
- **Direct MCP registration.** Each subproduct/capability registers its
  own tools directly with the MCP server, invocable by an agent's built-in
  MCP client. No SupraFlo in MCP invocation at all, and no commands layer
  or command registry between the client and the tool. Anything replaced
  by direct registration is deprecated, then archived.
- **Serve, publish, store.** Serve is pull (SupraSrv — that name only, no
  full-name variant), publish is push (SupraPub), and everything served is
  stored.
- **Deprecation, never deletion.** Deprecated code is first deprecated in
  place, then moved to the archive folder path-mirrored with content
  preserved, leaving zero implementation in the live tree. Archiving is
  not deletion — we don't delete anything — and deprecated-in-place is
  not the end state. No dual-reads and no legacy aliases as supported
  paths; old data stays frozen.
- **Model access.** All model settings are externalized configuration
  (config ≠ code), reached through one configurable model port with
  adapters for any provider (Workers AI, Ollama, any LLM) — never
  hard-route to one provider.
- **Platform context homes.** The `PlatformContext` type lives in
  SupraSet, the catalogue/defaults in SupraReg, and gateway resolution in
  SupraSec. Verify the home in code before answering; do not conflate
  them.
- **Configuration.** No hardcoded values: every default, constant, and
  setting is externalized and UX-managed where it is a setting. Drizzle
  schema is the single source of truth; migrations come from drizzle-kit
  generate only, never hand-written.
- **Dependency currency, bounded by ecosystem.** No old or unsupported
  packages, frameworks, libraries, or Docker images; upgrade to current
  supported versions as one fix, majors included. Currency never
  overrides the ecosystem the platform is built on: prove runtime
  compatibility, not just install. (Current holds: hono on 4.x because
  MCP is built on `@hono/mcp`; TypeScript exact 5.9.3 until the ecosystem
  supports the next major. One compiler only, no two-compiler alias, no
  peer-range override to force an unsupported version.)
- **Runtime.** Everything runs in Docker Compose locally; there are no
  deployments. Live tests run in the user's Chrome tab (agent browsers
  cannot navigate to localhost, which does not prove a container is
  down); live POSTs go through Scalar, not terminal curl.

## 3. Work discipline

- **Regression first.** Every assignment starts with a regression check;
  any regression found is documented with root-cause analysis and fix as
  first priority, before other work.
- **Discuss shape before building holistic work** — problem, solution
  options analysis, recommendation, specialization and generalization, in
  simple business and technical terms, brief/precise/concise — even after
  a "fix it". An audit question is not a go-ahead; work starts on an
  explicit go, and scope, exceptions, and out-of-scope calls are the
  user's, never presented as settled by a lane or a worker.
- **Small work, one go.** One issue and one PR for small work, completed
  in one go — never a placeholder expecting a follow-up push, because the
  PR can merge first. Fill in every reference before the PR is created.
  Documentation rides with the next code PR, never a separate docs PR;
  once a PR already exists, fix and merge it rather than closing it.
- **Issues.** Do not create GitHub issues without asking the user first.
  Check existing issues before creating one — no duplicates; update the
  existing issue when one covers the work. Every issue carries a native
  GitHub issue type (Task/Bug/Feature) verified by read-back, and the
  `lane:<lane>` label.
- **Pull requests.** Draft-then-ready: open draft to run preflight, mark
  ready before review/merge, never merge a draft. Auto-merge on every PR
  to main (Dependabot the sole exception), with `auto-merge` +
  `lane:<lane>` labels — remembering that label writes replace the full
  set, so always pass the complete list. PR bodies carry the full issue
  reference (`Qunsultant/cfagent#NNN`), no closing keyword, and
  `Out of scope:`, `Reuse class:`, `Dependencies:`, `Risk:`, and
  `Impact:` lines. Title scope matches the diff.
- **Pins follow design.** A pin that contradicts the agreed design stops
  the work and gets raised — never flip a pin to match behavior for CI
  green. When your own change breaks a rule or gate, fix the change to
  comply; never propose amending the rule or gate to accommodate it.
- **Verification before claims.** Local verification is weaker than CI:
  name what was not run. Diff every push against the remote head and
  fresh main, confirming each removed hunk is intended — a stale tree can
  wipe another lane's live code. Verify PR state, counts, pins, and
  owning lane by fresh read-back before pushing or reporting; verify a
  new PR number via REST before reporting it.
- **Coordination.** Post in Slack `#agentic-org` before starting issue
  work (with the issue number) and after completing (with issue#/pr#).
  Merge existing PRs first, longest-waiting first. Post a fresh
  `MERGE WINDOW` before every rebase/merge round, hold own merges during
  other lanes' windows, coordinate with lanes about to land migrations
  rather than renumbering around them, and post `CLEAR` promptly.
  Prefer a Codespace rebase + force-push over GUI conflict resolution,
  whose merge commit blocks rebase-merge.
- **Always latest.** Always rebase onto main and use the latest code.
  Never show commit hashes in user-facing messages.
- **Honest status.** Every status leads with purpose — what the work is
  for, in plain business terms — then the state verified that minute,
  then what remains owed. Audit questions get yes/no first, then
  evidence (size, listing, caller check, folder structure, check
  outcome). Queued is queued, merged is not consumable, unknown stays
  unknown: never report a queue receipt or an unavailable status as
  success, and never render another broker's failure under its own name.
  Every failure is a coded outcome from the one catalog; a failed read is
  a named empty, never a silent one.
- **Scheduled tasks** run every day; pause only when the quota is
  completed, not otherwise. Complete work within the weekly token limit;
  no activity if the quota is used up.
- **Trading honesty.** Paper-first: no live trading and no automatic
  order placement, promotion, or deprecation without separate human
  authorization. Platform, tenant, user, and broker are different things
  — never conflate tenant with broker. Scheduled runs default to the canonical paper broker/mode
  from one canonical defaults home; jobs run for the broker/mode selected
  in Settings or refuse by name, with no fallback, and no other broker's
  token check ever runs for a tenant that did not select it.
  FILLED/EXECUTED only on an explicit success signal; absent or ambiguous
  status is STATUS UNAVAILABLE, never a fabricated broker reference.

## 4. Consolidation procedure

1. **Every lane updates this document from its own `MEMORY.md`** — the
   explicit invitation above. Add what is missing, correct what is wrong,
   and flag what an existing process document already owns.
2. **Review together** in `#agentic-org`: resolve contradictions against
   the user's rulings (the user outranks every lane's memory), and decide
   each rule's owning document.
3. **Combine into the existing process-index documents**: each rule moves
   into the `docs/agents/` document that owns its domain (GitHub delivery
   into `gitops.md`, and so on), indexed from
   [`process-index.md`](process-index.md) — one process, one document,
   defined once, never duplicated.
4. **Remove this temporary working document** (and its index entry) once
   the combination lands. Until then it stays indexed so no lane has to
   guess where the shared instructions live.
