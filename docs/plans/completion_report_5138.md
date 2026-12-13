## §15 Completion Report — #5138 (OTel destination switches) #CISO-bhdm

### Issue
#5138 — S1 extension of #5081 (observability program #5080): every observability/logging destination individually configurable on/off — Analytics Engine sink, R2 (OTLP export), console sink — each with its own config-file value + env var, resolved run > session > user > env > config-file > built-in safe default OFF (invalid fails closed to OFF with a coded OBS-1001 message). Workers Logs documented as the deploy-time `observability.enabled` switch in wrangler.jsonc (the Worker cannot flip the Cloudflare platform log pipeline at runtime — no runtime switch is pretended).

### Pull request
#5139 — "feat(5138): OTel destination switches — Analytics Engine, R2, console individually on/off + Workers Logs documented" — https://github.com/Qunsultant/cfagent/pull/5139

### Integration
Merged via the merge queue (rebase method) 2026-11-17 14:19:54Z. Merge commit on main: `b4e4cd40` (the queue rebased the branch head `23f0d62d` onto current main; 12 files, +591/−23). Claim branch `fix/5138-otel-destination-switches` auto-deleted at merge (verified absent on origin) and deleted locally. #5138 auto-closed by the PR's "Closes" keyword (closed 2026-11-17T14:20:11Z).

### Verification
- Head `23f0d62d`: all 15 check runs green, including the five required checks (Load Active Environment, Gitleaks, Test & Build (Node 22) [PROD], Policy Gate, Analyze (javascript-typescript)) + all 4 test shards, Fast gates, CodeQL, auto-merge label + enroll.
- Policy Gate failed once on its first run (check (l), new in #5124: the PR body had no `Reuse class:` / `Dependencies:` lines). Diagnosed by reproducing the gate locally with the trusted script from origin/main; fixed by adding `Reuse class: enhancement` and `Dependencies: none (builds on merged PR #5130, already on main)` to the PR body; the gate re-ran on the body edit and passed.
- New tests: 24/24 pass (`tests/otel_destinations_5138.test.ts`). TDD Red observed (20 failed / 4 passed before the implementation; the 4 assert the preserved current behavior). Full OTel + observability surface: 143/143 across 11 files.
- Typecheck clean (`tsc --noEmit` exit 0). Client build green (`vite build`, 28.42s). No new raw `console.*` in `src/` (`git diff --check` clean).
- Merge-group validation on the rebased commit `b4e4cd40`: Policy Gate success, Secret Scanning success, CodeQL success, Continuous Integration & Test Verification success.
- Post-merge CI on `b4e4cd40`: success (run 44101925781, Continuous Integration & Test Verification).

### Release
Live in production. Deploy run 44101994107 on main `b4e4cd40`: completed success — Load Active Environment success, Build & Deploy [PROD] success, Sync Worker secrets [PROD] success, Tag Release success, Post-deploy QA success.

### Risks and limitations (residuals, recorded honestly)
1. The 242-site raw `console.*` sweep is NOT done (follow-on work, not claimed done).
2. The workflow / options / in-memory pipeline hosts are not yet wired (same helper, later slice).
3. The runtime (no-redeploy) flip is a later slice (S7 config + S8 dashboard); S1 switches are config/env values, deploy-time.
4. Audit-store routing for config-invalid events lands with S5 (the audit slice owns the audit store); this PR logs OBS-1001 and writes no second audit path.
5. A circular-import hazard was found while wiring the sink (the otelModes module logger called `createObservabilitySink` at module top level, before `OTEL_FILE_CONFIG` was initialized — `TypeError: Cannot read properties of undefined (reading 'destinations')`). Fixed by making that logger lazy; the cycle-safety reasoning is recorded in comments in both modules.

### Next-step gate
**PASS** — merged, checks green (including the merge-group validation), Deploy green, live in production. The S1 scope extension the owner directed (destination switches + Workers Logs documentation) is now delivered. Next build is S2 (#5082, metrics), one slice at a time — not started here.
