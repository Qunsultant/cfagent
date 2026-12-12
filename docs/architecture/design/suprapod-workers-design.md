# SupraPod platform workers — design record (#7631)

Owner ruling 2026-12-12: multiple workers named per platform, ONE
public entry `suprahub.openaimp.com` (locally the `suprahub` Docker
service), workers internal with no subdomain, inter-worker
communication over established defined contracts (HTTP/MCP/events
resolved in SupraReg; service bindings same-cloud optimization
only), Docker local service names.

## Composition

| Worker | Platform | Base capabilities | State |
|---|---|---|---|
| suprahub | composition | routing only | exists (monolith entry) |
| tekhub | TekHub | SupraFlo, SupraTik, SupraQue, SupraVia, SupraPub (+ steward Reg/Set/Who) | this slice |
| sechub | SecHub | SupraSec | after CBO #7577 home |
| wishub | WisHub | SupraRec | after CDO #7624 |
| finhub | FinHub | SupraPay | after CFO home |
| exphub | ExpHub | SupraSku | after CPO #7263 converge |

SupraPod composition documentation is coordinated with CEO (no
parallel doc change); this record covers the worker mechanism only.

## Mechanism

- Registry: `config/platform-workers.json` (externalized, env
  override per worker) until SupraReg resolution lands (#7628).
- tekhub entry `src/platforms/tekhub/worker.ts` composes only its
  capabilities' doors; health `/health`; SupraPub door
  `GET /api/v2/pub/door`.
- Composition contract client
  `src/platforms/suprahub/contractClient.ts`; public path route
  `GET /api/v2/platforms/tekhub/pub/door`.
- Docker: `tekhub` service internal-only (no published port),
  `suprahub` depends on it, `TEKHUB_URL=http://tekhub:8788`.
- Cloud parity: `wrangler.tekhub.jsonc` (name `tekhub`, no routes).
  Production deploy remains owner-held; local Docker proof only.
