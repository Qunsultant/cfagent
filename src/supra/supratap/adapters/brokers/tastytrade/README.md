# supratap adapters/brokers/tastytrade/

## Broker boundary (owner 2026-12-22, supersedes #8055)
Broker source: data through a brokerage account, paper/live binding in
`binding.ts`, platform adapter in `platform.ts` (moved whole-file as-is
from `src/trading/tastytrade/platform.ts`, #8042; imports only).
Write path; **human approval** before any trade execution; execution
authority is SupraExe, never this folder.
Tastytrade is a broker, never a provider: no code under
`adapters/providers/tastytrade/` (archived placeholder only).
Credentials/OAuth/session/verify: SupraSec identity
(`src/supra/suprasec/core/identity/tastytradeOAuth.ts`), references
elsewhere; identity/selection SupraWho; catalogue/precedence SupraReg.
Config defaults: `src/supra/supratap/seeds/tastytradeConfig.ts`.
Never here: credentials at rest, sizing (SupraCap), risk limits
(SupraPre), schedules.
