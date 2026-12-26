### Changed

- **Policy Gate env-read registration for SupraTap/SupraSec homes (Qunsultant/cfagent#8042):** check (m4) now registers `src/supra/supratap/adapters/`, `src/supra/supratap/ports/`, and `src/supra/suprasec/core/identity/` as env-read homes, so whole-file move-ins of existing broker/provider/credential code into their capability homes are not flagged as new direct env reads. Prerequisite for the #8054 successor; the trusted gate runs from main, so registration must land first.

