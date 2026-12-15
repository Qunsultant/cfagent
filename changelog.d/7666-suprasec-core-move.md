### Changed

- **SupraSec core move (#7666, PR 1 of 3):** the existing security capability moves from `src/security/` into the SupraSec home `src/supra/suprasec/` families (core identity/sessions/membership/authz/audit/throttle/crypto, doors, ports, adapters, config), barrel and registry updated, consumers rewired. Existing capability only, nothing new, no behaviour change. The #7724 documentation consolidation rides this PR.
- Merge sequencing (2026-12-15): #7752 window held first, then CLO #7756, then #7749; fresh head after merge-queue eviction (enroll raced a Policy Gate re-run, queue entry evicted UNSTABLE) so required checks re-report clean on the new head.
