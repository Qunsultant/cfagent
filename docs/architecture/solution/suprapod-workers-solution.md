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

## Capability directory structure (#7631, owner-directed 2026-12-12)

One home per ownable capability under `src/supra/<capability>/` with
`core/ ports/ adapters/ doors/` + `index.ts` barrel, `@supra/<alias>`
(tsconfig + vite), and an ESLint barrel boundary. Structure only: no
code moves, no behaviour change; capability code converges into its
home through ports in later slices. The one index is
`src/supra/structureIndex.ts` (32 ownable per suprahub.md; base 17
per suprapod.md on main), pinned by
`tests/supra_structure_index_7631.test.ts`.

- Rebuilt on current main 2026-12-16 (replacement for #7703/#7633):
  every ownable capability home now exists on main, including
  SupraReg and SupraSec; this slice completes the remaining
  structural gaps (identity/barrel exports, SupraReg ports/doors,
  SupraDoc alias) as unions preserving main's newer code, and
  registers all 32 in the one structure index. No home is duplicated.
- Known conflict, flagged not resolved: suprapod.md on main states
  base 17 (CEO #7732); the owner ruling recorded by COO-spr9 is
  base 12, decision pending. This slice follows main so CI and the
  index agree with the landed documents; it does not settle the base.

Legacy batch #8142 (2026-12-23): canonical-home cutover of the final 20 deprecated-in-src files (import rewires only in this capability's surfaces; bodies unchanged, deprecated copies archived path-mirrored, pin 20 -> 0).
