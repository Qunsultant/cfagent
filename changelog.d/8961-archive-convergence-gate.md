### Changed

- **Archive convergence gate (#8961):** Policy Gate check (z) rejects touched archive entries without a canonical superseded-by marker naming a live successor and rejects double-archive copies; derived successorLess/deprecatedSuccessor/doubleArchive census never increases. Archive census ratchets doubleArchive in SupraOps QA.
