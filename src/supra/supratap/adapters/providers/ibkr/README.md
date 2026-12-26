# ibkr provider

Data only, read-only, via hosted MCP. Seed row precedence 9, registered descriptor (#8059). Broker home: `src/supra/supraexe/adapters/brokers/ibkr/`.
# supratap adapters/providers/ibkr/

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: market data reads. SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: no seed row yet — register in SupraReg before enablement (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: `src/config/ibkr.ts` (config), OAuth in `src/supra/suprasec/core/identity/ibkrOAuth.ts`. Owning slice: #8042 / PR #8054 (config/ports).
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of IBKR, if any, lives under `adapters/brokers/ibkr/` — same company twice, never one file both.
