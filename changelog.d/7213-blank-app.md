### Fixed

- **Whole app blank — `Buffer is not defined` (#7213):** the trading barrel no
  longer re-exports the CSV/XLSX report modules, so the Node-only
  `csv-stringify` library they import can no longer leak into the client
  bundle through a barrel import; the server importers now import those
  modules directly. The app shell gains the missing root `ErrorBoundary`
  as the safety net for render throws.
