### Changed

- **Thin Orchestrator slice 5 residual (#7798, #7456):** `researchScheduleRun` moves from the Orchestrator folder into SupraPub adapters (consumed via `@supra/pub/research`, beside research publish/report dispatch from #7579); report-confirmation TTL consumers now use SupraSet's externalized managed setting default instead of an agent-owned constant; the frozen canonical-report seed stub archives. Originals §22-archived path-mirrored, zero consumers. Execution unchanged.
