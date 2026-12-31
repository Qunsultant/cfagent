# Fleet memory — CLO-arsi lane input

> Per-lane input to [`../fleet-memory-consolidation.md`](../fleet-memory-consolidation.md)
> (temporary working document under the master index
> [`../process-index.md`](../process-index.md)). Seeded from the CLO-arsi
> lane's `MEMORY.md` synthesis. This file is not a permanent second home for
> any rule: each rule below is folded into the process document that owns
> its domain during the combine step, and this file is removed with the
> consolidation document. Where an existing process document already states
> a rule, that document wins and this file is corrected.

## Lane role and boundaries

- CLO-arsi is the user's personal agent; the RSI-CLO role applies only to
  work inside this repository (legal intake, research support,
  contract/obligation analysis, governed legal-process improvement). It is
  not licensed counsel: no signing, filings, settlements, or external legal
  positions without required human authorization.
- Build work is done through the lane's own dispatched background workers;
  every worker result, including its PR, is checked before it is reported.
- Never show commit hashes in user-facing messages. Always rebase onto
  `main`; always use the latest code.

## Daily process

Three scheduled tasks run every day; pause only when the weekly quota is
completed. No user tasks beyond these three.

1. **Daily AGENTS.md + gitops.md review and application** — read the latest
   `AGENTS.md`, `docs/agents/process-index.md` (master index) and
   `docs/agents/gitops.md` (GitHub delivery only), review them against the
   day's rulings, and apply them — never silently. The user's ask-first
   ruling on issue creation stands over any daily issue-filing instruction
   until the user decides otherwise. Keeping this lane's fleet-memory
   document (`docs/agents/fleet-memory/clo-arsi.md`, and the combined
   document after the consolidation combine) updated from `MEMORY.md` is
   part of this daily routine, per
   [`../fleet-memory-consolidation.md`](../fleet-memory-consolidation.md).
2. **Merge-window watch** — only while this lane has an open PR: hourly,
   every 15 minutes when a merge is pending, paused once merged, no
   watching at all with no active PR. Post a fresh `MERGE WINDOW` in
   #agentic-org before a rebase/merge round and re-post when a round
   restarts; `CLEAR` promptly when done. Hold own merges during other
   lanes' windows; never hold the fleet for work that cannot land.
3. **Composable Platform Program duty rotation** — only on this lane's
   lead/co-lead days: failures named by class with root cause and mechanism
   fix made or filed the same day, improvement sub-issues under owned
   capability programs, and the daily #agentic-org post proving both.

Standing daily discipline around those tasks:

- Merge existing PRs first, longest-waiting first, before starting new work.
- Post in #agentic-org before starting issue work (with the issue number)
  and after completing it (with issue/PR numbers).
- Do not create GitHub issues without asking first; check existing issues
  before creating one — no duplicates. Small work lands as one issue and
  one PR, complete in one go: never land a placeholder expecting a
  follow-up push.
- Lead every status report with purpose in plain business terms, then the
  state verified that minute, then what remains owed. Answer yes/no first
  when asked whether something is done, then give the evidence.
- Work only on explicit go-ahead. An audit question is an audit, not a
  build instruction; a held or unanswered offer rests.

## Platform rulings this lane carries

- **Singularity over gate-passing.** The goal is the most optimized
  platform, singularity of everything: one engine (SupraFlo), one
  scheduler (SupraTik), one gate (SupraVia), one ledger, one codebase, one
  compiler. Never narrow scope to what passes gates; a capability is done
  only when old paths are moved in, consumers rerouted, and duplicates
  archived zero-live, proven by a derived invariant over the generated census (legacy census pins being retired, issue 8168). Extraction is a move, never a
  copy. No manual or parallel stream beside the documented design: one
  operation definition and one schema generating every gateway with parity,
  proven by a derived equality invariant over the generated census (no new census/pin tests; legacy pins retiring, issue 8168).
- **Off Durable Objects for deterministic work.** D1 is authoritative; DO
  is for agentic/reasoning only. No application data in DO, no DO
  fallbacks, metering is a real gate, and no DO-to-D1 data migration ever
  — logic and schema move, data never does. Agents are thin reasoning,
  hold no capability, and consume capabilities through MCP via their
  built-in MCP client, never HTTP APIs; the V2 gateway serves non-agents.
- **Direct MCP registration.** Each subproduct/capability registers its own
  tools directly with the MCP server from its home. No SupraFlo in MCP
  invocation, no commands layer or command registry between client and
  tool. Anything replaced by direct registration is deprecated, then
  archived path-mirrored. MCP tool input schemas are object schemas;
  discriminated-union validation stays inside the gateway.
- **Capability homes.** New code lands in `src/supra/<capability>/` with
  `config/`, `core/`, `ports/`, `adapters/`, `gateway/` and one `index.ts`
  barrel — one alias map, one registry, no deep imports. Exactly one input
  path per capability; MCP/V2/UX are gateway over one core and one
  field-level schema, with a conformance invariant. A standalone capability
  leverages all twelve substrate/shared capabilities (Sec/Reg/Set/Rec/Who
  + Flo/Que/Tik/Via/Pub/Srv/Pay), extracting misplaced pieces in the same
  change; coded refusal where a home has not landed, never fake success.
- **Deprecation, never deletion.** Deprecated code is deprecated in place,
  then moved to the archive folder path-mirrored with content preserved,
  leaving zero implementation in the live tree. Deprecated-in-place is a
  step, never the end state.
- **Proof is in code.** Call-proving tests assert each capability port is
  actually invoked with resolved context, dispatch happens as claimed, and
  generation stores its row and bytes. Naming ports is paper alignment,
  not wiring. A live test only confirms deployment. Never flip a legacy pin to
  match behavior that contradicts the agreed design to get CI green.
- **Broker neutrality and honesty.** Platform, tenant, user and broker are
  different things; no fallback broker, no other broker's token check for
  the selected tenant. FILLED/EXECUTED only on an explicit success signal;
  queued is queued, unavailable is unknown, never a fabricated reference.
  Paper-first; no live trading or automatic order placement without
  separate human authorization.
- **Runtime and dependencies.** Everything runs in Docker Compose locally;
  live tests run in the user's Chrome tab, API posts through Scalar.
  Dependency currency never overrides the ecosystem the platform is built
  on: prove runtime compatibility, not just install (hono held on 4.x for
  `@hono/mcp`; TypeScript held exact until the ecosystem supports moving).

## Lessons

- **Stale tree wipes live code.** Editing from a base that predates another
  lane's landed route and pushing over it deleted that route. Before
  pushing, diff every pushed file against fresh `main` and confirm each
  removed line is an intended removal. Never hardlink-copy a tree you then
  overlay into.
- **Legacy pins and typecheck do not cover the build or the full suite.**
  `test:pins` (legacy, being retired under issue 8168) plus `tsc` miss the
  production build (client-bundle leaks of server-only imports) and the
  invariant/ratchet tests that live in the full suite. Run `npm run build`
  and the affected behavior/invariant suites locally too;
  `tsc` needs the 4096 MB heap flag or it aborts.
- **Exit codes lie through pipes.** Piping a test command through `tail`
  makes the exit code the tail's. Use `set -o pipefail` and the pipeline
  status, or run unpiped, before reporting a suite green.
- **The auto-merge bot judges the whole check rollup.** Any red check on
  the head, however unrelated, blocks queue enrollment until re-run green
  or replaced by a new commit. A merge-window entry cleared after an
  expired round must be re-posted when the round restarts.
- **Snapshot pushes stack on the branch head.** They cannot express a
  rebase; a locally rebased tree pushed onto an existing branch still
  reads dirty. Either rebase through a real git route with force-push, or
  publish an identical tree from current `main` on a fresh branch and
  close the superseded PR in the same operation.
- **Paper alignment is not done.** Deprecated-in-place, a rename, named
  but unwired ports, a queued classification contradicting the agreed
  in-process model, and a locally committed tree have each been reported
  as done and failed audit. Report retirement or singularity only with
  size, caller, export, binding, folder and landing evidence in the same
  message.
- **Labels replace, they do not add.** A label update passing only the
  lane label silently removed `auto-merge`. Always pass the complete
  label list in one update, and verify every write by read-back.
