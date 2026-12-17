### Fixed

- **Policy Gate paired archive moves (#7821):** batched-rename guard recognizes delete-only commits paired with identical content at the mirrored `archive/` path as renames, not deletions.
