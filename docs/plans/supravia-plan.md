# supravia plan

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 9 file(s) under `src/supra/supravia/`
(adapters/orchestratorWorkerHost.ts, core/pathGrammar.ts, dispatchCatalogue.ts, dispatchContract.ts, doors/defineDoor.ts, doors/index.ts, doors/pathGrammar.ts, index.ts). No seed home in this capability: definitions it consumes are seeded once from the owning capability's `seeds/` through the SupraReg seeding engine; this slice adds no second seeding place. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

`registerGatewayOperations` passes the verified caller to the handler fail-closed and shapes malformed JSON as the exact `invalid_json` envelope, so caller-needing generated operations keep identical gate/audit/session behaviour on REST and MCP (#7793).

QA masking fix (#8109): research heartbeat constant now resident in SupraTik core; SupraVia import updated, behaviour unchanged.

Plan note #7614: Orchestrator folder exit complete on branch; remaining doors folders are separate slices.
