### Changed

- SupraTik owned-code move slice 1 (#7585): the job catalogue, builtin-goals and system-schedules config files and all schedule config readers/modes moved from `config/` + `src/config/` (and catalogue resolution from `src/services/`) into `src/supra/supratik/config/`, behind the light client-safe `@supra/tik/config` entry; every importer migrated in the same change, no re-export shim, no behaviour change.
