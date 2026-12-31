# Fleet memory — cio-aimp lane input

> Per-lane input to [`../fleet-memory-consolidation.md`](../fleet-memory-consolidation.md)
> (temporary working document under the master index
> [`../process-index.md`](../process-index.md)). Seeded from the CIO lane's
> `MEMORY.md` synthesis — decisions, rulings, lessons, mistakes and
> prevention, not a raw dump. This file is not a permanent second home for
> any rule: each rule below is folded into the process document that owns
> its domain during the combine step, and this file is removed with the
> consolidation document. Where an existing process document already states
> a rule, that document wins and this file is corrected.

## Decisions and rulings (owner, binding)

- CIO lane is investment intelligence/governance: research, scoring, recommendation,
  simulation and paper-trade validation only. The CEO is the human investment
  authority; CIO-prot never places/routes/approves a live order, never approves its
  own strategy promotion, never changes risk gates or scoring weights, and holds no
  broker credentials or signing keys.
- Catalog-first: one lossless server-side source for the InvHub investment catalog
  (SupraReg machinery, SupraRes definitions). Every options strategy carries the
  directional classification (very_bearish / bearish / bullish / very_bullish /
  directional / neutral) first-class at selection; stock strategies get the same
  coverage; definitions are clean data, entries default ACTIVE, `disabled` is the
  reversible off-switch.
- DOs host agents/reasoning only; deterministic machinery runs on Worker + D1 +
  Queues + Workflows in SupraHub capabilities. No Worker→DO callback, ever.
  ResearchAgent elimination (2026-12-17): archive outright, no thin shell, zero
  functional binding in `wrangler.jsonc`; phase 1 (#7895) is this PR's change set.
- Singularity: one engine, one scheduler, one ledger, one API way. SupraTik is a
  dispatcher/gateway (COO-owned, TekHub runtime stewardship); SupraFlo is the only
  executor. Data boundary (owner corrected 2026-12-22): Supras leverage SupraTap
  to get any kind of data — SupraRes gets research data through SupraTap, never
  direct providers; SupraExe (execution) owns the write path with human
  approval; no live-order path from SupraRes.
- Hub reallocation (2026-12-17): SupraAud + SupraIVV → GRCHub; SupraDoc + SupraPub
  → OpsHub (TekHub keeps runtime stewardship); SecHub = SupraSec + SupraWho.
  Allocation is stated hub-side only; capability docs/ways never mention a hub.
- Parallel CIO PRs authorized 2026-12-20 20:02 EST (overrides one-at-a-time);
  automated delivery confirmed 2026-12-21: enroll on green, no merge
  windows/CLEAR sequencing — fleet windows are coordination, not a CIO gate.
- Docker is the only runtime (localhost:8787); no cloud deployment.

## Lessons learned

- Snapshot-push cannot rebase an existing branch: `push_files` commits onto the
  branch's current head, so a conflict-resolved rebase pushed that way stays dirty
  and re-hits the conflict at merge. A rebased branch needs a fresh branch from
  current main. A single ~9.73 MiB snapshot also fails with MCP HTTP 413 despite a
  documented 16 MiB limit — split pushes into ≤2 MiB batches, conflict-resolved
  files last.
- Tier 1's affected-suite cap (40) can silently drop changed test files. When a
  changed test file matters, run it directly and say so; "Tier 1 green" alone does
  not prove the changed suite ran.
- Never restate a live number or set from a pinned doc — point at the source.
  Pointer files (AGENTS.md, skills.md) drift by copying counts, enumerating live
  sets, and by omission of new governing homes. The One-Way Register census
  (#7962) guards tables/JSON, not prose — grep-verify prose claims ("single home",
  counts, classification lines) before citing them.
- Duplicate-search before drafting must search by the finding's own terms, not the
  planned title, across open issues including out-of-scope spin-offs.
- A lane doc prescribing a fix is evidence for a recommendation, not the ruling.
  Fleet-claimed directions (e.g. Venus/Mars attributions) are not owner decisions
  until verified against owner words in the record.

## Mistakes and prevention

- PR churn (replacement-PR chains after ejections/dirty reads, Dec 13 and Dec 17):
  prevention is escalation with timeline evidence on clean-replay ejection —
  rebuild is never the first response; a fresh branch is taken only on a proven
  ancestry defect with the owner's go.
- State claims ahead of verification (planned homes presented as real, stale local
  trees): prevention is fresh-main verification of existence, consumers and
  residency with file:line citations before any scoping claim; local git fetch is
  broken, so verification runs against GitHub-API/tarball-fetched main.
- Touching an oversized file without splitting it, and parking unowned tables in a
  holding file (Dec 17): split-on-touch/move-on-touch now govern every touch —
  per-capability schema files in the same PR, every table allocated immediately,
  no holding files.
- Re-asking decided questions (migration numbering, roster renewal): decided items
  are tracked and applied without a second telling; mechanical coordination is
  settled with the fleet, only direction/scope/risk calls go to the owner.
- Flagging a local draft is not promoting it: documentation reaches GitHub the same
  day, riding code PRs; no local-only documents.

## Open items this lane is carrying

- ResearchAgent elimination phases 2/3 follow phase 1 (#7895) landing:
  entry paths re-pointed, then the class archived with zero functional
  binding in `wrangler.jsonc`.
- Owner decisions pending: SupraSrv placement (extension recommended), deprecation
  single home, close #7201 as superseded, extend the One-Way census to
  prose/pointers, Venus-authority confirmation, `risk_reversal` primary class.
