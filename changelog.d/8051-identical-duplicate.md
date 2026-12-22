### Fixed

- **Policy Gate no-deletion check (#8051):** deleting a byte-identical duplicate whose copy already lives in its home folder is excused; content is not removed. Unpaired deletions still fail.
