# tastytrade provider

Data only, read-only. Seed row precedence 8, registered descriptor until data adapter lands (#8059). Broker home: `src/supra/supraexe/adapters/brokers/tastytrade/`.
# supratap adapters/providers/tastytrade/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: quotes, chains (data half). SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: no seed row yet — register in SupraReg before enablement (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: `src/trading/tastytrade/platform.ts` data half. Owning slice: #8042 / PR #8054.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of Tastytrade, if any, lives under `adapters/brokers/tastytrade/` — same company twice, never one file both.

Deprecated: Tastytrade is a broker, never a provider (owner
2026-12-22); successor home
`src/supra/supratap/adapters/brokers/tastytrade/` (#8042). This
archived placeholder is the proof ledger for the superseded
provider folder; the live folder carries no code.
