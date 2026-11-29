### Fixed

- Fixed the catalog load hanging (#6604): catalog mutations are now on the DO's immediate list, so creates/updates/status flips run synchronously instead of being queued as async jobs behind a 10-minute poll — the Patterns panel's "Load file definitions" had spun for 60–90s with no result while the list GET (which never queues) returned instantly.
