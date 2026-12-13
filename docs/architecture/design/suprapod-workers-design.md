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
`src/supra/structureIndex.ts` (29 ownable per suprahub.md; base 12
per suprapod.md), pinned by `tests/supra_structure_index_7631.test.ts`.

- Created (18): SupraRec, SupraWho (substrate); SupraPay, SupraSku
  (shared); SupraQue (runtime); SupraCap, SupraSim, SupraBox,
  SupraKno, SupraLin, SupraRev, SupraSub, SupraSoc, SupraMkt,
  SupraExe, SupraSyn, SupraPre, SupraAud (extensions).
- Existing, gaps filled: SupraDoc (structure + alias), SupraExp,
  SupraFlo, SupraVia, SupraTap (core/ports/adapters/doors),
  SupraRes (core). SupraPub and SupraTik already complete.
- In-flight, registered not duplicated: SupraReg (CIO #7625),
  SupraSec (CBO #7577). SupraSet home exists on main (COO #7627,
  merged PR #7663) and is registered "exists" in the index. CDO #7624 creates no
  suprarec home (verified file list), so SupraRec structure lands
  here; its ledger code convergence is CDO's follow-on.
- Known conflict, flagged not resolved: CEO PR #7632 states SupraPod
  base 17; suprapod.md on main states base 12. This slice follows
  main.
