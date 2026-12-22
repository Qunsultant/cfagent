### Changed

- **DO-exit consumer move (#7530):** SupraTap enrichment runs/killswitch, SupraFlo cancel-preview tokens, and SupraExe ladder state now read/write D1 (`AGENT_DB`) through their capability-home D1 adapters; ports are async, in-memory twins remain for tests/unbound hosts, and unbound `AGENT_DB` refuses cancel-all/enrichment with a named 503 instead of falling back to Durable Object storage. No behavioral change.
