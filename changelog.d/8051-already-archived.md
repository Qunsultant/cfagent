### Fixed

- **Policy Gate no-deletion check (#8051):** deleting a live stub whose path-mirrored archive copy already exists completes the archive move and is excused. Unpaired deletions still fail.
