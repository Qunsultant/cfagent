### Fixed

- **No E*TRADE token check runs for a tenant whose selected broker is Alpaca (Qunsultant/cfagent#7402):** `fetchPositionSymbols` in `src/client/accountApi.ts` called the hardcoded legacy `GET /api/etrade/positions`, so the market ticker tape's holdings set ran the E*TRADE token check for every tenant. It now follows the one broker routing rule (`positionsEndpoint()`), reads both payload shapes through `positionsFromPayload`, and the tape names a failed holdings/watchlist fetch in its badge instead of silently falling back to the default set. Pinned by `tests/client_broker_routing_7402.test.ts`, which fails the build on any direct legacy broker fetch outside `src/client/brokerEndpoints.ts`.

### Added

- **SW-54, the coded-failure way (Qunsultant/cfagent#7402):** every failure is a coded outcome from the one catalog — code, surface, and remedy named; business message to the user, technical detail to the log, raw upstream to neither; a failed write refuses by name or queues to SupraQue; a genuine empty is explicit; no surface renders another broker's failure under its own name. Defined in `docs/supra/supraway.md` §2 and `docs/supra/suprahub.md` §11, mapped to REQ-8, REQ-5, and REQ-4.
