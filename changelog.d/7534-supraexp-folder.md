### Changed
- The navigation registry (nav-config.json) now lives in src/supra/supraexp/config/ as SupraExp's first capability occupant, imported through the @supra/exp barrel (issue #7534). No behaviour change — the registry is the same file at its one home.
- Branch updated against main (2026-12-11).
- Also repoint tests/template_canonical_urls.ts at the moved registry and un-rot the discovery-kernel fixture expiry (#7534).
- Registry-path fix verified against the composed gate (#7534).
