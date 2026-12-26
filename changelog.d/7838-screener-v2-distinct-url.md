### Fixed

- **Stock screener distinct URL (#7838):** EquityHub (new stock screener) now lives at its own `?tab=stock-screener-v2` address (router/nav/persona composition/registry), never `?tab=equity-hub`; the old equity-hub address redirects there preserving view and inner params, with a pin test. #cpo-dhmp
- **Yahoo provider modes (#7838):** Yahoo is a selectable per-run provider option with two modes — Broker + Yahoo (Yahoo data, broker execution context) and Yahoo only (no broker involved, zero broker calls); explicit provider option overrides the tenant default for the run, mode provenance stamped per run. Fixes NASDAQ100 runs failing on Alpaca batch-quotes HTTP 401 when Yahoo is chosen. #cpo-dhmp
