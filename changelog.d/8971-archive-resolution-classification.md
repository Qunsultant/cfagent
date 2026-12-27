### Added

- **Archive resolution classification (#8971):** the existing archive census now classifies every successor-less, deprecated-successor, and double-archive entry into exactly one derived resolution class (delete-duplicate, fix-marker, mark-successor, verify-candidate, ambiguous-candidate, restore-or-retire, document-disposition, config-disposition) with owning bucket and candidate successor; Policy Gate check (z) also runs on pure-docs archive markdown.
