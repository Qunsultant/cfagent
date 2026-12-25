# supratap adapters/brokers/public/

## Broker boundary (owner correction 2026-12-22)
Public is a broker, never a provider. This is its one SupraTap home:
broker-account data reads (`publicData.ts`, moved as-is from
`src/services/publicData.ts` in #8046) served through the one SupraTap
data door in batch, micro-batch, and real-time modes. SupraRes and
SupraExe hold no broker adapters; they consume SupraTap. No order code
ever lands here; execution is SupraExe, human approval before any trade.
Credentials: SupraSec only, references elsewhere; identity/selection
SupraWho; catalogue/precedence SupraReg.
Never here: orders, positions, balances, credentials at rest, sizing
(SupraCap), risk limits (SupraPre), schedules. Deterministic only: no
agent, no Durable Object.
