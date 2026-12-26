### Changed

- **Merge-queue enrollment waits instead of failing on pending checks (Qunsultant/cfagent#8837):** `enrollOne` in `scripts/ci/enrollment.mjs` polls in-job within the declared `enrollment.pendingWait {attempts: 18, backoffSeconds: 20}` budget in `config/auto-merge.json`, then returns `wait-pending` neutrally instead of throwing — a fresh PR no longer turns the `auto-merge:enroll` job red, and gate-completion retrigger + sweep guarantee later enrollment. Red required checks still never enroll and an empty `requiredChecks` config still fails closed.
