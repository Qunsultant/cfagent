# SupraPub — the one delivery/publishing capability

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md). **Record home:** [`suprarec.md`](suprarec.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraPub owns the one delivery/publishing path for run outputs: resolving
whether a completed run output should be published, sending it through the
configured channels, and recording the outcome as evidence. A delivery is
complete only when its channel outcomes are recorded; a skipped delivery is
complete only when its named skip reason is recorded. Silence is neither.

SupraPub publishes run outputs. SupraExp renders and gathers the human UX.
That boundary is explicit: SupraPub may deliver to Slack, email, webhook, or
a UX surface as a channel outcome, but the UX shell, panels, approvals queue,
and interactive gathering remain SupraExp.

## 1. What SupraPub owns

| Publishing fact       | SupraPub rule                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Channel resolution    | Resolve requested/configured channels from the run envelope and SupraSet configuration before sending.                                                  |
| Channel outcome       | Record each `(report, channel)` pair as `delivered`, `failed`, `not_configured`, or `already_delivered`.                                                |
| Named skip            | When no channel is deliverable, record a coded skip reason; never fail the run merely because delivery was not configured, and never call it delivered. |
| Duplicate suppression | A pair already delivered for the same generated input is not sent again; resume/retry delivers only incomplete pairs.                                   |
| Evidence              | Delivery outcomes persist in the delivery dataset and, in the screener spec, are verified by the following store stage as checkpointed stage evidence.  |

SupraPub does not generate the report (SupraFlo generate stage), store the
canonical report body as the ledger home (SupraRec), decide allocation or
risk, or render the product UX (SupraExp).

## 2. Publishing path today

### Delivery resolution

Manual/panel delivery resolves through `resolveManualDelivery`
(`src/supra/supraset/core/pipelinePolicy.ts`):

```text
request envelope > settings > env > default
```

Slack and email are independent toggles. A channel delivers only when it is
requested and configured: email needs a resolved recipient; Slack needs a
resolved transport/channel; webhook needs a named URL. Recipient allowlist
and tenant verification still gate the actual send at delivery time.

When no channel is deliverable, SupraPub records one coded skip reason:

- `followups_disabled`
- `delivery_opted_out`
- `email_recipient_not_configured`
- `slack_transport_not_configured`
- `delivery_not_configured`
- `delivery_not_requested`
- `duplicate_suppressed`

#6761 landed this resolver and named-skip discipline for manual/panel stock
delivery defaults.

### Deliver stage and dataset

The generic deliver step is `deliver.apply`
(`src/supra/suprapub/adapters/deliverPipelineJobs.ts`). A deliver job consumes the generate
job's persisted generated dataset; it does not fetch live data and does not
re-render reports. It delivers each persisted report over configured channels
and persists per-channel outcomes through the delivery-dataset port
(`src/data/deliveryDatasetPorts.ts`).

Each channel record names its channel, non-secret target, formats carried,
status, coded error where applicable, scrubbed failure message, and detail.
The delivery artifact records requested/received/failed tallies and the exact
generated input lineage it consumed. A failed channel retries independently;
a not-configured channel is recorded `not_configured`, never dressed up as
delivered; an already-delivered pair is recorded `already_delivered` without
calling the sender again.

### Deliver → store evidence

In the stock screener spec v4, `deliver` is followed by `store.apply` with
`storeOf: "deliver"` (#6895). That store stage verifies the delivery artifact
through its D1 dataset port and records channels delivered/skipped, reports
delivered, and suppressed claims as its own checkpointed stage output.

This is the SupraPub/SupraRec seam: SupraPub produces the publishing outcome;
the store stage records that outcome into SupraRec's stage-record contract.
Run detail therefore shows delivery evidence from a real stage, not from a
display synthesis or a channel log scrape.

## 3. Boundaries

- **SupraPub vs SupraQue:** SupraQue carries signals in flight: triggers,
  stage events, queues, and DLQs. SupraPub owns publication semantics for run
  outputs: channel resolution, send outcome, duplicate suppression, and named
  skips. A signal arriving is not a publication outcome.
- **SupraPub vs SupraExp:** SupraExp owns GUI/Chat/Voice/Notifications as the
  human surface and renders delivery state for the user. SupraPub owns
  publishing a run output to Slack/email/webhook/store-backed channels and
  recording whether that publication happened. A UX notification surface may
  display a SupraPub outcome; it does not replace the outcome record.
- **SupraPub vs SupraSet:** SupraSet resolves delivery toggles, recipients,
  channels, and notification policy. SupraPub consumes that resolution and
  records the result.
- **SupraPub vs SupraFlo:** SupraFlo runs the deliver stage under lifecycle
  controls. SupraPub defines what counts as delivered, failed,
  not-configured, already-delivered, or skipped.
- **SupraPub vs SupraTik:** SupraTik may fire a schedule that dispatches a
  deliver job. Scheduling the job is not publishing the output.

## 4. Landed vs open

**Landed:**

- #6761 — manual/panel delivery defaults from settings/env with named skip
  states.
- #6833 — recording becomes real store stages in the screener spec.
- #6895 — deliver → store: delivery evidence verified and recorded as a real
  stage.
- #7165 — the one SupraPub implementation at `src/supra/suprapub/`: the
  canonical delivery contract (`deliverOnce` — one delivery invocation
  per run per channel, claimed through the ONE suppressor before sending),
  the channel registry (slack, email, webhook), and the claim store (D1
  `mas_delivery_claims`, the ONLY store — no second store: when AGENT_DB
  is unbound the suppressor throws and delivery is refused, fail closed).
  First slice: the scheduled screen is delivered exactly once — the
  event-bus publisher and the followup chain share the one implementation
  and the run's deliveryId, so the second invocation records
  `already_delivered` instead of sending again; the "delivered"
  lifecycle notification no longer re-posts to the channel it just
  delivered on. The per-minute dedup guard in the OrchestratorAgent is
  REMOVED (it suppressed a second run to hide a second delivery; the
  cause — duplicate delivery — is fixed, so the guard is extraneous).
  No DO dependency: no Durable Object in the code path, no DO storage,
  no DO binding.
- Generic `deliver.apply` jobs and the delivery-dataset port with
  per-channel outcomes and resume duplicate suppression.
- #7579 slice 1 — delivery consolidation begins: the Slack channel
  implementation (`gatedSlackDelivery`, `screenerSlackDelivery`,
  `slackFiles`, `slackWebhookRateLimit`) lives at
  `src/supra/suprapub/adapters/` behind the `@supra/pub` barrel
  (alias + lint boundary); the `src/services/` homes are deleted.
  Design record: `docs/architecture/design/suprapub-design.md`;
  SW-59 (delivery way) / SW-60 (channel way) in
  `docs/supra/supraways/suprapub-supraway.md`.
- #7579 slice 2 — foundation + webhook: `core/` (contract, channels,
  destinations, suppression, suppressor, webhook endpoint config),
  `ports/` (transport, claim store, destination), `gateway/` (delivery
  gateway catalogue on V2 API + MCP consuming the merged gateway pattern;
  managed/schedule webhook edge gateway) exist with files in them; Slack
  and webhook sit behind the one transport port; webhook transports
  moved from `src/services/`, `src/agents/`, and `src/supra/supraque/`
  with old homes deleted. The API/MCP schema mechanism is SupraVia's
  (#7600) and consumed, never rebuilt. Email, social, agent-resident
  remainder, and config/UX convergence follow.
- #7579 slice 3 (#7642) — email channel: the Cloudflare EMAIL sender
  and port, lifecycle email, digest pass/content, provisioning
  welcome, options-run email, and the per-user email destination live
  at `src/supra/suprapub/{adapters,ports}/` behind the one transport
  port and the `@supra/pub` barrel; the `src/services/` homes are
  deleted and zero old-path imports are pinned by test. cfpay
  `email.send` stays the cfpay boundary, consumed never duplicated.
  Gateway: `pub_email_channel` (REST `/api/v2/pub/email` + MCP, one
  Zod schema; short capability slug standard, owner 2026-12-12).
  Social, agent-resident remainder, and config/UX convergence follow.
- #7579 slice 4 — social channel: per-platform publishers (X,
  Threads, Facebook, Instagram, LinkedIn), live fetch transport,
  social config/draft, Slack approval-card delivery, and token
  health moved from `src/agents/social/` into the SupraPub home
  behind the one transport port (`createSocialTransport`, channel
  `social` in the registry) and the `@supra/pub` barrel; old homes
  deleted, zero old-path imports pinned. `pub_social_channel` gateway
  (REST `GET /api/v2/pub/social` + MCP, one Zod schema, booleans
  only). Draft/approval/brief stores and goal/pipeline
  orchestration moved in slice 5; config/UX
  convergence (SupraSet) is slice 6.
- #7579 slice 5 — agent/service-resident remainder: research
  publish/dispatch, deliver jobs + pipeline jobs, screening /
  followup / workflow delivery, screener publishers, recipient
  verification, tenant channel gate, delivery identity/claims gateway,
  order notifications, saga outcome notices, and the social
  approval/ledger/brief/goal/pipeline remainder moved into
  `src/supra/suprapub/{core,ports,adapters,gateway}/`; document
  publish/index legs moved to SupraDoc
  (`src/supra/supradoc/adapters/`). Consumers import only
  `@supra/pub`, `@supra/pub/{delivery,jobs,research,screen}`
  (heavy composition entries, edge precedent), or `@supra/doc`; old homes archived
  path-mirrored, zero old-path imports pinned
  (`tests/suprapub_remainder_7579.test.ts`). Left with reason:
  cfpay A2A boundary, native/schedule webhook inbound, trading
  email/Slack inbound agents, canonical report store
  (`scheduledReports`, SupraDoc/SupraRec loose end), client
  panels (slice 6 UX). No behaviour change; deploy held.

Gateway mechanism (#8741, CFO #8523/#8695 + CTO #8578): every SupraPub
operation is declared ONCE with `defineGateway`
(`src/supra/suprapub/gateway/operations.ts`): schema (one strict
field-level Zod per direction), permission (SupraSec scope + HITL
from the one access declaration in `core/operationAccess.ts`,
which SupraSec static scopes also derive from), named service,
execution, audit — frozen, retired spellings refused at load. REST
route + OpenAPI, MCP registration (through `registerGateways`:
SupraSec gate/audit/span once), catalogue, metadata and SupraReg
registrations are derived projections of the definitions. No
hand-registered `pub_*` tools, no hand-listed gateway array — pinned
by `tests/supra/suprapub/component/operations-definition.generated.contract.small.i2.test.ts`. Slice 6 (#7858) adds the
real delivery-send gateway `pub_send` (`POST /api/v2/pub/send`, MCP
`mcp:write`): authenticated caller identity threaded from both
surfaces, Slack tenant gate + SupraSec email recipient validation,
`deliverOnce` D1 claim before send, SupraSet pipeline-family operator
defaults; webhook/social return explicit `not_configured` (arbitrary
URLs never dispatched, social approval-gated). Channel dispatch is
one Strategy per channel behind `ports/sendChannelStrategy.ts`
(#8831), resolved through one dispatch map that refuses a duplicate
or missing channel by name — no hand Slack/email/webhook/social
if/else chain in the gateway; strategies prepare or explicitly refuse
before any claim, and claiming/recording/retry stay in the one
`deliverOnce` contract. Dedicated SupraPub
panel in Platform Admin reads the gateway and send-tests through the
same gateway. Wiring audit slice 6: Reg #7628, Que #7859, Tik #7860,
Rec #7861 own the unwired seams; Who identity home remains marker. The worker serving `/api/v2/pub/gateway` is internal-only (no published
port, no subdomain, `workers_dev: false`); authentication is enforced
at the composition entry (401 without a caller) — pinned in the same
test.

Registry completion slice A (#7884): social brief read/write, approval
decide, approvals, posts, token-health (`pub_social_*`,
`/api/v2/pub/social-*`), Slack precheck approval ticket and
transaction snap (`pub_slack_*`, `mcp:trade`/`mcp:write`), and managed

- schedule webhook ingress (`pub_managed_webhook_ingress`,
  `pub_schedule_webhook_followup`) are registry operations with the
  same one-schema generation. Legacy `/api/social/*` hand dispatch, its
  wrapper schemas, and the hand `IMcpToolCommand` Slack delivery tools
  are deleted (no aliases); the social panel client calls the generated
  gateway. The external HMAC callback URLs
  (`/api/webhooks/:endpointId`, `/api/schedules/webhook/followup`) must
  stay, so a thin ingress adapter delegates them to the registry
  operation handlers — no separate schema or dispatch at the edge.
  Catalogue edge entries derive from each operation's `ingressPath`.
  The `schedules` feature gate is declared on the schedule-webhook
  operation and enforced by both generators; social gateway stay
  readable while posting is disabled (the posting switch gates
  approval-publish). Tekhub registers the
  catalogue operation through the one registrar (internal caller,
  catalogue only) instead of a hand-written duplicate route. Pinned by
  `tests/suprapub_registry_completion_7884.test.ts`.

Schema-driven UI slice D (#7889): the catalogue output carries
`operations` — every registry operation with method, path, scope,
input location, and its input JSON Schema derived server-side from
the registry Zod schema (`z.toJSONSchema`, one derivation; the same
schema generating REST + MCP + OpenAPI now also generates the UI).
Operations are registered in SupraReg mechanically from the
registry (`SUPRAPUB_OPERATION_REGISTRATIONS`, generated surface
`platform-admin:suprapub`), and the Platform Admin surface renders
one SupraExp generated section (`@supra/exp`
`GeneratedFormSection`, the one generator home) per catalogue
operation, invoking the gateway through its catalogue path; the
parallel `SchemaOperationForm`/`SupraPubPanel`, hand send-test
form, and hand badges are deleted, and no per-operation UI code
exists — a new registry operation is operable with zero UI change.
Scope, feature gates, and webhook HMAC stay enforced server-side;
refusals render verbatim. Pinned by
`tests/suprapub_schema_ui_7889.test.tsx` (catalogue/registration
vs registry and surface-vs-catalogue drift, zero parallel
generator).

**Open:**

- #6896 — per-stage delivery notifications (`feed → store → deliver` pattern
  for every stage) are not built. SupraPub today covers run-output delivery
  and the deliver stage evidence above; it does not claim per-stage
  notifications for every stage.
- Delivery configuration consolidation remains part of SupraSet/#6899 where
  values still resolve through legacy carriers or code defaults.

## 5. Relationships

- **SupraFlo → SupraPub:** a completed generate/store chain hands persisted
  outputs to the deliver stage.
- **SupraSet → SupraPub:** resolved toggles/recipients/channels determine
  which channels are requested and configured.
- **SupraPub → SupraRec:** delivery outcomes and skip reasons become run
  evidence through the delivery dataset and store-stage checkpoint.
- **SupraPub → SupraExp:** delivery state is rendered for the human by
  SupraExp; SupraExp gathers operator choices that may become a later run's
  envelope.
- **SupraQue → SupraPub:** event/queue signals may trigger or carry delivery
  work, but the publication outcome remains SupraPub's record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product                         | Complete features                                                                                                                                                                                                                                                                                                                                                                                                                     | Evidence                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Manual delivery resolver        | Precedence envelope > settings > env > default; Slack/email independent toggles; email recipient requirement; Slack transport/channel requirement; webhook URL requirement; recipient allowlist/tenant verification at send; skip reasons `followups_disabled`, `delivery_opted_out`, `email_recipient_not_configured`, `slack_transport_not_configured`, `delivery_not_configured`, `delivery_not_requested`, `duplicate_suppressed` | `resolveManualDelivery`, #6761        |
| Deliver stage (`deliver.apply`) | Consumes persisted generated dataset; does not fetch live data; does not re-render reports; delivers each persisted report over configured channels; persists per-channel outcomes; independent failed-channel retry                                                                                                                                                                                                                  | `src/services/deliverPipelineJobs.ts` |
| Delivery channel record         | `channel`, `status` (`delivered`, `failed`, `not_configured`, `already_delivered`), non-secret `target`, `formats`, `codedError`, scrubbed `errorMessage`, `detail`; already-delivered does not call sender again                                                                                                                                                                                                                     | `src/data/deliveryDatasetPorts.ts`    |
| Delivery report/artifact        | Report `kind`, `title`, channel records; artifact `id`, `jobId`, `generateJobId`, upstream lineage, requested/received/failed tallies, coded error/message; summary reportsDelivered, channelsDelivered, channelsAlreadyDelivered, channelsFailed, channelsNotConfigured                                                                                                                                                              | `src/data/deliveryDatasetPorts.ts`    |
| Deliver→store evidence          | `store.apply` with `storeOf: "deliver"`; verifies delivery artifact through D1 dataset port; records channels delivered/skipped, reports delivered, suppressed claims as checkpointed stage output                                                                                                                                                                                                                                    | #6895                                 |
| Notification policy surface     | Pipeline notification channels Slack/email/webhook and events `started`, `completed`, `partial`, `failed`, `blocked`, `held`, `delivered` as SupraSet-resolved inputs                                                                                                                                                                                                                                                                 | `src/services/pipelinePolicy.ts`      |
| Per-stage notifications         | Not built; open target only                                                                                                                                                                                                                                                                                                                                                                                                           | #6896                                 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## Slice C real wiring (#7890, refs #7861/#7859/#7860)

- **SupraRec:** `deliverOnce`/`pub_send` outcomes are recorded in the
  Rec-owned `DeliveryOutcomeRecord` shape (`@supra/rec/ports`) through
  the event-log adapter (`suprapub.delivery_outcome`, mas_events) —
  no Pub-local record shape, no new table. Panel evidence surface is
  a named loose end (client slice owns the panel).
- **SupraWho:** the REST gateway threads the validated `ExecutionContext`
  (`@supra/sec/gateway/executionContext`, carried by
  `requestExecutionContext`) through `suprapubRoutes` into the send
  gateway; tenant/principal come from the context and the gated Slack
  gate resolves by tenant (`resolveTenantChannelGateForTenant`) —
  no login re-resolution when a tenant is carried. MCP caller and
  legacy sessions carry no validated context yet: login path remains,
  named loose end. SupraSec is consumed through its gateway only.
- **SupraQue:** a failed send publishes a claim-check envelope
  (`suprapub.delivery_retry`, record reference only — no message text
  on the bus) through the existing `MessageProducer`; the
  screener-events consumer re-invokes the send gateway/`deliverOnce`
  idempotently under the same claim; exhausted attempts dead-letter
  by name into `screener-events-dlq`. Retry policy is the SupraSet
  `pub.retry.*` family (sequence: B1 #7885 deliver-job keys union
  into the same `pub` family, whichever merges second).
- **SupraTik/Flo:** scheduled delivery already fires registered
  deliver pipeline job definitions (schedule config on the
  definition, in the Flo catalogue) — adapters run inside the job
  step, never called by the scheduler directly. Verified + pinned,
  no new registration invented.
- **SupraVia/Reg:** the Via gateway-catalogue entry
  (`SUPRAPUB_REGISTRY_ENTRY`) already exists; the capability-registry
  move into the SupraReg home remains #7628 — no fake entry.
- **SupraPay/SupraSku:** not wired; named loose end (no payment/sku
  fact in a send).

## Research schedule run (#7798)

`executeResearchScheduleRun` lives in `src/supra/suprapub/adapters/researchScheduleRun.ts`, consumed via `@supra/pub/research` beside research publish/report dispatch (#7579). SupraTik fires it; scheduling ownership stays SupraTik. The report-confirmation TTL default is SupraSet's managed setting (`report_confirmation_ttl_ms`, default `REPORT_CONFIRMATION_TTL_MS_DEFAULT`) — no agent-owned constant remains.

## Delivery claims D1-only (#7893)

Delivery suppression claims resolve through SupraPub's D1 suppressors (`createLazySupraPubSuppressor` at fresh-instance composition sites, `createD1DeliverySuppressor` in workflow residency; both fail closed at claim time when `AGENT_DB` is unbound) at every composition site; the DO delivery-claims store has zero `src/` callers. No dual write, no in-memory default on the async-job path.

**Screener legacy exit (#7949):** Report dispatch and screener publishers consume the conforming screener report gateway (`reports.pdf/.xlsx/.csv`, `reports:regenerate`) from the one definition (#7949 legacy exit).

## Stage transport import (#7948 slice 3)

`reportDispatch` publishes analysis-done via `publishAnalysisDone`
imported from `src/supra/supraflo/adapters/stageQueueTransport`
(SupraFlo capability home; formerly `src/workflows/`). Import path
only — SupraPub semantics unchanged.

## One-job completion (#7884, consolidates #7885/#7889)

Owner direction: no more slices — SupraPub completion is ONE job
(#7884) and ONE PR. It consolidates registry completion (social,
Slack, webhook gateway; legacy hand dispatch deleted), the required
tenant-gate contract + SupraSet `pub` deliver-job family (unioned
with `pub.retry.*` into the ONE `pub` family), and the
schema-driven generated surface (SupraReg-registered operations +
SupraExp generated sections, no parallel generator), on top of slice C Rec/Who/Que/Set/Tik wiring.

**Zero-DO (owner rule: no DOs at all in SupraPub).** Deleted:
DO social-ledger adapter (production is D1 `social_drafts`), the
settings-webhook DO-stub sender (direct SupraSet subscriber is the
one notifier; types in `core/settingsChange.ts`), the delivery
claims DO gateway (every residency claims in D1 `mas_delivery_claims`,
fail-closed), the report-confirmation DO fallback (D1 store only,
fail-closed by name), the memory/DO-ORM webhook replay stores
(D1 claim store, fail-closed), and the screening-activity DO
write/skip (`mas_screening_activity` written in D1 in both
residencies). No DO->D1 data migration: old DO rows are abandoned.
Pinned by `tests/suprapub_zero_do_7884.test.ts`. Dual residency:
the same gateway/adapters run in Worker and workflow residency over
D1/R2/Flo/Tik; tekhub registers the catalogue operation only
through the one registrar.

**Named loose ends (exact blockers, not fake-complete):**
SupraReg capability-registry move remains #7628 (mechanism
external; Via catalogue entry exists, no fake Reg entry);
SupraPay/SupraSku have no consumer fact in a send; env
destinations/transports remain deployment config until Set
destination rows are seeded and live-verified (deploy held —
removing env destinations now would silently stop screener
delivery); cfpay token fallback names remain until the deployed
env is verified to carry `CFPAY_OUTBOUND_TOKEN` (deploy held);
followup chain execution hosting is Flo's residency (services are
residency-neutral, suppressor is D1). Deploy held — merged is
not deployed/live.
SupraFlo slice 5 (#7948): deliver pipeline imports of the pipeline/dispatch modules now resolve under `src/supra/supraflo/{core,gateway}/` (capability home; formerly `src/agents/`/`src/services/`). Import path only — SupraPub semantics unchanged.
SupraFlo slice 8 (#7948): deliver pipeline imports of the engine/steps modules now resolve under `src/supra/supraflo/{core,adapters}/` (capability home; formerly `src/services/`). Import path only — SupraPub semantics unchanged.

Import-path note (#7948 final slice): SupraFlo modules consumed here now live in `src/supra/supraflo/{core,ports,adapters,gateway,seeds}/`; no behavior change.

SupraTik move slice C (#8303): `researchScheduleRun` imports the moved
schedule modules from `src/supra/supratik/core/`. Import path only —
SupraPub semantics unchanged.

Folder-move slice A (SupraTik config/catalogue): the job-catalogue precedent path in `core/config.ts` now names `src/supra/supratik/config/jobCatalogue.ts`; SupraPub semantics unchanged.

Snap gateway (#8388): Slack dispatch alone is SupraPub: the #7884 registry operation
pub_slack_transaction_snap executes through `gateway/snapGateway.ts`
(Worker executor, no meshGateways/DO). Scope mcp:write, HITL none, sync;
no webhookUrl and no caller-supplied humanApproved flag. The approval
ticket is SupraExe. Correction (Mars, 2026-12-23): snap/capture/scrape
are SupraRSI Browser Declared Gateways, not SupraPub.

## Conformance completion (#8446)

One barrel root (`index.ts` only; entry compositions live in
`gateway/`, `core/`, `ports/`, `client/` behind the same
`@supra/pub/*` aliases). Research orchestration
(`researchPublish`, `researchScheduleRun`) moved to SupraRes
(`@supra/res/research-publish`, `@supra/res/research-schedule`):
SupraPub publishes, it never runs research or calls
ResearchAgent/any DO — pinned by
`tests/suprapub_independent_proof_8446.test.ts`
(`npm run proof:suprapub`). D1 delivery/social adapters,
schedule-webhook followup core, Slack A2A dispatch gateway, and
the social posting panel/API moved into the home. Trading
email/slack agents and native payments webhook are consumers/
other capabilities, not delivery code — excluded with reason,
not moved. SupraReg `operationEntries("pub")` is consumed by
TekHub's gateway list (real consumer). Remaining exact: agent
DOs still execute some pub adapters in-process (orchestrator
host deps), Slack ingress is Worker/D1 (#8487),
deliver-job commands via ScheduledAgent gateway, Pay/Sku no
consumer, deploy-held live proof.

CFO stack applied (#8523/#8524, gateway plan #8531; definition
conformance #8741): `SUPRAPUB_GENERATED_DEFINITIONS` ARE the one
`defineGateway` definitions (schema, permission, service; frozen;
grandfathered `pub_*` names recorded once — renaming to
`api_pub_*`/`mcp_pub_*` is a separate slice, never invented in a
projection). MCP registration consumes them through
`registerGateways` today; the Hono gateway registrar consumes the
same definitions when the SupraPub family migrates (CTO #7677
sequence). No parallel gateway/definition, no hand-built gateway.
Copilot reaches `pub_*` only MCP client -> MCP server over MCP
protocol, never in-process; no NLQ/direct service calls. CI
technologies (ts-morph/ast-grep/fast-check/Knip/
dependency-cruiser/Stryker, #8526) are consumed from SupraOps
when landed, not duplicated here; generated-contract proof is
`tests/suprapub_independent_proof_8446.test.ts`.

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through gateway/ports only, no ResearchAgent DO/binding/Think turn.
Scheduled DO exit (#8473): Slack scheduling arms through the Worker SupraTik runtime (D1 alarms); no ScheduledAgent DO stub/binding in SupraPub.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 4 file(s) under `src/supra/suprapub/`
(adapters/deliverPipelineJobs.ts, adapters/orderExecutionNotifier.ts, gateway/emailGateways.ts, seeds/index.ts). Seed definitions live in `src/supra/suprapub/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

