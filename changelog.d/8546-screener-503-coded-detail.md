### Fixed

- **#8546: Stock Screener v2 failures always carry a named code with exact detail.** A below-Worker 503 (plain text / HTML / empty body while Docker or Miniflare restarts) previously collapsed into "no coded detail from the server" because the one client seam discarded non-JSON bodies. It now preserves the raw detail (or names the empty body + content-type) under `FAILURE_SCREEN_RUN_HTTP_<status>` / `FAILURE_SCREEN_RUNS_HTTP_<status>`; server coded envelopes such as `STARTUP_GATE_NOT_READY` surface first, unchanged. #CAIO-quns
