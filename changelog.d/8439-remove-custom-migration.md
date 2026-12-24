### Removed

- #8439: custom migration layers removed — legacy DB adoption in the Docker entrypoint and the in-Worker migration job (startup gate stage, `migrate.run` step, `suprapod-migration` definition). Drizzle Kit `migrate` is the one migration mechanism; SupraFlo/SupraReg seeding unchanged. Clean start via `scripts/reset-pristine.ps1`.
