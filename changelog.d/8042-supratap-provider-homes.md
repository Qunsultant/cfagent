### Changed

- **Tastytrade, IBKR config, and provider ports moved into SupraTap homes (Qunsultant/cfagent#8042):** tastytrade adapter under `src/supra/supratap/adapters/providers/tastytrade/`, config defaults under `src/supra/supratap/seeds/`, provider-config/capture ports under `src/supra/supratap/ports/` with D1/inMemory adapters and composition roots under `src/supra/supratap/adapters/`. Whole-file as-is, behavior unchanged; legacy paths are delegate-only re-exports.
