### Fixed

- **Policy Gate batched-rename guard (#8051):** delete-only commits whose old path git pairs as a rename with a live successor in the same PR no longer count toward the guard; unpaired deletions still fail. Snapshot publishing cannot batch renames, so a document move lands as one snapshot commit plus per-path delete commits.
