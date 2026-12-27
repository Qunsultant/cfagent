### Fixed

- DB evolution: baseline regenerated under same tag (journal length equal, hash stale) now adopts on fingerprint equality instead of fatal immutable violation; data preserved, plain-vs-idempotent equivalence proven (#8399, harvest #8966)..
