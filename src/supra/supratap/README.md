# SupraTap

Market-data ingestion and normalization: providers, feeds,
universes/index lists, and feature inputs. It holds provider data
and its stored copies (docs/supra/suprahub.md §3A WisHub, §3B —
verified 2026-12-11). **Tap owns ingestion, normalization, and
stored copies only.**

Layout is the decided standard capability layout (suprahub.md §4,
2026-12-04) consumed per SW-45 (docs/supra/supraway.md): one
barrel per capability (`index.ts`, alias `@supra/tap`), one alias
map, one registry. Landed as structure + verified mapping in
#7523 (owner 2026-12-11); code moves are #7553, slice by slice,
each folder README naming its verified current files, its #7553
slice, and what must not live there. No empty barrels: a folder
gets an `index.ts` only when code lands in it, exported through
the capability barrel.

```text
index.ts     the one capability barrel (@supra/tap)
config/      Tap configuration as data (SupraSet discipline)
core/        contract/ membership/{listings,index,universe}/
             datasets/ feed/
ports/       named interfaces Tap exposes and consumes
adapters/    transports/{http,mcp}/ providers/<provider>/ datasets/
doors/       validate and route into core; execute nothing
seeds/       seed files the one seeding job reads (#7523)
feed/        current client-safe home (#7412), folded into
             core/ports/adapters/doors by #7553 behind the
             same barrel — consumers never change
```

Sibling state verified 2026-12-11 (main 192d2ae85): most
capabilities are `core/` + `index.ts`, SupraFlo has `config/` +
`core/`, SupraVia/SupraDoc are flat, SupraQue has no barrel,
SupraRes has `adapters/ doors/ ports/` + barrel. Tap conforms to
the DECIDED layout, not to those partial states.

## Alignment — one of everything, consumed not rebuilt

| Concern | Owner | Tap's part |
|---|---|---|
| Registry: names -> bindings (providers, jobs, seed areas), single composition root | SupraReg | registers its names; no Tap registry of its own (feed/registry.ts converges there) |
| Config values + one resolution path | SupraSet | `config/` definitions only; missing refuses by name |
| One ledger: run + stage records | SupraRec | feed/seed runs record there; datasets are stored copies, not a second ledger |
| Execution, R2 workflow residency | SupraFlo | jobs declare specs/parameters; the engine runs them, dependencies visible |
| Schedules | SupraTik | no schedule anywhere in Tap; monthly default, feeds filter there |
| Doors/routes, explicit route table | SupraVia | Tap doors validate/route behind Via routes; no wildcard dispatch |
| Identity / credentials | SupraWho / SupraSec | providers consume resolved credentials; none at rest in Tap |
| Ingest/change events | SupraQue | Tap publishes ingest/change signals; Que transports, executes nothing |
| Delivery/publishing of run outputs | SupraPub | Tap delivers nothing itself |
| Lineage/observability over the ledger | SupraLin | walks SupraRec records of Tap runs; Tap stamps provenance, owns no trace store |
| Screens/research, strategy profiles | SupraRes | consumes universes/datasets through the barrel (#7496 profiles stay there) |
| Orders/fills | SupraExe | provider folders are data reads only |

Data foundation: CDO ORM, all durable data in D1, R2 bucket for
blob bodies only, no Durable Objects for deterministic work.
