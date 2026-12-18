### Fixed

- **Universe resolution never hard-fails on a listings timeout (#7838):** the Nasdaq listings sweep retries each page with bounded backoff, then serves a labeled last-good universe, then the labeled curated index-membership catalogue; every row carries provenance (source + as-of + failure reason) and the screen summary names it. Supersedes #1554's fail-explicit rule, whose premise was the missing provenance field.
