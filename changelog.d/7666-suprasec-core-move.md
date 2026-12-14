### Changed

- **SupraSec core move (#7666, PR 1 of 3):** the existing security capability moves from `src/security/` into the SupraSec home `src/supra/suprasec/` families (core identity/sessions/membership/authz/audit/throttle/crypto, doors, ports, adapters, config), barrel and registry updated, consumers rewired. Existing capability only, nothing new, no behaviour change. The #7724 documentation consolidation rides this PR.
