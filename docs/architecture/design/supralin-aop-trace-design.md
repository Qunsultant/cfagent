# AOP P1 build design — #2216 trace block + #1969 catalog rendering

**Status as of promotion (2026-12-11):** design record, built:
`src/services/screenerTrace.ts` and `tests/screener_traceinfo_2216.test.ts`
(plus the wrapper test) are in the promoted tree, and the guard alert
renders from the catalog with the trace block. #2216 remains open at
promotion and owns any remaining trace coverage; the wider catalog-rendering
programme is #1969 (open). The branch/worktree lines below are the
2026-10-29 build context.

Branch: `feat-screener-traceinfo-2216` (from main eebb61e). Claim: #2216 comment 6488848624.
Worktree: `~/workspace/aop-p1-inventory` (main eebb61e code; npm ci green).

## The gap, proven at three layers (2026-10-29 00:35/00:42 AUTH_003 episodes)

1. Guard opts (`etradeAuthPreflight.ts`, `guardScheduledETradeAuth`) carry only
   userLogin, environment, kind, label. No schedule/run/job ids.
2. `ScreenerRunOutcome` (`screenerFollowups.ts`) carries universe, thesis,
   deliveryId — no runId, scheduleId, jobId, workflow, stage, firedAt.
3. The audit event (`scheduledTasks.ts` guardScheduledAuth) records only
   `{userLogin, kind, alerted}` — no run/schedule identity.
4. The Slack alert text itself is hand-built (preflight lines ~242-250) even
   though `codedMessage("AUTH_003")` already exists and the run-record error
   already uses it. The alert duplicates catalog text instead of rendering it.

The :35/:42 pair is consistent with guard alert + bridge/followup legs of
related runs, but the messages alone cannot distinguish a second schedule
(SP100) from a followup re-report — that is exactly what the trace block fixes.

## Changes (one slice, same builders, no new message system)

1. NEW `src/services/screenerTrace.ts`: `ScreenerTrace` type + `formatTraceBlock()`.
   Fields: scheduleId?, scheduleName?, runId, workflow, trigger, stage, jobId?,
   firedAt, runAs, universe?, thesis?, auditEventId?.
   Rendered as a compact labeled block appended to the message, e.g.
   `Schedule: … / Run: … / Workflow: autonomousOptionsAnalysis / Stage: auth guard /
   Fired: … / Run-as: …` (exact format pinned by test).
2. `etradeAuthPreflight.ts`: guard opts gain `trace?`. Alert text becomes
   `⚠️ ${codedMessage(code, detail)}` + trace block. `authMissingMessage` /
   `authBlockedMessage` (run record) unchanged — already catalog-rendered.
3. `scheduledTasks.ts`: `AutonomousOptionsAnalysisOptions` gains `scheduleId?`
   (precedent: the line-163 options interface already documents "the arming
   schedule's id, when the caller knows it (recorded as run provenance; the SDK
   callback path supplies none)"). The wrapper builds the trace
   (runId = existing `reportRunId`, workflow, trigger, stage, firedAt = timestamp,
   runAs, universe, thesis) and passes it to all three `guardScheduledAuth`
   call sites (stock 952, goal 1303, options 1892 — shared guard, one pattern).
   The bridge outcome carries `trace`; the `etrade.auth_blocked` audit payload
   gains the trace fields (usable captures per #1969).
4. `screenerFollowups.ts`: `ScreenerRunOutcome` gains `trace?`. The failure
   builder (~line 495, `❌ [SCREEN_001] … failed`) appends the trace block when
   present. Followup legs carry the originating run's trace; deliveryId doubles
   as trace.jobId where the delivery job has no separate id.
5. `schedules.ts` routes: stamp `scheduleId` into the callback payload at arm
   time (create/resume) and at manual trigger time (existing spread at ~line 385
   gains scheduleId). LIMITATION (disclose in PR): schedules armed before this
   lands carry no scheduleId until re-armed/edited; their messages still show
   run/workflow/stage/fired/run-as/universe/thesis — enough to distinguish runs.

## Tests (TDD red→green)

NEW `tests/screener_traceinfo_2216.test.ts`:
- guard alert renders the catalog message (not the hand-built variant) + trace block
- outcome failure text appends the trace block when outcome.trace is present
- trace survives the guard bridge (outcome carries it)
- absent trace renders exactly as before (backward compat, no crash)
- catalog integrity: every code referenced by the new paths exists in errorCatalog.json

Pins updated in the same PR: existing preflight alert-text tests (hand-built
strings change to catalog rendering). Changelog fragment:
`changelog.d/2216-screener-traceinfo.md`. PR body: pointer to #2216, related #1969.
No file deletions. No UI change. No prod config change. Rollback: revert the PR.

## What this does NOT do

- Does not change alerting/quieting policy or the guard policy itself.
- Does not add the missing aspects (auditing, instrumentation, transactions,
  config externalization wrappers) — those are #1969 P4 slices. errorAspects.ts
  today has only withLogging, withExceptionHandling, withSecurity.
- Does not heuristically match a run to a schedule (universe+thesis+login
  matching would be guessing attribution — forbidden by the design).
