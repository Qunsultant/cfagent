### Changed

- **SupraTik config/catalogue folder move (slice A, #7607):** the owned job catalogue, built-in scheduled goals, and system schedules (JSON + readers), schedule modes/vocabularies, and firing guards move from `src/config/` + `config/` into `src/supra/supratik/config/` behind the client-safe `@supra/tik/config` entry; consumers repoint to the barrel, values unchanged.
