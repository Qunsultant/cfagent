# tastytrade broker

Execution home (SupraExe): `platform.ts` composes the SupraTap data
platform and adds the write path only — order preview (dry-run),
human-approved execution, placement, cancel (#8042 split; owner
ruling: data in SupraTap, execution in SupraExe). Seed row:
`src/supra/supraexe/seeds/brokers.ts`. Human approval before trade.

## Broker boundary (owner 2026-12-22, supersedes #8055)
Broker source data (accounts/positions/quotes/order history) lives in
`src/supra/supratap/adapters/brokers/tastytrade/`; this folder holds
execution only. Tastytrade is a broker, never a provider.
Credentials: SupraSec only, references elsewhere; identity/selection
SupraWho; catalogue/precedence SupraReg.
Never here: market-data fetch implementations (SupraTap broker home),
credentials at rest, sizing (SupraCap), risk limits (SupraPre),
schedules.
