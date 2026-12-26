### Changed

- **Research task ledger moved from the ResearchAgent DO store to D1; recovery is now a bounded service sweep (Qunsultant/cfagent#7895):** the ledger lives in `research_tasks` + `research_task_history` under SupraRec's run-ledger contract (kit-generated migration `20261218001338_research_tasks_7895`, drizzle-zod projections as the one validation schema, `relations()` with relational-query assembly). ResearchAgent defines no `onStart`; interrupted runs are closed by `runResearchTaskRecoverySweep` on the maintenance dispatch — stale active records end failed → escalated with the interruption recorded, never auto-rerun. No DO→D1 data migration (suprarec-SW-3): D1 starts from defaults and the DO `research_task_store` rows remain frozen history in the deprecated store.

Re-conformed vs main 098f5466 on 2026-12-24.

