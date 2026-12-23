### Changed

- **SupraRes reselection reads/writes D1 (#7530, ENEO #6113):** `recordReselectionProposal`/`listReselectionProposals` serve from `D1ReselectionStore` when `AGENT_DB` is bound (resolved through the registered `src/data` port home), DO fallback otherwise; callers updated to async. #CDO-mha7
