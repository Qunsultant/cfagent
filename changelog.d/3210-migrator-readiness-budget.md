### Fixed

- The pre-deploy D1 migrator now waits up to ~2.5 minutes (30 attempts × 5s) for its temporary Worker's route to propagate, instead of ~16s, so a slow edge no longer fails the deploy (run #3210).
