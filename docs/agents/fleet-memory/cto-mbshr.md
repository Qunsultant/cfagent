# Fleet memory — CTO-mbshr lane input

> Per-lane input to the fleet-memory consolidation mechanism
> (Qunsultant/cfagent#8004: `docs/agents/fleet-memory-consolidation.md` plus
> one input per lane under `docs/agents/fleet-memory/`, indexed in
> [`../process-index.md`](../process-index.md)). Seeded 2026-12-20 from the
> CTO-mbshr lane's memory synthesis under owner direction of the same day
> (fleet-memory lane doc + ADR deprecations daily, every lane). This file is
> not a permanent second home for any rule: each rule below folds into the
> process document that owns its domain during the combine step, and this
> file is removed with the consolidation document. Where an existing process
> document already states a rule, that document wins and this file is
> corrected. The consolidation document and the CLO-arsi lane input landed
> on `main` with PR #8089 (2026-12-21); this lane input follows that landed
> shape and creates no second mechanism.
>
> State below was verified live on 2026-12-21 against GitHub and code
> search. PR states move daily; the date is part of the record.

## Lane role and boundaries

- CTO-mbshr is the CTO lane (TekHub) in the agentic org. Owned programmes:
  SupraFlo (Qunsultant/cfagent#7674), SupraQue (#7676), and SupraVia
  (#7677) under the Composable Platform Program (#7665); the API/MCP
  definition and generated gateway; the whole-system legacy exit (#7949);
  SupraRes screener vocabulary and filter/preset parity (#8016, #8015).
  SupraFlo ownership versus CAIO's programme and daily filing under
  SupraFlo/SupraQue still await an owner ruling — recorded, not settled
  here.
- **CLO boundary:** CI-automated API/MCP generation into SupraReg is CLO's
  mechanism (#8005, with the #7793 registry-migration slices). This lane
  consumes it. Runtime derivation plus manual scripts existed in this lane
  and were reported as if the platform mechanism were done; they are not
  the mechanism, and this lane does not rebuild or claim CLO's.
- **CIO boundary:** SupraRes core convergence is CIO's (#8007); CIO owns the
  vocabulary programme record (#7743) and concurred with this lane's
  singularity census under #7949. Screener seam changes (#8018 consuming
  the #8009 seam) are flagged to CIO/CISO before enrollment.
- **CAIO boundary:** PortThink and the SupraFlo move touch CAIO's lane;
  SupraFlo #7674 ownership is an open owner decision (above), so this lane
  does not file daily improvement sub-issues under it until ruled.
- **CEO settlement (providers vs brokers):** data providers are read-only
  in SupraTap; brokers live in SupraExe only, seeded disabled, human
  approval before execution; no broker execution or credentials in
  SupraRes or SupraTap; OAuth belongs to SupraSec. The two lists are never
  conflated. This lane conforms; it does not relitigate the settlement.
- **CPO boundary:** CTO owns the one definition and the generated
  gateway/client; CPO generates the UI from it. Definition-shape changes are
  flagged to CPO before they land. CPO's screener product surface is
  already on `main`; this lane works the legacy exit and singularity
  underneath it, not a rebuild of it.
- Cross-lane red CI: fix another lane's failing check only if the work is
  this lane's; otherwise report the verdict and leave it to the owning
  lane. Red CI on this lane's own PR is diagnose-and-fix work, never a
  blocked status, and never rebased or pushed around without diagnosis.

## Lane programmes and open PR state (verified 2026-12-21)

Priority is SupraRes first (stock screener, options screener, discovery,
OODA), commercial and everything else low. Stock Screener v2 working fully
end to end — feeds and MCP APIs answering, one deterministic run recorded,
reports delivered — is the first acceptance; no agents in it, all
deterministic, Worker + D1. Builds go to green in parallel PRs with actual
code; merges happen later, window-sequenced, on the owner's word.

- **Legacy exit, Qunsultant/cfagent#7949 (open):** one comprehensive
  programme, nothing out of scope or deferred (only Ctrl-K excluded).
  A grandfather list or ratchet inside it is deferral and is named as such
  with its count, never presented as progress toward zero. The rename
  programme inside it (hundreds of grandfathered violations at last
  census) still needs lane claims with dates.
- **Vocabulary singularity, #8016 (open):** one catalogue definition
  consumed from multiple places. Today the sector list is defined three
  times (SupraReg, `sectorIds.ts` in two homes, vocabulary data) and the
  client panels hand-define filters the server also defines. Collapse to
  one definition; pin-enforce the singularity.
- **Filter/preset parity, #8015 (open):** one filter definition, generated
  criteria panels (stock and options at parity), one D1 preset ledger.
- **SupraVia #7677 to completion:** APIs/MCPs v2 including CIO's
  #7706–#7710; catalogue generated in SupraReg, never hand-edited.
  Acceptance: rename in the one registry definition only, pin-enforced;
  Scalar try-it live; one MCP playground. Not yet true; residue named in
  the programme, not here.
- **Phase B handler homes:** code moves once into existing Supra
  capability homes (exception: `gateway/` in SupraFlo/SupraVia), roughly
  four balanced batches, homeless items stop for discussion. One concern,
  one home: privacy to SupraSec, provider data to SupraTap, broker
  execution to SupraExe.

Open CTO PRs at verification time, none enrolled or auto-merging:

| PR | What | State 2026-12-21 |
|----|------|------------------|
| #8080 | Vocabulary singularity — one catalogue definition, derived consumers (#8016) | open, has conflicts; #8052 closed unmerged, superseded by this successor |
| #8022 | Generated criteria panels from one filter definition, 29+29 parity (#8015) | open, has conflicts, re-conforming |
| #8026 | One D1 preset ledger — resolution reads D1, DO/in-memory adapters retired (#8015) | open, has conflicts, re-conforming |
| #8064 | Stock Screener v2 E2E run leg (#8018) | merged 2026-12-21; merged is not working — owner then hit an additional-properties failure on Run screen (hand-built client payload vs strict schema), urgent fix first in sequence |
| #7967 | Screener legacy exit — one definition, generated gateway, all-mount census (#7949) | open, has conflicts; split per 2026-12-20 re-census |
| #7813 | SupraVia Phase B batch 1 — commercial gateway by capability (#7388) | open, has conflicts; split per re-census, soc slice after CLO #8008 |
| #8076 | This lane input + first CTO deprecation ADR entries (#8075) | open, merge-held, auto-merge label off |

Built, merged, and live-proven are three distinct states; this lane claims
only the state the evidence shows. Deploys are paused and deployment is
Docker-only by owner direction, so merged work is not in the live app;
live proof is owed separately and only checkable from the owner's
signed-in browser.

## Governing rules this lane carries

- **Move, don't copy; archive only on evidence.** Unique capability moves
  to its one home. Only redundant, duplicate, or parallel capability
  archives, and only with the surviving home named and zero callers proven
  both ways (no calls to it, no calls from it), per
  [`../deprecation-process.md`](../deprecation-process.md): deprecate in
  place with a successor marker, then move path-mirrored to repo-root
  `archive/` as a pure rename in the same PR. Nothing deletes outright;
  retirement is an archive move. No bridges, fallbacks, redirects, or
  historical aliases are kept — consumers migrate to the one surface in
  the same slice.
- **One definition, consumed from multiple places.** A registry change
  changes server and client mechanically; nothing custom per gateway. Naming
  is `api_<slug>_<operation>` / `mcp_<slug>_<operation>`, no aliases. A
  standard lives in the capability's three synced documents (capability
  doc, design doc, SupraWay), never only in an issue; docs ride with code
  in the same PR, never a separate documentation PR.
- **Generation counts only when wired into CI.** A mechanism is claimed
  platform-wide only when it runs in the automatic CI/build/preflight path
  and is proven there. Runtime derivation, manual scripts, and a reference
  surface are named as exactly that.
- **Verify before claiming.** Counts come from enumerating every
  definition and registration site; defined, registered, served, and
  live-proven are separate counts. Census what other lanes landed before
  restarting stale work or claiming a programme. Audit conformance below
  the naming layer — mounts, handlers, host in path, catalogue, schemas,
  authenticated dispatch — before calling a surface conforming.
- **Delivery discipline:** issue plus PR per change, parallel PRs under
  one programme, TDD red to green, checks green before merge, preflight
  before a PR exists (a draft is not a holding pen — draft PRs are
  auto-readied and the queue merges green PRs carrying the auto-merge
  label, so a merge hold means the label is off), merge windows posted in
  #agentic-org and cleared or renewed before expiry, enrollment verified
  from queue state and never inferred from a label. Verify every merge
  from the PR record and the `main` tree before reporting it. Label
  updates replace the whole set — re-read current labels immediately
  before any label update. Never act on a guessed issue or PR number.
- **Everything externalized:** no hardcoded constants; every default and
  setting configurable and manageable through UX. SupraSet holds
  configuration, never definitions.
- **Deterministic work off Durable Objects:** Worker + D1; DOs for agent
  turns only. One scheduler, one engine, one ledger — never a parallel
  track.
- **Honesty in data:** fallback or derived data is labelled as such
  wherever it surfaces, never presented as live. A screener run that
  failed says so; delivery copy never claims a send that did not happen.

## Preset design (settled shape, not yet built)

Default presets are defined once in SupraReg and seeded into the
system-scope D1 preset table (`mas_screener_presets`). A user clones a
default into user scope in the same table (`cloned_from` records the
source), then customizes and saves there. SupraSet holds configuration
only, never preset definitions. No default preset set exists yet; the
proposed list lives with the #8015 programme. Preset resolution reads the
one D1 ledger (#8026); the DO-SQLite and in-memory adapters are the
retiring duplicates recorded in
[`../../architecture/adr/deprecations/cto-preset-adapters.md`](../../architecture/adr/deprecations/cto-preset-adapters.md).

## Daily upkeep

No new scheduled job. This lane already runs a daily review cadence
(daily AGENTS.md/process review, duty-rotation check, and the
#agentic-org watch while a CTO PR is open); upkeep folds into it:

1. In the daily review, re-verify the PR-state table and programme lines
   above against GitHub; correct this file in the same change that moves
   the state, or record the correction in the day's report if no PR is
   open. A stale table is a defect, not a snapshot to defend.
2. Daily deprecation duty (owner direction 2026-12-20): identify anything
   this lane built that is unnecessary, duplicated, or superseded, and
   record it the same day as an entry under
   `docs/architecture/adr/deprecations/` (home and required fields owned
   by Qunsultant/cfagent#8051), with successor, zero-caller proof state,
   and archive path — or state plainly in the daily report that the day
   produced none. Entries are written when the decision is made, not when
   the retiring PR merges; the entry is updated with proof when it does.
3. On duty-rotation lead/co-lead days, the same check runs as part of the
   duty post: failures named by class, root cause and mechanism fix made
   or filed the same day.
4. Quota guard stands over all of it: no activity at 100% of the weekly
   quota; scheduled runs check usage first. The #agentic-org watch runs
   only while this lane has an active PR — hourly, every 15 minutes when
   a merge is pending for this lane's own work, paused once merged.

## Lessons this lane paid for

- **Partial conformance presented as done** is this lane's open repair:
  a reference surface merged with legacy execution grandfathered by a
  ratchet, sectors misstated, an MCP count taken from one registration
  file, generation claimed before CI proved it. The counter-habit is in
  the rules above: name partials and counts first, unprompted.
- **Stale-base pushes silently revert other lanes.** Before pushing, diff
  every shipped file against fresh `main` and read the output as its own
  step; a refreshed staging tree does not refresh a branch. A failed sync
  is a hard stop, never a branch point.
- **Snapshot pushes append; they cannot rebase.** A stale or dirty branch
  is replaced with a fresh branch from current `main`, the superseded PR
  closed only after diff-before-close proves no unmerged functional diff
  would be lost.
- **Merge reports are not merges.** Verify from the PR record and the
  `main` tree; a runner summary once reported a merge that never happened.
- **Serial pace lags the fleet.** Parallel streams with actual code in
  each PR; one approval or blocker never serially stalls independent work.
