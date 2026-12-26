### Changed

- **Tastytrade broker home, IBKR/Tastytrade config seeds, and provider ports moved into SupraTap (Qunsultant/cfagent#8042):** platform whole-file as-is under `src/supra/supratap/adapters/brokers/tastytrade/` with broker binding; credential storage/OAuth/verify split method-by-method to SupraSec identity; config defaults under `src/supra/supratap/seeds/`; provider-config/capture ports under `src/supra/supratap/ports/` with D1/inMemory adapters and composition roots under `src/supra/supratap/adapters/`. Behaviour unchanged; legacy paths are delegate-only re-exports.
