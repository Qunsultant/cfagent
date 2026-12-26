# SupraPub — SupraWays

Ways owned by SupraPub. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprapub-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprapub.md`](../suprapub.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

Capability-specific ways below are defined by #7579 (owner direction 2026-12-11); design record: `docs/architecture/solution/suprapub-solution.md`. Former global ids SW-59/SW-60 resolve through the catalogue mapping.

### The delivery way (suprapub-SW-1)

Every completed run's outputs are delivered through SupraPub and only
SupraPub: one delivery invocation per run per channel, claimed through the
one suppressor before sending, recorded as SupraRec delivery evidence after.
No agent, pipeline, workflow, or service sends on any channel itself; it
calls the SupraPub port with a delivery key, a channel, a destination, and
the payload. A pair already claimed is `already_delivered` and the sender is
never called again. Delivery failure is a coded outcome (supraaud-SW-1), never a
silent log; a failed send queues to SupraQue for retry/DLQ. Grounded by
`deliverOnce` (#7165) and the D1 claim store `mas_delivery_claims`.

**Intent:** exactly-once, one-path delivery so no run is sent twice and no
send bypasses suppression, identity, or evidence. **Determinism:**
deterministic claim semantics; transport outcomes recorded per attempt.
**Dispatch:** SupraFlo job / direct port call. **Residency:** R2; D1 only,
no DO. **Exec mode:** claim → send → record, fail closed when the claim
store is unbound. **Attendance:** unattended; operator exceptions via the
one delivery UX. **Evidence:** SupraRec delivery record (key, channel,
destination, outcome) + pin tests proving no sender exists outside
`src/supra/suprapub/`.

### The channel way (suprapub-SW-2)

A delivery channel is an adapter behind the one transport port, registered
in the SupraPub channel registry (SupraReg). Slack, email, webhook, and
social are channels, not capabilities: none owns a contract, a store, a
config definition, or a door of its own. Channel credentials, destinations,
and rate limits are externalized config (SupraSet) managed through the one
delivery UX; webhook signing and replay are SupraSec, consumed via port.
Adding a channel means one adapter + one registry entry + pin tests; it
never means a new service, agent, or send path.
Social landed as the fourth channel in #7579 slice 4 (#7647):
`createSocialTransport` behind the transport port, `social` in the
registry, `pub_social_channel` door, zero old-path imports pinned by
`tests/suprapub_social_7647.test.ts`.

Door mechanism (#8741, CFO #8523/#8695 + CTO #8578): every SupraPub
operation is declared ONCE with `defineDoor`
(`src/supra/suprapub/doors/operations.ts`): schema (one strict
field-level Zod per direction), permission (SupraSec scope + HITL
from the one access declaration in `core/operationAccess.ts`,
which SupraSec static scopes also derive from), named service,
execution, audit — frozen, retired spellings refused at load. REST
route + OpenAPI, MCP registration (through `registerDoors`:
SupraSec gate/audit/span once), catalogue, metadata and SupraReg
registrations are derived projections of the definitions. No
hand-registered `pub_*` tools, no hand-listed doors array — pinned
by `tests/supra/suprapub/component/operations-definition.generated.contract.small.i2.test.ts`. Slice 6 (#7858) added
the real `pub_send` delivery-send door; registry completion slice A
(#7884) converged social, Slack, and webhook endpoints onto the same
registry and deleted the legacy hand routes/commands (thin HMAC
ingress adapter only for external callback URLs). The worker serving
`/api/v2/pub/door` is internal-only (no published port, no subdomain,
`workers_dev: false`); authentication is enforced at the composition
entry (401 without a caller) — pinned in the same test.

**Intent:** channels stay interchangeable transports so the delivery
contract never forks per channel. **Determinism:** deterministic registry
and config resolution. **Dispatch:** as suprapub-SW-1. **Residency:** R2.
**Exec mode:** adapter invoked only by the core after a successful claim.
**Attendance:** unattended. **Evidence:** registry pin test + the suprapub-SW-1
delivery record naming the channel adapter used.

### Screener delivery way (suprapub-SW-3)

Screener outputs deliver through SupraPub and no other sender: the
deliver stage and every send site inside ScreenerAgent move to the
one delivery path in the #5828 deprecation (design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
One send path per output — a second Slack, email, or webhook send for
the same run is the defect, removed at the source, never suppressed
after the fact. **Intent:** one delivery, one sender, one record.
**Determinism:** deterministic claim then channel adapter
(suprapub-SW-1, suprapub-SW-2). **Dispatch:** as the run's.
**Residency:** R2. **Evidence:** the delivery record naming the
channel adapter used. **Enforcement:** the suprapub-SW-1 delivery
claim plus the #5828 inventory row for every removed send site.
Added 2026-12-12 by #5828.

### Build, consume, optimize way (suprapub-SW-4)

SupraPub is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/suprapub/{ports,adapters,doors,config,
index.ts}`; one class, one capability — larger files are removed or
refactored on touch, each responsibility its own small module
(suprahub-SW-1, suprahub-SW-7 split-on-touch, suprahub-SW-8 move-on-touch); Drizzle schema single source of
truth, drizzle-kit generated migrations only, drizzle-zod door
schemas, one schema generating the V2 API and MCP tool
(suprarec-SW-3, supravia-SW-2). Variations encountered — raw D1
prepare, schemaComponent DML entries, DO SQLite, hand-written
migrations or schemas — are converted, never carried. **Consume:**
through registered ports and doors only, resolved in SupraReg,
identity and context enforced at the door (SupraSec, SupraWho);
no consumer imports internals or reaches a host object.
**Optimize:** measures recorded in SupraRec, SupraAud verdict over
the evidence, improvement candidates evaluated independently and
promoted only on verified net benefit; each improvement lands in
this way file with pattern and enforcement (suprahub-SW-9). This
way governs delivery in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one way to build, consume, and improve SupraPub.
**Determinism:** deterministic core; generation determinism for
doors and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
door-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.

## Slice 5 remainder (SW-59/SW-60)

The delivery way now covers the whole remainder: no agent or
service sends outside the SupraPub home. Heavy composition modules
export through `@supra/pub/{delivery,jobs,research,screen}`
(the `@supra/pub/edge`
init-cycle precedent); light core identity/publication/config also
sit on the `@supra/pub` barrel. Document publish/index is SupraDoc,
not a channel. Pinned by `tests/suprapub_remainder_7579.test.ts`.

## Slice 6 send door + generated surface (#7858)

The send way: one registry entry generates REST + MCP; caller identity
is threaded from the surface and the door never sends unauthenticated;
claim before send (`deliverOnce`, D1 only, fail closed); operator
defaults resolve SupraSet settings > env; arbitrary webhook URLs and
approval-gated social publishing are never generic sends — explicit
`not_configured`, never faked. The surface consumes the same doors
through the SupraExp generated section (operations registered in
SupraReg; no parallel generator, no second settings store). Enforcement:
`tests/suprapub_send_door_7858.test.ts`,
`tests/suprapub_door_registry_7647.test.ts`,
`tests/suprapub_panel_7858.test.tsx`.

## Slice C wiring way (#7890)

Record through the Rec port, never a Pub-local shape; tenant from the
validated context, never re-resolved from login when carried; retry
through the one queue mechanism with claim-check envelopes (references
only), idempotent re-invocation under the same claim, named DLQ, and
SupraSet-owned retry policy. Enforcement:
`tests/suprapub_wiring_c_7890.test.ts`.

## Research run way (#7798)

Consume the scheduled research run through `@supra/pub/research` only; never import agent-folder modules. Firing/scheduling is SupraTik's way; publish/delivery is SupraPub's. TTL/config values come from SupraSet managed settings, never agent constants.

## Delivery claim way (#7893)

Claim through SupraPub's async suppressor only; never compose a DO-backed or in-memory claim store on a production path. Unbound `AGENT_DB` fails the claim closed by name.

## One-job / zero-DO way (#7884)

SupraPub work lands as one complete job, not slices. No DO-shaped
code enters the capability home: claims, replay, activity, and
confirmations are D1; scheduling is Tik, execution is Flo;
unbound D1 fails closed by name; old DO rows are abandoned, never
migrated. One `pub` SupraSet family carries every pub setting.
Enforcement: `tests/suprapub_zero_do_7884.test.ts`.

## Snap Declared Doors way (#8388)

Dispatch declares once as the SupraPub registry operation
pub_slack_transaction_snap over doors/snapDoor.ts; never re-add
mesh-door commands for it. Approval state is never caller-asserted;
delivery targets are env configuration only. Correction (Mars,
2026-12-23): snap/capture/scrape are SupraRSI Browser doors, never
SupraPub doors; approval ticket is SupraExe.

## Conformance way (#8446)

One root barrel; compositions in doors/core/ports/client.
Research orchestration is SupraRes's way — never import it
through SupraPub, never call an agent/DO from the home.
Prove alone: `npm run proof:suprapub`.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 4 file(s) under `src/supra/suprapub/`
(adapters/deliverPipelineJobs.ts, adapters/orderExecutionNotifier.ts, doors/emailDoors.ts, seeds/index.ts). Seed definitions live in `src/supra/suprapub/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/standards/suprahub-development-process.md`.
