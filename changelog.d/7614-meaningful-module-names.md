### Changed

- **Meaningful module boundaries (#7614):** replaced all 35 numbered Part modules from the Orchestrator home exit with responsibility-named modules; straddling concerns (payments, feed schedule, generate/deliver, pipeline chain/job control, social brief, Stock Copilot contract/probes/audit, chat intent/tools/derivation/grounding) now live in separate single-responsibility files behind the same facades.
