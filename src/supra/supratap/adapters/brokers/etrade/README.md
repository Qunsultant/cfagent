# supratap adapters/brokers/etrade/

E*TRADE is a broker source: its data reads live here, never under
`adapters/providers/` (providers are only Yahoo/Nasdaq/iShares/Wikipedia).
Data reads only, **read-only**: quotes, batch quotes, option chains,
expiry dates, verify (#8044, #7553 etrade slice).

## Broker boundary (#8055, owner 2026-12-20)
Broker = holds the account and executes: orders, positions, balances. Write path; **human approval** before any trade execution. In SupraTap this folder is the broker distinction only: broker-as-data-source binding (which broker feed, paper/live mode, account reference) plus its data reads. No order code ever lands here; execution is SupraExe.
Credentials: SupraSec only, references elsewhere; identity/selection SupraWho; catalogue/precedence SupraReg.

## Landed here
- `etradeDataProvider.ts` — strategy behind the data-provider port,
  moved as-is from `src/trading/dataProviders/adapters.ts`
- `quoteConfig.ts`, `quoteTrace.ts` — moved as-is from `src/trading/etrade/`
- `types.ts` — moved as-is from `src/services/etrade/types.ts`
- Shared envelope: `../../adapterEnvelope.ts` (provider and broker adapters)

Consumed barrel-only via `@supra/tap`. Seed: adapterKind
`etrade-service`, precedence 2 (`src/supra/supratap/seeds/providers.ts`).

## Must NOT live here
Orders/accounts/broker execution half (SupraExe remainder: `src/services/etrade.ts`,
`src/server/routes/handlers/etradeBroker*.ts`), OAuth/session/credentials
at rest (SupraSec/SupraWho; references only), schedules, agent/DO code.
