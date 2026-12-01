### Changed

- Commented out the 133 unread `Env` fields in `src/types.ts` (#6720, follow-up of #6718; owner ruling 2026-11-28: comment them). The fields are never read via `env.*` in `src/` on this base (survey read-site inventory; the count moved from the survey's 199 to 133 here because 32 fields proved read via bracket access, named-type casts, or direct property access and stay live). Each commented line carries a `#6720` note; the fields are kept for reference, not deleted. No behavior change — same values, same behavior.
