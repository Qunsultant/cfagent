# §15 — Qunsultant/cfagent#7326 (DRAFT — do NOT post without owner approval)

## Merged PR

[TO FILL — PR number, merge time]

## Local verification

- Regressions analysis: sign-in worked 2026-12-06 (~17:13 EST Google, earlier GitHub); #7321 changed the sign-in data path; this is a regression from the Drizzle cutover.
- Census test `tests/no_runtime_ddl_7326.test.ts`: 7/7 pass (vitest, single file, 2026-12-07).
- Tier 1 (`scripts/verify-tier1.sh`): [TO FILL]
- Full four-shard suite (CI's exact configuration, local): [TO FILL]
- Full Policy Gate (before opening the PR): [TO FILL]
- `npm run preflight` before marking ready: [TO FILL]
- PR CI: [TO FILL — run id, all four shards + gates green]
- Main-branch Deploy run after merge: [TO FILL]

## Live verification

[TO FILL after merge — owner retries sign-in in his Chrome, Google + GitHub. Expected: both providers land on the app. Actual: to be recorded.]

## Use-case

Production sign-in (GitHub and Google) works again after the #7321 Drizzle cutover broke it: the runtime no longer runs the whole-schema ensure on the login path, so the throwing ensure cannot fail sign-in.

## Surface checklist

- UX: not touched — no UI change; the login page renders the same, sign-in now succeeds.
- API: touched — the sign-in/login path (`completeWiredLogin` → `resolveProviderBinding` → `createSession`) no longer runs a DDL ensure; D1 adapter contracts unchanged.
- MCP: touched only by removal — `ensureUsageEventMirrorTables` call in `src/mcps/openaimp/index.ts` removed; no MCP surface changed.
- Chat: not touched. Schedule: not touched. Residencies: not touched. Gateways: not touched (DO-sqlite DDL family is follow-up #7329).

## Systemic

Reused the existing mechanisms throughout: the Drizzle migration runner (now test-only), the existing `ensure*Schema` test-setup functions (kept, not rebuilt), the existing D1 adapters (calls removed, contracts unchanged), the existing plain builders. No new mechanism, no second anything. Pinned by the new `tests/no_runtime_ddl_7326.test.ts` census (7 tests).

## Loose-ends

Every out-of-scope item has a filed sub-issue link: #7328 (deploy-time D1 migration apply), #7329 (DO-sqlite runtime DDL family), #7330 (deploy-time seed coverage). All three are sub-issues of #7326.

## Deviations

- The diagnosis's per-statement-isolation recommendation was superseded by the owner directive (2026-12-07 13:46–13:48 EST: no app ever runs DDL) — the fix removes runtime DDL entirely instead of isolating the throwing statement.
- The `createEnsured*` builders were deleted (not kept as aliases) because the name would advertise ensuring that no longer happens; callers use the plain builders.
- The `ensureStores` / `ensureLifecycle` helpers in `agenticPayments.ts` were deleted as empty shells (with their ~50 dead guard pairs) rather than kept as no-ops.

**§15 gate: [TO FILL — PASS only after live verification + all loose ends linked]**
