## §15 — #6236 Remove all stranded / stale ids and accounts

**Issue:** #6236 — "Remove all stranded / stale ids and accounts" (through the application; subsumes #6240). Also fixed the bootstrap "Unresolved" root cause in its scope.

**Pull request:** #6245 — "fix(6236): remove stranded/stale ids and accounts through the application".

**Integration:** Merged 2026-11-23T12:43:18Z by cfagent-auto-update-prs[bot] (rebase). Head `a7cdb4ebd`, base main `c8766b9d`, tip commit `e7d9ac96f` (5 commits, `afa73636e`–`e7d9ac96f`). Issue auto-closed by the merge. Claim branch deleted.

**Verification:**
- PR merged with checks green (auto-merge requires green; the bot merged it).
- CHANGELOG [Unreleased] entry carried (`afa73636e`, +1 line).
- Bootstrap "Unresolved" fix verified live 2026-11-23 14:41 EST (browser): the Bootstrap proposals panel shows "Unresolved" 0 times; both identities list with `platform,tenant:` intact.
- The stale-identity cleanup mechanism is merged: mode-gated `IAAA_STALE_CLEANUP_MODE` (default dry-run), routes `GET /api/iaaa/stale-identities` + `POST /api/iaaa/stale-identities/cleanup`.
- **Not verified live:** the cleanup itself has never been executed — `IAAA_STALE_CLEANUP_MODE` is still `"dry-run"` on main, so no stale ids have actually been removed yet.

**Release:** CHANGELOG [Unreleased] entry in PR #6245.

**Risks and limitations:**
- The stranded id `00fbb0ba-9e4b-43ec-a7d6-df2a1dfc5d6c` (retired Oct 22 activation identity) and any other stale ids remain in place until the cleanup is executed.
- Execution is an owner step: flip `IAAA_STALE_CLEANUP_MODE` to `"execute"` + redeploy, then POST `/api/iaaa/stale-identities/cleanup` as platform-admin (or the next owner login cleans the stranded id).

**Next-step gate:** BLOCKED — on the owner step (cleanup execution). The code fix is merged and the Unresolved display fix is verified live, but no stale ids have been removed until the cleanup runs in execute mode. Once the owner executes the cleanup and confirms the stranded id is gone, the gate flips to PASS.

#CISO-bhdm
