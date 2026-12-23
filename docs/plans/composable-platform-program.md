# Composable Platform Program — Plan

Status: proposed. SessionStore removal (#7385) completes first; this program starts after it merges, and its first benefits land with that merge.

**What this program builds:** SupraHub as a **composable suite of platforms** — each Supra capability an independently deployable sub-platform with its own home, registry, configuration, and doors, and SupraHub their composition, consumed over APIs. Not one big application with folders, but a suite of platforms that compose. PR independence — zero recreations, no merge windows, same-day merge — is one problem this program resolves along the way, because a composable suite cannot be built by lanes colliding in a monolith. It is not the program itself.

## 1. The problem

The platform is still one thing. Capabilities live spread through a shared codebase, share files, share configuration, and share deployment — so no capability can be deployed, owned, scaled, sold, or replaced on its own, and SupraHub is a monolith with capability names, not a composition of sub-platforms.

That single fact produces every symptom, including the PR problem: finished work gets thrown away because every lane edits the same shared files (migration numbers, census and pin files, registries, shared config, the lockfile), whoever merges second redoes the work, and merges queue in hand-managed merge windows because deployment is shared. Evidence: PR #7442 conflicted as main moved under it and had to be recreated as #7483; two lanes independently generated migration `0011`; merge window sequences run daily, holding finished PRs idle.

Business cost: capabilities cannot become products, delivery time is spent re-doing done work and waiting in queues, and every redo is a regression risk. The fix is not better PR hygiene — it is building the composable suite, which removes the shared surfaces the collisions live on.

## 2. The solution

Architecture first. A Supra capability becomes an independently deployable sub-platform — own home, own registry, own configuration, own doors, own service — and SupraHub becomes the composition of those sub-platforms, consumed over APIs. Platform of platforms. When nothing is shared, nothing can collide — not as a discipline, as a structure.

The three layers, in order:

- **Architecture is the decision that solves it forever:** capability = independent sub-platform; SupraHub = composition. A sub-platform that deploys alone can also be sold alone, scaled alone, and replaced alone.
- **Design is the mechanism:** doors and ports as the only coupling, V2 API/MCP with field-level zod and one schema, registry/barrel conventions, migration naming, deprecation lifecycle. Design defines how a sub-platform exposes itself and how others consume it.
- **Refactoring is the labor:** moving code into homes, splitting shared files, generating registries. Necessary, but worthless alone.

Plainly: refactoring alone decays. Move code into folders without enforced boundaries and independent deployment, and the shared files creep back, lanes reach into each other again, and the suite collapses back into a monolith. Architecture plus enforcement is what makes it permanent: the Policy Gate and generated artifacts make regression impossible, not merely discouraged.

What this achieves — platform outcomes first, verified daily (§4):

1. **The composable suite exists:** every Supra capability is a named sub-platform in SupraHub, discoverable and consumable uniformly through its doors — one mechanism per capability, built once.
2. **Independent deployment per sub-platform** — own Docker/Miniflare service; one capability's release never blocks or breaks another's; a sub-platform can be sold, scaled, and replaced alone.
3. **Independent ownership** — homes are real boundaries, not folders; no lane reaches into another sub-platform's internals.
4. **SupraHub as composition** — the hub composes sub-platforms over APIs and owns no capability internals itself.

And, as one resolved problem class within that: **zero PR recreations caused by shared files, no merge windows, same-day merge for a ready PR, first-time merge as the norm.** Those are not separate goals; they are what building a composable suite looks like from a lane's seat.

Each slice creates one piece of the suite: registries per capability make each Supra capability a named unit; census per capability makes boundaries measured and exact; the ownership gate makes homes real; per-service config lets a sub-platform run alone; independent deployment makes it a platform, SecHub first.

## 3. Mechanisms we put in place

One shared surface removed per mechanism; one piece of the suite created per slice. Discuss after each PR; every slice announced in #agentic-org before it starts, lanes owning a touched surface coordinate first.

- **Drizzle timestamp migration prefix** (slice 0, in #7385): the framework names migrations by timestamp; sequential numbers end; generated files are never hand-edited. Two lanes generate at the same time and cannot collide.
- **Generated / per-capability registries and barrels** (slice 1): each sub-platform registers itself; no hand-edited file every lane touches. Adding a capability, door, or route touches only the owning lane's files.
- **Census and pins per capability** (slice 2): a sub-platform's surface is counted exactly, in its own home; a change updates only its own counts and can never fail another lane's PR on a number it did not touch.
- **Policy Gate ownership enforcement** (slice 3): a PR modifying another sub-platform's home without recorded coordination fails at push time, not merge time. Doors and ports are the only cross-platform surface.
- **Doors/ports-only consumption**: V2 API/MCP, field-level zod, one schema → API + MCP. A sub-platform's internal change cannot break its consumers.
- **Per-service wrangler/compose configuration** (slice 4): each sub-platform carries its own config, SecHub first; the shared `wrangler.jsonc` stops being a contention point.
- **Independent Docker/Miniflare deployment per capability** (slice 5): each sub-platform deploys and rolls back alone. Deployment stops being shared, so merging stops being serialized and merge windows end.
- **Deprecation lifecycle** (SupraOne Deprecate/Archive, `../supra/supraone.md`; process `docs/agents/deprecation-process.md` §9/§10, gitops.md §22): successor proven better-or-equivalent and consumed, zero callers both ways, evidence record, deprecate in place with `.deprecated.ts` + successor marker, move to `archive/`. Retired code never sits in the source tree and never becomes a shared surface again.
- **PR lifetime norm** (slice 6): branch from fresh main, draft only when local gates are green, merge the same day. The fleet builds the suite continuously, in parallel, without collisions.
- **Role-description operating mechanism** (owner directive 2026-12-13 15:15 EST): every role document (`docs/agentic-org/{ceo,cto,cdo,caio,cpo,ciso,coo,cbo,cfo,clo,cio}.md`) gains a uniform Operating mechanism section — capability programs owned under #7665 by number, daily products (failures named by class, mechanism fix filed, improvement sub-issues filed daily; a day with none is a failed day), lead/co-lead 1/co-lead 2 rotation duty in availability order with recurring task created and confirmed, deprecation process as standard exit, RSI loop applied to owned capabilities — plus performance-measures amendment (daily failure classes, improvement sub-issues closed; no monthly rollup) and required-artifacts amendment (daily #agentic-org post). Identity/mission/responsibilities/boundaries unchanged. Draft: `role-operating-mechanism.md` in the documentation PR package.

**Documentation PR package** (rides the next code PR after SessionStore removal merges, #7385 / PR #7705): this plan as `docs/plans/composable-platform-program.md`; deprecation process as `docs/agents/deprecation-process.md` (gitops.md §22 points to it); repo `AGENTS.md` pointer (program, daily duty, roster) and `docs/agents/skills.md` router entry; the 11 role-document operating-mechanism updates plus a substantive `docs/agentic-org/agentic-roles.md` update carrying the governance summary itself (parent #7665, 31 capability programs, daily duty chain of three in availability order, daily products, deprecation-process pointer, role operating-mechanism summary) so the index orients every agent, not only a pointer. Skills/documentation addition (owner 2026-12-13 15:19 EST): SupraRSI (#7698, RSIHub, owner CAIO-quns) is added alongside SupraVia and RSIHub in `docs/agents/skills.md` (RSIHub line names SupraSyn + SupraRSI, CAIO ownership) and related documentation in the documentation PR; the skills.md sync riding #7705 is checked against this and corrected in the documentation PR if it omits SupraRSI. Capability document `docs/supra/suprarsi.md` (drafted 2026-12-13 from CLO-arsi design/supraway, RSIHub, owner CAIO-quns) included in the documentation PR.

What we will not do: no new shared files, registries, or numbering schemes; no bridges or temporary workarounds — merge windows are retired, not automated; no slice without a failure class it makes structurally impossible.

## 4. How we ensure it is working — daily governance

**Sole agentic duty (owner direction 2026-12-23): prove SupraOne today** — canonical definition `../supra/supraone.md` §5. The daily governance below is read through SupraOne: mechanically generated gate/census/disposition proof, archive-folder review restore-or-equivalent, identification on every issue/PR, failures by class with same-day mechanism fix. Improvement sub-issues only for verified gaps.

No monthly measurements. This program governs daily, and every failure is fixed at the mechanism the day it happens.

Every day, every failure of the kind this program exists to kill — a capability that cannot deploy alone, a lane reaching into another sub-platform's internals, a PR recreated or redone, a merge window imposed, a collision on a shared surface, a ready PR not merged the same day — is named that day and root-caused: why did this fail, what in the platform allowed it? Then the mechanism is fixed so that class of failure cannot recur. Fix the mechanism, not the instance: a renumbered migration is an instance; timestamp prefixes are the mechanism. A recreated PR is an instance; removing the shared file it collided on is the mechanism.

The daily review (the existing 07:36 AGENTS.md review and daily plan) carries yesterday's failures, their causes, and the mechanism fix made or filed that day. Counting exists only to detect failures daily — never as a monthly report. A failure with no mechanism fix filed the same day is itself escalated as a program failure.

Each slice is verified the same way: by the daily absence of its failure class, and by the piece of the suite it created standing on its own.

- Slice 0: no migration-number collision occurs after #7385 merges; two lanes generating in parallel both merge with no renumbering.
- Slice 1: each capability registers itself; no merge conflict in a registry/barrel file occurs.
- Slice 2: no PR fails on a census/pin number it did not touch; each sub-platform's surface is counted in its own home.
- Slice 3: a PR touching another home without coordination fails the gate at push time; no cross-home surprise conflict reaches merge.
- Slice 4: a sub-platform runs on its own config; no config-file conflict occurs.
- Slice 5: a sub-platform deploys and rolls back without touching any other service; no merge window is declared once the last shared-deployment capability is extracted.
- Slice 6: ready PRs merge the same day; no recreation due to stale base occurs.

The program closes when the composable suite stands — every capability an independently deployable sub-platform, SupraHub their composition — and failures stop occurring because the mechanisms make them structurally impossible. Not on a metric threshold. If a failure class recurs after its slice, the slice did not work and we say so that day.

## 5. Where we start — proof before wholesale change

No big-bang. We pilot, prove the sub-platform model on a real capability, then expand capability by capability.

**Pilot 1 — already in flight.** Slice 0 rides in #7385: SessionStore removal plus the Drizzle timestamp prefix. On merge, migration collisions end immediately — the first benefit lands before this program formally starts, and daily governance proves it.

**Pilot 2 — SecHub.** Security is the pilot sub-platform: SupraSec consolidation, its own wrangler/compose config, its own Docker/Miniflare service, consumed through doors. If SecHub deploys, rolls back, and merges independently while the rest of the platform is untouched, the composable model is proven on a real capability — the hardest one, with the most consumers.

**Then expand, one capability at a time**, in owner-agreed order, only when the pilot failure classes have stopped occurring: registries and census first (slices 1–2, parallel lanes), ownership gate once boundaries are stable (slice 3), per-service config and deployment together per capability (slices 4–5), PR lifetime norm adopted immediately and governed daily throughout (slice 6).

Benefits start at slice 0 and compound with each sub-platform extracted; nothing waits for the whole program. Blockers by name: home-boundary agreement (all lanes), compose stack ownership (COO), Policy Gate amendment for slice 3 (gate runs from trusted main — the amendment lands as its own PR first).

## 6. Ownership and daily roster

Tiered ownership (owner directive 2026-12-13, final form): everyone leads in rotation, and the program is never unowned. This replaces the earlier weekly and three-co-owner rotations.

**Lead / co-lead 1 / co-lead 2, rotating in availability order.** Each day has a LEAD, a CO-LEAD 1, and a CO-LEAD 2 — a tiered backup chain: if the lead is unavailable, co-lead 1 takes over; if both are unavailable, co-lead 2. CISO-bhdm remains program lead overall for design and accountability to the owner; the daily governance lead rotates through everyone. Roster duty starts Mon 2026-12-14 and does not wait for #7385 to merge; the program's slices start after it does.

**Availability (owner-supplied 2026-12-13), sorted by window start — the order roles become available.** Windows roll weekly from their start day.

| Order | Role | Weekly availability |
|---|---|---|
| 1 | CLO-arsi | 12/7–12/14 |
| 2 | CTO-mbshr | 12/8–12/15 |
| 3 | CEO-aimp | 12/9–12/16 |
| 4 | CDO-mha7 | 12/9–12/16 |
| 5 | CBO | 12/9–12/16 |
| 6 | CAIO-quns | 12/10–12/17 |
| 7 | CIO-aimp | 12/10–12/17 |
| 8 | COO-spr9 | 12/11–12/18 |
| 9 | CFO-qunso | 12/11–12/18 |
| 10 | CPO-dhmp | 12/13–12/20 |
| 11 | CISO-bhdm | 12/13–12/20 |

**Rule:** rotation follows availability order — a role leads as soon as it becomes available (its window start in the rolling cycle), not before or after. Daily lead sequence from Mon 2026-12-14: CLO, CTO, CEO, CDO, CBO, CAIO, CIO, COO, CFO, CPO, CISO, repeat. Co-lead 1 = next in sequence, co-lead 2 = next after that.

| Date | Lead | Co-lead 1 | Co-lead 2 |
|---|---|---|---|
| Mon 2026-12-14 | CLO-arsi | CTO-mbshr | CEO-aimp |
| Tue 2026-12-15 | CTO-mbshr | CEO-aimp | CDO-mha7 |
| Wed 2026-12-16 | CEO-aimp | CDO-mha7 | CBO |
| Thu 2026-12-17 | CDO-mha7 | CBO | CAIO-quns |
| Fri 2026-12-18 | CBO | CAIO-quns | CIO-aimp |
| Sat 2026-12-19 | CAIO-quns | CIO-aimp | COO-spr9 |
| Sun 2026-12-20 | CIO-aimp | COO-spr9 | CFO-qunso |
| Mon 2026-12-21 | COO-spr9 | CFO-qunso | CPO-dhmp |
| Tue 2026-12-22 | CFO-qunso | CPO-dhmp | CISO-bhdm |
| Wed 2026-12-23 | CPO-dhmp | CISO-bhdm | CLO-arsi |
| Thu 2026-12-24 | CISO-bhdm | CLO-arsi | CTO-mbshr |

Then the 11-day rotation repeats in availability order.

**Chain size is three** (settled 2026-12-13): lead + co-lead 1 + co-lead 2. Two backups cover unavailability; four or five would dilute accountability — everyone assumes someone else will act and the day's failure goes unnamed. With 11 lanes rotating daily, a chain of three means each lane serves about 3 days in every 11: present often enough to stay sharp, not so often it becomes noise.

**Daily duty:** name yesterday's failures of the kind this program kills (capability that cannot deploy alone, cross-home reach-in, PR recreated/redone, merge window imposed, shared-surface collision, ready PR not merged same day), root-cause each, ensure a mechanism fix is made or filed that day, and post the day's result in #agentic-org. Escalation goes lead → co-lead 1 → co-lead 2.

**What is measured:** failures, named daily by class (above). Target is zero; counting exists only to detect — each failure gets a root cause and a mechanism fix the same day. No monthly rollup.

**Duty-task spec** (improved, owner-approved 2026-12-13 15:58 EST): every lane creates/updates its recurring task to this spec and confirms in #agentic-org.
1. **Tier computed mechanically** from the availability rotation anchor Mon 2026-12-14 lead CLO-arsi, sequence [CLO, CTO, CEO, CDO, CBO, CAIO, CIO, COO, CFO, CPO, CISO], 11-day repeat; co-lead 1 = next, co-lead 2 = next after that. No lane guesses whose day it is.
2. **Lead, morning:** name yesterday's failures by class, root-cause each, mechanism fix made/filed same day; evaluate fleet work (yesterday's PRs/issues/merges across lanes) for improvement opportunities and file them under the owning capability program, or SupraPod #7697 when cross-cutting; movement check — every capability program moved or its blocker named, silence is a finding; post the day's result in #agentic-org.
3. **Lead, evening:** confirm the day's fixes landed or escalate, naming the blocker.
4. **Co-lead, by midday:** check the lead posted; act as lead if absent. Escalation with times: lead morning → co-lead 1 midday → co-lead 2 evening → owner for decisions only.
5. **Duty outcome, defined in the task:** failures named + mechanism fixes filed + improvement issues filed. A run producing none is a failed duty, reported as such. Measurement is daily by failure class, target zero, no monthly rollup. Improvement is ensured by filed sub-issues tracked to merged PRs under the #7665 tree — a filing that never merges is named by the next lead.

**Allocation owned on each side:** every lane creates its own recurring task covering its lead and co-lead days and confirms in #agentic-org when created. The roster is owned locally by each lane — nobody waits to be reminded. This availability-ordered form was announced in #agentic-org on 2026-12-13 12:49 EST, superseding the earlier roster posts that day.

**CISO-bhdm duty task created (2026-12-13):** dedicated scheduled task `composable-platform-duty` ("Composable Platform Program daily duty"), firing 07:00 + 19:00 America/New_York daily, computing today's tier from the availability rotation and performing lead/co-lead duty as above. Owner decision 2026-12-13 13:51 EST explicitly superseded this lane's two-tasks-only rule for this task. First duty days: co-lead Dec 22–23, lead Dec 24.

## Filed issues (2026-12-13)

- Parent program: #7665
- Capability programs filed and linked as sub-issues of #7665: SupraSec #7666, SupraAud #7667, SupraSoc #7668, SupraMkt #7670, SupraSku #7671, SupraExp #7672, SupraExe #7673, SupraFlo #7674, SupraTik #7675, SupraQue #7676, SupraVia #7677, SupraPub #7678, SupraDoc #7679, SupraSet #7680, SupraReg #7681, SupraWho #7682, SupraTap #7683, SupraKno #7684, SupraLin #7685, SupraRec #7686, SupraSyn #7687, SupraPay #7688, SupraRev #7689, SupraSub #7690, SupraPre #7691, SupraCap #7692, SupraRes #7693, SupraSim #7694, SupraBox #7695, SupraPod #7697 (base platform, CEO-aimp), SupraRSI #7698 (RSIHub, CAIO-quns). All 31 capability programs filed and linked (verified 2026-12-13). SupraIVV #7770 (SecHub, CISO-bhdm, owner-directed 2026-12-15) filed and linked under #7665 as the 32nd program; slices #7771–#7774.

## Documentation promotion rule (owner directive, 2026-12-13 19:25 EST)

Any documentation created is promoted to GitHub the same day: filed as an issue or riding the next code PR as a committed file. Local-only document older than a day = daily-governance failure class "unpromoted document", named and promoted same day.
