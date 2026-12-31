### Added

- **Categorization mechanism (#9137):** capability/priority/size/type/owner/status fields on every issue/PR, encoded once in template/validator as config parameters and enforced by Policy Gate check (ad); Dashboard Backlog & Flow consumes them. One-time backfill runs through the mechanism after landing, then CLO takes over.
