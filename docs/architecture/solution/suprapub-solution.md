# SupraPub delivery design

Program: #7579. Capability: SupraPub (allocation in `docs/supra/suprahub.md` §1).
This document is the living design record for the delivery consolidation.
Every slice PR updates the status table below in the same PR that moves code;
a slice that changes the design updates this document first, in that PR.

## Problem

SupraPub (#7165) owned only the delivery invocation discipline (`deliverOnce`
claim → send → record, 3 files, 2 callers). The delivery implementation —
Slack, email, webhook, social — lived scattered across `src/services/`
(~23 files), inside agents, in `supraque/webhookDelivery.ts`, and SupraPub
imported its suppressor from `src/workflows/` (backwards dependency).
Consumers could bypass the one delivery path.

## Design principles

1. One of everything: one contract, one transport port, one claim store,
   one config definition, one UX surface, one barrel (`@supra/pub` + lint).
2. Move, never copy: a slice is done only when the old file is deleted and
   grep proves zero remaining imports of the old path.
3. No behaviour change in move slices: same sends, same suppression, same
   records. Restructuring only; existing tests move with the code.
4. Channel-neutral: channels are adapters behind one transport port; a new
   channel registers in the channel registry, never forks the path.
5. No Durable Object in the delivery path; D1 is the only store; R2 residency.
   Scheduled delivery is scheduled by SupraTik, the only scheduling capability, a service — never SupraFlo, never an agent/DO.
6. Define once: the Drizzle schema is the single definition
   (`mas_delivery_claims`, `job_delivery_datasets`, `webhook_replay_nonces`);
   door schemas derive via Drizzle-Zod. All defaults externalized (SupraSet)
   and UX-managed.
7. Consumers call the port; nothing sends except through SupraPub. Agents,
   pipelines, SupraRes and SupraDoc are consumers only.
8. Basic guidelines (owner, 2026-12-11): conformance, compliance, alignment;
   SupraHub homes with barrel/alias/registry, ports-only, structure flexible
   for renaming/reorg, all SupraHub folders created/used; libraries and
   frameworks over custom code; V2 API/MCP/services with field-level Zod, one
   schema → API + MCP; Drizzle schema the single source of truth,
   drizzle-kit generate only, never hand-written migrations, no row copies;
   no DO dependence, no deterministic code in agents or DOs; full-stack,
   platform-wide, permanent; deprecation in place (`.deprecated.ts`, zero
   implementation left behind); ADD.md compliance (AOP, OTEL); no hardcoded
   values — externalized/configurable + UX-managed; SupraTik is the only
   scheduling capability and it is a service — never SupraFlo, never an
   agent/DO; capabilities learned from `docs/supra/` and optimized as
   touched. Fleet first. Regression first.

## Structure

```
src/supra/suprapub/
  index.ts                  barrel — only import surface (@supra/pub)
  core/
    deliver.ts              deliverOnce contract
    channels.ts             channel registry: slack | email | webhook | social
    suppressor.ts           exactly-once claims
    destinations.ts         destination resolution
    config.ts               externalized defaults (SupraSet)
  ports/
    transportPorts.ts       one transport port, every channel behind it
    claimStorePorts.ts      claims/datasets store port
    destinationPorts.ts     destination + identity port (SupraWho)
  adapters/
    slackTransport.ts  emailTransport.ts  webhookTransport.ts  socialTransport.ts
    d1DeliveryClaimsAdapter.ts  d1DeliveryDatasetAdapter.ts
    d1UserEmailDestinationAdapter.ts
  doors/
    deliveryDoors.ts        API v2 (OpenAPIHono) + MCP, Drizzle-Zod schemas
    webhookDoors.ts         managed-webhook + schedule-webhook routes
```

## SupraWays (consumption contract)

### The delivery way (SW-59)

Every completed run's outputs are delivered through SupraPub and only
SupraPub: one delivery invocation per run per channel, claimed through the
one suppressor before sending, recorded as SupraRec delivery evidence after.
No agent, pipeline, workflow, or service sends on any channel itself; it
calls the SupraPub port with a delivery key, a channel, a destination, and
the payload. A pair already claimed is `already_delivered` and the sender is
never called again. Delivery failure is a coded outcome (SW-54), never a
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

### The channel way (SW-60)

A delivery channel is an adapter behind the one transport port, registered
in the SupraPub channel registry (SupraReg). Slack, email, webhook, and
social are channels, not capabilities: none owns a contract, a store, a
config definition, or a door of its own. Channel credentials, destinations,
and rate limits are externalized config (SupraSet) managed through the one
delivery UX; webhook signing and replay are SupraSec, consumed via port.
Adding a channel means one adapter + one registry entry + pin tests; it
never means a new service, agent, or send path.

**Intent:** channels stay interchangeable transports so the delivery
contract never forks per channel. **Determinism:** deterministic registry
and config resolution. **Dispatch:** as SW-59. **Residency:** R2.
**Exec mode:** adapter invoked only by the core after a successful claim.
**Attendance:** unattended. **Evidence:** registry pin test + the SW-59
delivery record naming the channel adapter used.

## Capabilities used / not used

Used with real consumers: SupraSec (signing/replay/recipient validation),
SupraSet (pipeline settings/defaults), SupraVia (door ingress),
SupraDoc (report outputs). Target, not yet direct consumers: SupraRec
(#7861), SupraWho (marker home, identity threaded at door), SupraReg
(#7628), SupraQue (#7859), SupraTik (#7860, the only scheduling
capability, a service).
Not used: SupraTap (ingest — opposite direction), SupraRes (screening —
consumer only).

## Slice status (updated by every slice PR)

| Slice | Channel                  | State                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Slack                    | merged PR #7595                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2     | Foundation + webhook     | merged PR #7623: core/ports/doors created, Slack behind the transport port, webhook transports + doors moved, V2 API/MCP door catalogue consuming the merged door pattern                                                                                                                                                                                                                                            |
| 3     | Email                    | this slice (#7642): email sender/port, lifecycle email, digest pass/content, provisioning welcome, options-run email, user email destination moved into adapters/ports behind the transport port; `pub_email_channel` door (REST `/api/v2/pub/email` + MCP); old `src/services/` homes deleted, zero old-path imports pinned                                                                                         |
| 4     | Social                   | this slice (#7647): publishers/live transport/config/draft/approval-card delivery/token-health moved from `src/agents/social/`, `createSocialTransport` behind the transport port, channel registry gains `social`, `pub_social_channel` door (REST `GET /api/v2/pub/social` + MCP); stores/orchestration remain slice 5                                                                                             |
| 5     | Agent-resident remainder | this slice (#7579): research publish/dispatch, deliver jobs/pipeline, screening/followup/workflow delivery, screener publishers, recipient verification, tenant gate, identity/claims, order/saga notices, social approval/ledger/brief/goal/pipeline moved to core/ports/adapters/doors behind `@supra/pub` + `@supra/pub/delivery`; document publish to SupraDoc; old homes archived, zero old-path imports pinned |
| 6     | Config/UX convergence    | this slice (#7858): `pub_send` generated send door with caller identity/authz + SupraSet defaults, SupraPub panel, wiring audit with loose ends #7859/#7860/#7861, three-doc sync                                                                                                                                                                                                                                    |
| A     | Registry completion      | this slice (#7884): social/Slack/webhook endpoints become registry operations; legacy `/api/social/*` dispatch + wrapper schemas and hand Slack `IMcpToolCommand` tools deleted; thin HMAC ingress adapter delegates external callback URLs to registry handlers; tekhub catalogue via the one registrar                                                                                                             |
| D     | Schema-driven UI         | this slice (#7889), sequenced after A: catalogue carries per-operation input JSON Schema (`z.toJSONSchema` from registry Zod, one derivation); generic client renderer (enum/string/boolean/number/required + JSON fallback) generates one form per operation in the panel; hand send-test form and badges deleted; catalogue/panel drift pins                                                                       |

Order is owner-directed: Slack first (verified working before and after
the move), then foundation + webhook (2026-12-11/12 reorder), then
email, social, remainder. The API/MCP door + schema mechanism is
CTO-owned (PR #7600); SupraPub consumes it and builds no parallel
mechanism — doors here are thin consumers of the merged V2 pattern,
and the #7600 schema-bridge consumption step lands when it merges.
Door naming (owner ruling 2026-12-12): short capability slugs are the
uniform naming standard — REST `/api/v2/<slug>/*` (pub, flo, via),
MCP `<slug>_<operation>` (e.g. `pub_door_catalogue`,
`pub_email_channel`). Existing doors/tools are not renamed.

Door mechanism (slice 4, owner challenge 2026-12-16): every SupraPub
door operation is ONE entry in the operations registry
(`src/supra/suprapub/doors/operations.ts`) carrying one strict
field-level Zod input schema and one strict output schema. The REST
route + OpenAPI and the MCP tool registration + inputSchema are both
generated from that entry (`registerSupraPubMcpTools`); the door
catalogue is derived from the registry. No hand-registered `pub_*`
tools in `src/mcps/v2/server.ts`, no hand-listed doors array — pinned
by `tests/suprapub_door_registry_7647.test.ts`. Slice 6 (#7858) lands
the real send door `pub_send` with caller identity threaded REST+MCP,
Slack tenant gate, SupraSec recipient validation, deliverOnce claim,
SupraSet pipeline defaults, webhook/social explicit not_configured;
SupraPub panel consumes the same doors. Audit loose ends: SupraReg
#7628, SupraQue #7859, SupraTik #7860, SupraRec #7861. The tekhub worker serving
`/api/v2/pub/door` is internal-only (no published port, no subdomain,
`workers_dev: false`); authentication is enforced at the suprahub
composition entry (`/api/v2/platforms/tekhub/pub/door`, 401 without a
caller) — pinned in the same test.

Schema-driven UI (slice D, #7889; CPO coordination 2026-12-18):
`supraPubDoorCatalogue()` projects each registry operation into
`operations[]` with `supraPubOperationInputJsonSchema(op)` —
`z.toJSONSchema(op.inputSchema)` minus `$schema`, the one JSON
Schema derivation (no build-time descriptor, no second copy).
Operations are registered in SupraReg mechanically from the
registry (`SUPRAPUB_OPERATION_REGISTRATIONS` +
`SUPRAPUB_REGISTRY_ENTRY` generated surface), and the one SupraExp
generated section renders them: `SupraPubGeneratedSurface` is
composition only, mapping catalogue operations to
`@supra/exp` `GeneratedFormSection` (sole @fluentui/@rjsf
importer) and invoking through `invokeSupraPubOperation` (query
encoding for query-input GETs, JSON body for POSTs). The parallel
`SchemaOperationForm`/`SupraPubPanel` generator was deleted — no
second generator. `suprapubApi.ts` keeps only the typed catalogue
read, the generic invoke, and the shared error type. Drift is
pinned both ways in `tests/suprapub_schema_ui_7889.test.tsx`:
catalogue operations and SupraReg registrations equal the
registry, and the surface fed the real catalogue renders a
generated section for every operation.

Verified not delivery, left in place: `nativeWebhook` (payments
inbound recognition), `scheduleWebhookFollowup` (scheduling domain
core), `settingsWebhook` (orchestrator inbound receiver; its sender
half moved). Live verification is blocked while deploy is held by the owner;
a merge is not a deploy and no live proof is claimed until then.

Slice C wiring (#7890): outcome recording is a `deliverOnce` hook
(`outcomeRecorder`, Rec-owned shape, evidence failure never flips a
decided delivery); the send door resolves the real recorder/producer/
policy lazily (doors barrel stays light) and publishes the claim-check
retry envelope only on `failed` within `pub.retry.*` policy. The retry
payload lives on the failed outcome record (bounded by door input
bounds); the envelope carries the record id only. Consumer:
`consumeDeliveryRetry` (suprapub adapters) injected into the
screener-events work handler by the queue composition root;
dispositions processed/retry/drop with named DLQ records. Caller
context: `SupraPubDoorCaller.executionContext` (Pick of the Sec
contract); REST threads the request carrier, MCP/legacy carry none
yet (loose end). Deploy held — merged is not live.

## Research schedule run residual (#7798)

The scheduled research run execution core moved from the Orchestrator folder into SupraPub adapters, deps injected by the firing host (Orchestrator callback or SupraTik). Execution unchanged; no new door — existing `@supra/pub/research` entry is the surface. Confirmation TTL resolves through SupraSet's externalized setting with its published default as fallback.

## Delivery claims (#7893)

One suppressor home: SupraPub D1 (`delivery_claims`), composed lazily so fresh-instance context building never throws on an unbound DB; the claim itself fails closed. The legacy DO store definition remains only for frozen-history reads in tests until its archive slice; the DO claims door itself is archived by #7884 below.

## One-job completion design (#7884)

Consolidation design: cherry-pick registry/gate-Set/schema-UI onto
current main, resolving the `pub` family collision by union
(retry + deliver-job keys/defaults/validate in one family entry)
and the routes collision by composing readDoorInput +
ExecutionContext threading inside the coded-error mapping.
Zero-DO deletions are adapter deletions with D1 replacements
already present (social D1, direct notifier, D1 claims) or built
in this job (D1 replay claim store over mas_delivery_claims, D1
screening-activity recorder, D1-only confirmations). Every
unbound-D1 path fails closed by name; no memory/DO fallback, no
data migration. Enforcement: `tests/suprapub_zero_do_7884.test.ts`
plus the registry/Set/schema-UI suites.
One suppressor home: SupraPub D1 (`delivery_claims`), composed lazily so fresh-instance context building never throws on an unbound DB; the claim itself fails closed. The legacy DO store definition remains only for frozen-history reads in tests until its archive slice.

## Snap doors (#8388)

Dispatch only in the SupraPub home (#8388): pub_slack_transaction_snap
registry operation over doors/snapDoor.ts. Scope mcp:write, HITL none,
sync. Correction (Mars, 2026-12-23): snap/capture/scrape are SupraRSI
Browser Declared Doors; approval ticket is SupraExe.

## Conformance completion (#8446)

Root collapsed to one barrel; oversized deliverJobs/
screenerFollowups/screenerPublishers split by responsibility;
research orchestration to SupraRes; outside-home delivery
adapters/doors/client moved in; TekHub consumes SupraReg
operationEntries("pub"); independent proof script added.

Research DO exit (#8468): consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.
Scheduled DO exit (#8473): Slack scheduling port binds the Worker SupraTik runtime via dynamic import (cycle break); semantics unchanged.

## Screener old-naming/door removal (#7949)

Report dispatch / screener publishers use the conforming screener door ids from the one SupraRes definition (#7949 old-naming/door removal); delivery contract unchanged.

## One definition (#8741)

Operations are `defineDoor` definitions (schema/permission/service,
CFO #8523/#8695, CTO #8578); permission derives from the one access
declaration in `core/operationAccess.ts` consumed by both the
definition and SupraSec static scopes. Registry/catalogue/metadata
are derived projections; MCP registers through `registerDoors`.
Capability-definition identity/data/UI/test-invariant generation
beyond operations remains CTO #8116 pipeline residue, named not
claimed.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 4 file(s) under `src/supra/suprapub/`
(adapters/deliverPipelineJobs.ts, adapters/orderExecutionNotifier.ts, doors/emailDoors.ts, seeds/index.ts). Seed definitions live in `src/supra/suprapub/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Send-channel Strategy dispatch (#8831)

`pub_send` dispatch is one Strategy per channel behind
`ports/sendChannelStrategy.ts`, resolved through one dispatch map
that refuses a duplicate or missing channel by name; the hand
Slack/email/webhook/social if/else chain in the send door is
deleted. Strategies prepare or explicitly refuse before any claim;
`deliverOnce` claiming/recording/retry, operation names, and scopes
are unchanged. Status/retry/config/social-draft operations,
`pub_*` rename, and identity/data/UI/test generation remain named
residue sequenced after the gateway successor (#8916, superseding
#8842) and CTO generation (#8116) / SupraVia (#7677) — not claimed
here.
