### Changed

- SupraFlo: moved all 55 workflow files from `src/workflows/` into `src/supra/supraflo/workflows/` (#8141); imports and path pins repointed, no behaviour change.
- SupraFlo: regenerated archive-census baseline for the move (nonResident 1756->1701, manualTest 2539->2535) and formatted changed lines (#8141).
- SupraFlo: reconformed the workflows-home move onto merged documentation, enrollment, and merge-group gate main; exact circular-churn proof replaces the count ratchet in the architecture gate, and lane labels are declared for the gate (#8141).
- SupraFlo: successor reconforms onto merge-group gate main (da012b5, #9222 dirty) and screener successor main (1e34132, #9232 dirty); census regenerated, machinery-reference and EquityHub imports both sides kept (#8141).
- SupraFlo: same-PR reconform #9237 onto current main, browser census conflict resolved (successorLess 515, nonResident 1701, manualTest 2535); no new vehicle (#8141).
