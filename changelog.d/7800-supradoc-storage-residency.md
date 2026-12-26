### Fixed

- **SupraDoc storage residency (Qunsultant/cfagent#7800):** report body/blob stores, semantic + AI-search indexing, parent-screen store, canonical-report ports/adapters and storage configuration moved from `src/services/`, `src/data/` and `src/config/` into the SupraDoc home (`adapters/`, `ports/`, `config/`, `core/`) behind `@supra/doc/storage`; consumers rerouted, old paths archived path-mirrored zero-live, singularity census extended to storage.
