# SupraTap adapters/providers/etrade/

E*TRADE DATA reads only: quotes, batch quotes, option chains, expiry
dates, verify (#8044, #7553 etrade slice).

## Landed here
- `etradeDataProvider.ts` — strategy behind the data-provider port,
  moved as-is from `src/trading/dataProviders/adapters.ts`
- `quoteConfig.ts`, `quoteTrace.ts` — moved as-is from `src/trading/etrade/`
- `types.ts` — moved as-is from `src/services/etrade/types.ts`
- Shared envelope: `../providerEnvelope.ts`

Consumed barrel-only via `@supra/tap`. Seed: adapterKind
`etrade-service`, precedence 2 (`src/supra/supratap/seeds/providers.ts`).

## Must NOT live here
Orders/accounts/broker half (SupraExe remainder: `src/services/etrade.ts`,
`src/server/routes/handlers/etradeBroker*.ts`), OAuth/session/credentials
at rest (SupraSec/SupraWho; references only), schedules, agent/DO code.
