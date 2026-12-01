### Added

- Feature flags resolve per user class (#3827): the nav-availability endpoint derives the caller's class from the effective tier + credit balance (`free-with-credits` first) and the client applies the class's grant from `src/client/feature-flag-classes.json` — a grant change needs no code change; no class means today's global behaviour.
