### One retry owner per residency (#6681)

- Workflow residency: the platform step config owns retry; the engine aspect no longer re-retries inside a platform-retried step (engine attempts == 1 per platform attempt).
- Terminal coded failures fail fast in workflow residency via NonRetryableError, settling with the coded error named.
- Step timeout composes against the remaining execution budget so a failing leg exhausts retries inside the bound instead of racing the run deadline. Non-workflow residencies keep engine retry.
