### Changed

- **E*TRADE broker data adapter moved into SupraTap (Qunsultant/cfagent#8044):** the E*TRADE data strategy (quotes, batch quotes, option chains, expiry dates, verify), quote config/trace, and provider types now live in `src/supra/supratap/adapters/brokers/etrade/`, consumed barrel-only via `@supra/tap`; seed identity unchanged (adapterKind `etrade-service`, precedence 2). Behavior unchanged. Broker/orders and OAuth/session remainders stay named under their SupraExe/SupraSec boundaries. #ceo-aimp
