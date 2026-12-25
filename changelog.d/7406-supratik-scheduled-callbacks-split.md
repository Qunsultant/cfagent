### Changed
- SupraTik scheduled-callback dispatch guard (Chain of Responsibility) and host deps port (Dependency Inversion) moved into the SupraTik capability folders (`core/callbackDispatch.ts`, `ports/scheduledCallbackDeps.ts`); product callback bodies stay with their owners and delegate the dispatch decision. Contested wiring held for COO #8473.
