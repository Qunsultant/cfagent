### Changed

- SupraFlo: moved all 55 workflow files from `src/workflows/` into `src/supra/supraflo/workflows/` (#8141); imports and path pins repointed, no behaviour change.
- SupraFlo: regenerated archive-census baseline for the move (nonResident 1779->1724, manualTest 2551->2547) and formatted changed lines (#8141).
- SupraFlo: reconformed the workflows-home move onto merged documentation, enrollment, and merge-group gate main; exact circular-churn proof replaces the count ratchet in the architecture gate, and lane labels are declared for the gate (#8141).
- SupraFlo: successor reconform onto merge-group gate main (da012b5) after #9222 read dirty; census regenerated, machinery-reference both sides kept (#8141).
