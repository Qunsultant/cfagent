---
type: adr-deprecation
owner: CLO-arsi
status: active
issue: "#8290"
superseded-by: docs/architecture/adr/deprecations/README.md
---

# Consolidated deprecation decisions

Deprecation decisions live only in `docs/architecture/adr/deprecations/`
(owner direction 2026-12-25). No deprecation decision, ledger, census, or
registry lives anywhere else. Gate code reads this folder directly and
parses structured fields (`deprecated:`, `successor:`, `status:`,
`owner:`, `issue:`, `proof:`); no generated registry or index is
maintained by hand.

## Never do again — deprecated and archived zero-live

- deprecated: gateway of any kind, hand or generated; gateway files,
  catalogues, registrations
  successor: one capability definition, gateway registration only
  status: deprecated-archive-pending-proof
- deprecated: NLQ, direct service calls, in-process MCP
  successor: Copilot plus MCP through the one Hono gateway, protocol only
  status: deprecated-archive-pending-proof
- deprecated: manual catalogue/registry/indexing, intermediate catalogue
  successor: generated SupraReg catalogue from one definition
  status: deprecated-archive-pending-proof
- deprecated: command registry, direct agent execution, hand
  registerTool/defineTool, hand operation arrays
  successor: generated MCP tools from one definition
  status: deprecated-archive-pending-proof
- deprecated: manual pins/tests/census where generation covers, hand
  client seams/catalogues, dual MCP schema, legacy MCP/API endpoints
  successor: generated tests/census/client, one Zod schema
  status: deprecated-archive-pending-proof
- deprecated: merge windows/CLEAR protocol
  successor: merge queue only
  status: deprecated
- deprecated: deterministic logic/app data in Durable Objects,
  DO-to-D1 data migration
  successor: D1 authoritative, DO agentic/reasoning only
  status: deprecated
- deprecated: parallel/manual alternatives, per-job adapters,
  dual-reads/aliases, hand migrations, agents via HTTP, symptom fixes,
  narrowed substitutes, indexing-only generation
  successor: one engine/scheduler/gate/codebase, generated surfaces
  status: deprecated
- deprecated: deprecated label as done, deprecated-in-place as end state
  successor: SupraOne archive on evidence, path-mirrored, zero live
  status: deprecated
- deprecated: unassigned/non-owner work, work without current
  direction/value proof
  successor: pre-work assignment/owner/deprecation/value gate
  status: deprecated

## Consolidated records

The transition ledger and archive census below are preserved verbatim,
deduplicated as decision sources: where they conflict with an ADR record
in this folder, the ADR record wins. Their former paths are archived
path-mirrored under `archive/`.

## Transition ledger (consolidated)

# Deprecation ledger

Single ledger for rename-based deprecations (gitops.md §22). Deprecated
files are frozen: no new features, no new consumers, refactoring only
to migrate consumers off them. Deletion needs zero consumers plus an
owner decision plus a gate amendment, and is never part of a program
slice.

## 2026-12-23 — #8142 batch cutover: final 20 deprecated-in-src to zero

- Files: the 11 client CSS sheets (#8368), 8 data/schema modules (#8369) and SupraTik orchestratorDelegation (#8370) formerly under `src/**/*.deprecated.*`, archived path-mirrored under `archive/src/**` with `superseded-by:` markers naming their canonical homes.
- Date: 2026-12-23
- Reason: owner direction batch all 20 in one PR. Regression census on main c2a0ff68: all 20 were live code under a deprecated name (rename-only deprecations #5178/#6118/#7606, importers updated to the deprecated paths; named successors primitives/Drizzle/predeploy did not carry their load). Archiving on the label would repeat the #8276 failure; cutover first.
- Replacement: canonical non-deprecated homes (same folder, `.deprecated` dropped), bodies unchanged below the header, same line counts, every importer in src/tests/config/scripts rewired; deprecated-in-src pin 20 -> 0. Future migration into ui primitives / Drizzle / SupraTik per-method successors (#7215/#7614/#7615) stays tracked on owning-lane issues, not claimed done.
- Consumers at deprecation: live importers throughout (CSS panels, migration/schema machinery incl. ~80 test files, SupraTik schedule executions); all rewired, zero refs to deprecated paths remain outside archive/formerly literals.
- Deletion condition: archive copies are the record; deletion needs zero consumers plus an owner decision plus a gate amendment.

## 2026-12-23 — #8128 (6c-0) archives the Orchestrator legacy set

- Files: `archive/src/agents/orchestrator/governanceSeed.deprecated.ts`, `archive/src/agents/orchestrator/idpProfileConfig.deprecated.ts`, `archive/src/agents/orchestrator/meshResearchGateway.deprecated.ts`, `archive/src/agents/orchestrator/researchConfigGateway.deprecated.ts`, `archive/src/agents/orchestrator/settingsWebhook.deprecated.ts`, `archive/src/agents/orchestrator/meshMcpClient.deprecated.ts`, `archive/src/agents/orchestrator/pipelinePolicySettings.deprecated.ts` (path-mirrored from `src/agents/orchestrator/`; the last two renamed to `.deprecated.ts` in the same move)
- Date: 2026-12-23
- Reason: Orchestrator extraction #7456, General Copilot 6c-0 (#8128): the agent folder owns nothing deterministic and carries no frozen legacy; every file already named its replacement and had zero production consumers (search-verified on latest main, both ways).
- Replacement: governance seed → `src/supra/suprasec/core/governance/governedHalt.ts`; IdP profile config → `src/supra/suprasec/core/idpProfile/idpProfileConfig.ts`; research gateway → `dispatchResearchEngineRun` + the `run_research_job` MCP command; research config gateway → `src/supra/supraset/core/researchConfig/researchConfigGateway.ts`; settings webhook → `src/supra/supraset/core/webhook/settingsWebhook.ts`; mesh MCP client → `src/services/platformTurnTools.ts` (#6771; its hosted broker MCP registration leg is flagged for 6d Stock, no production consumer); pipeline policy settings → `src/server/routes/pipelinePolicyWorkerApi.ts` (#6914).
- Consumers at deprecation: none in production. Test consumers repointed to the platformTurnTools replacement (identical gate/activation symbols) or archived with their surface under `archive/tests/` (research gateway suites, mesh MCP client suites, testkit).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-20 — #7725 retires .github/CODEOWNERS

- File: `.github/CODEOWNERS` → `archive/.github/CODEOWNERS` (rename only, gitops §22: never deleted). GitHub reads CODEOWNERS only from `.github/`, the repo root, or `docs/`, so the archived copy routes no reviews.
- Date: 2026-12-20
- Reason: Owner decision 2026-12-13. Every lane authors through the single OpenAIMP account, so a code-owner review would be self-review, which GitHub does not count; "Require review from Code Owners" cannot be enabled without blocking all merges. The file recorded itself as a review-routing signal, not a gate.
- Replacement: the Policy Gate is the enforcement; cicd.md's ownership table is the record. If per-lane GitHub identities ever exist, CODEOWNERS returns as a real gate under #4078.
- Consumers at deprecation: zero — no workflow reads CODEOWNERS and no ruleset rule depends on it (cicd.md, recorded honestly).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-20 — #8016 archives redundant vocabulary duplicates

- Files: `archive/config/vocabulary.deprecated.json`, `archive/src/data/sectorIds.deprecated.ts`, `archive/src/trading/sectorIds.deprecated.ts`
- Date: 2026-12-20
- Reason: redundant duplicate definitions of the sector/vocabulary axes; the surviving home is the SupraReg catalogue (`src/supra/suprareg/catalogue/*`). Unique code (selector logic, defaults config) moved/stayed, never archived.
- Replacement: catalogue sectors/vocabulary derivation; consumers migrated to catalogue imports (zero callers of the sector leaves, both ways, verified in the #8016 PR). In-place stubs remain only because the snapshot push cannot delete files.
- Consumers at deprecation: none for the sector leaves; `config/vocabulary.json` defaults remain live operator configuration.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-13 — #7606 moves the deprecated orchestrator delegations out of the agent file

- File: `src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts` (bodies formerly in `src/agents/scheduled-agent.ts`)
- Date: 2026-12-13
- Reason: Issue #7606 (one-PR thin-agent extraction): the agent file owns nothing deterministic; deprecated bodies move to `.deprecated.ts` in the capability tree, never left in the agent file and never deleted (gitops §22).
- Replacement: direct in-process execution through the SupraTik core/gateway services; the delegations remain only for the executions that still ride the orchestrator RPC.
- Consumers at deprecation: the recorded callback wrappers and tick riders that still call them by name through the installed delegates.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## One-engine out-of-scope tracker (#4789)

Every one-engine slice that leaves something out of scope records the
leftover in this table AND in #4789's body table, with its own
follow-up issue — a ledger line alone is not a home. This table is the
durable record; #4789's body table mirrors it. Update both together
when a row's state changes or a new leftover is found.

Scope: this tracker covers one-engine slices only. Other entries in
this ledger carry the standard deletion condition (zero consumers plus
an owner decision plus a gate amendment) and get no tracker rows.

| # | Leftover | Left out of | Follow-up | State |
|---|---|---|---|---|
| L1 | The options sharded chain still runs through the bespoke `shardSubmit` async-job port (`autonomousOptionsAnalysis`) | #4280 | #4780 | RESOLVED 2026-11-17 (PR #5142) |
| L2 | `runPanelWithAgents` at `src/services/scheduledTasks.ts:4183` (the scheduled firer) — routing it needed the engine panel helper to accept pre-built agents | #4068 | #4275 | RESOLVED 2026-11-12 |
| L3 | The engine options chain does not write the serve-record summary row (`recordOptionsServeReport` needs a `DatabaseORM` the step residency has no handle to) | #4780 | #5170 | RESOLVED 2026-11-19 |
| L4 | The chain job is not in `workflowCatalog` (its six stages differ from the options-screener family's eight), so it has no Workflow Runs visibility | #4780 | #5834 | DECIDED NOT TO 2026-11-19 (`options-chain` shares `optionsscr` with `options-screener` per #4774 and runs via `JobPipelineWorkflow` / `D1JobRunRecordStore`) |
| L5 | `src/config/shardPacing.ts` (+ `config/shard-pacing.json`) is unreferenced by `src/` — its only consumer is `tests/sharded_jobs_p1355.test.ts:33,773-776` | #4780 | #5833 | RESOLVED 2026-11-19 |
| L6 | `planFeedStart` (`src/services/shardJobs.ts`) is unreachable in live code — its only caller is the frozen deprecated module | #4280 | — | KEPT (by design; #4776 removes the frozen module, its only caller) |

Recorded, not rows (decisions, no follow-up needed): #4423 retry
lineage is not carried in the canonical body — the workflow step
journal is the retry record; the blob seam refuses by name
(`OPTIONS_CHAIN_REPORTS_BUCKET_UNBOUND`) when `REPORTS_BUCKET` is
unbound, rather than silently dropping bytes to legacy DO storage.

## 2026-12-15 — #7793 deprecates the command registry and direct agent execution

- Files: `src/services/platformCommandRegistry.ts`, `src/services/platformTurnTools.ts` (direct in-process catalog execution)
- Date: 2026-12-15
- Reason: Owner ruling 2026-12-15. The orchestrator remains a Think agent owning only the chat turn and delegation; it consumes capabilities through its built-in MCP client calling our MCP server. Every capability has a service with v2 API + MCP gateway generated from one field-level schema, so a command registry between the gateway and the services is a duplicate catalogue with no end-state place. #6769 created it and #6771 made the agent consume it directly; both are superseded by this ruling. supravia-SW-7 corrected in the same change.
- Exit: shrink-only. No new command registrations. Each capability's operations move into its service with generated gateway; the registry entry is removed in that capability's slice. Direct agent execution retires when the orchestrator is back on the built-in MCP client. Deletion at zero consumers plus owner decision plus gate amendment, per this ledger's rule.
- Consumers at deprecation: MCP server (`src/mcps/v2/server.ts`, `src/mcps/openaimp/*`), REST bridge (`restToolBridge.ts`, `payments.ts`), chat turn tools (`platformTurnTools.ts`), SupraFlo async jobs. Each migrates to the owning capability service's gateway.

## 2026-12-10 — #7402 S3 deprecates the old strategy-profile port path

- File: `src/data/strategyProfilePorts.ts` → `src/data/strategyProfilePorts.deprecated.ts`
- Date: 2026-12-10
- Reason: Issue #7402 (S3, broker-neutrality programme), the Principle 6 capability-folder ruling (2026-12-10): the strategy-profile port moved to its SupraRes capability home (`src/supra/suprares/ports/strategyProfilePorts.ts`). The old path retires by deprecation rename (gitops §22) — the file is frozen, no new consumers.
- Replacement: the SupraRes port (`src/supra/suprares/ports/strategyProfilePorts.ts`), imported through the one `@supra/res` barrel (`src/supra/suprares/index.ts`).
- Consumers at deprecation: zero — every consumer already imports the port through the `@supra/res` barrel (the PR moved them in this slice); no import of the old path remains.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-08 — #7388 slice 1 deprecates the GenericDomain* bridge schemas

- Files: `src/api/v2/domainSchemas.ts` (`GenericDomainRequestSchema`, `GenericDomainRecordSchema` — the `z.record(z.string(), z.unknown())` bridge placeholders)
- Date: 2026-12-08
- Reason: Issue #7388 (sub of programme #6439), slice 1 (saga, auth & public, messaging & social routes). The strict per-field `z.object({...})` schemas in the same file now document every route the generics covered in these three files; the generics remain only for the 8 files still using them. Deprecated in place per gitops §22 — `@deprecated` with successor, frozen, no new consumers. Deletion at the end of #7388 Phase A, once no route file references them (owner deletion decision given by Venus 2026-12-08).
- Replacement: the per-field schemas in `src/api/v2/domainSchemas.ts` (e.g. `SagaEntryBodySchema`, `ETradeAuthStatusResponseSchema`, `SocialApprovalResponseSchema`), one strict schema per route, wired per route in `src/api/v2/routes/*.ts`.
- Consumers at deprecation: 185 usages across 8 route files (`agentsChatRoutes.ts` 9, `commercialRoutes.ts` 6, `iaaaRoutes.ts` 69, `marketDataRoutes.ts` 29, `opsRoutes.ts` 14, `privacyUserRoutes.ts` 4, `schedulesRunsRoutes.ts` 40, `tradingRoutes.ts` 14) — each slice of #7388 retires its files' usages in turn.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice (Phase A end-state, per the #7388 end state).

## 2026-12-10 — #7523 deprecates the three DO adapters in the feed / data-provider path

- Files: `src/data/doSqliteProviderConfigAdapter.ts` → `src/data/doSqliteProviderConfigAdapter.deprecated.ts`; `src/data/doSqliteProviderCaptureAdapter.ts` → `src/data/doSqliteProviderCaptureAdapter.deprecated.ts`; `src/data/doSqliteFeedSnapshotAdapter.ts` → `src/data/doSqliteFeedSnapshotAdapter.deprecated.ts`
- Date: 2026-12-10
- Reason: Issue #7523 (sub of #7411) — one seeding place, R2 only, no DO calls. The provider-config and provider-capture DO adapters have D1 replacements; the feed-snapshot DO adapter does not yet — that gap is covered by existing #7334 (D1-only feed snapshots, open; related #7530), verified 2026-12-11 rather than duplicated, and not built here. Deprecated in place per gitops §22 — `@deprecated` with successor, frozen, no new consumers.
- Replacement: D1 provider-config adapter (`src/data/d1ProviderConfigAdapter.ts`, via `createProviderConfigAdapter`) and D1 provider-capture adapter (`src/data/d1ProviderCaptureAdapter.ts`, via `createProviderCapturePorts`); the one SupraFlo seeding job writes provider configs from the seed files (`src/supra/supratap/seeds/`). No D1 snapshot adapter exists yet; #7334 builds the D1-only store.
- Consumers at deprecation: live — the re-export shims (`src/trading/dataProviders/providerConfigStore.ts`, `src/trading/dataProviders/captureStore.ts`, `src/services/feedSnapshotStore.ts`), `src/services/optionsReportReplay.ts` (`listCapturesByRun`), `src/data/createOptionsDiscoveryPorts.ts` (`SqlFeedSnapshotStore`), plus the conformance/census tests that import them. All are frozen with the modules (no new callers); migration off the frozen modules is follow-up work, not this slice.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-11 — #7523 deprecates the stored-index feed family projection

- File: `src/client/feedsFamily.ts` → `src/client/feedsFamily.deprecated.ts`
- Date: 2026-12-11
- Reason: Issue #7523 — the Feeds page is one dropdown-driven page (data-provider, then job type, from the seeded job list); the stored-index family filter (`FEEDS_FAMILY = "index100"`) has no UI consumer. Deprecated in place per gitops §22; no file may be deleted (Policy Gate (i)).
- Replacement: `src/client/FeedsPanel.tsx` dropdowns over the seeded list served by GET /api/data-providers.
- Consumers at deprecation: zero UI consumers; its pin only (`tests/data_hub_feeds_6048.test.ts`, kept running against the frozen module).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-08 — #7387 retires the custom CSRF gate onto Hono built-in csrf middleware

- File: `src/security/csrf.ts` → `src/security/csrf.deprecated.ts`
- Date: 2026-12-08
- Reason: Issue #7387 (one CSRF mechanism, the framework's). Two CSRF mechanisms existed — the custom #3113 double-submit gate and Hono's built-in `csrf` middleware in the unified v2 app. The custom gate also blocked the Request Quota panel save (raw fetch without the token header, 403 `csrf_invalid`), which blocked #7322 §15.
- Replacement: Hono's built-in `csrf` middleware (`hono/csrf`, origin-based), applied once at the Worker ingress (`createIngressApp` in `src/api/v2/app.ts`), covering every cookie-authenticated mutation — the v2 app and the main route table alike. No token header, no `csrf_token` cookie.
- Consumers at deprecation: zero — the gate call in `src/server.ts`, the minting in `src/security/iaaaLogin.ts`, `src/api/handlers/me.ts`, and `src/server/routes/core.ts`, and the client `csrfHeaders` / `withCsrfInit` machinery in `src/client/apiFetch.ts` (+ ~35 call sites) are all removed in this slice. Legacy unit tests only (`tests/iaaa_csrf_3113.test.ts`, kept running against the frozen module per §22).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-05 — #7214 deprecates the ReportAssetAgent class (decides #7153)

- File: `src/agents/report-asset-agent.deprecated.ts` (class `ReportAssetAgent`; DO binding `REPORT_ASSET_AGENT` stays) — renamed from `src/agents/report-asset-agent.ts` on 2026-12-10 per the gitops §22 rename form, under the same issue #7214 (user ruling 2026-12-10: deprecate in place as per gitops.md, no one must use it at all). The dispatch file was renamed with it: `src/agents/reportAssetA2aDispatch.ts` → `src/agents/reportAssetA2aDispatch.deprecated.ts`. Both renamed files carry a "Superseded by …" header naming the successor and a deliberate `@deprecated` marker.
- Date: 2026-12-05 (class deprecated in place); 2026-12-10 (rename form)
- Reason: Issue #7214 (sub of #5109), deciding #7153 (deprecate). The SupraDoc engine now owns generation and the one SupraDoc fetch owns reads; the class keeps reasoning only in name, but its service surface was already deprecated in place by #7152. The class itself is deprecated in place per gitops §22 — `@deprecated` with successor, frozen, no new consumers. The binding stays: binding removal is a separate sequenced decision after the data question is settled, never part of this slice.
- Replacement: SupraDoc engine (`src/supra/supradoc/engine.ts`, `generate.apply`) for generation; the one SupraDoc fetch (`src/supra/supradoc/fetch.ts`, R2-direct by key) for reads; the D1 read projection (`agentdb.reports.list`) for canonical-asset listing.
- Consumers at deprecation: the READ surface is live — MCP `meshGatewayCommands` (`listReportAssetsViaGateway` / `getReportAssetViaGateway`, `src/mcps/openaimp/meshGatewayCommands.ts`), the A2A gateway (`report-asset`, `src/a2a/resolution.ts`, operations `report_asset.generate` / `report_asset.get` / `report_asset.list`), and the chat-turn gateway (`list_report_assets` / `get_report_asset`). All three are frozen with the class (annotated `@deprecated`, no new callers). The GENERATE surface (`generateAsset` / `generateAssetOutcome`) has zero production callers (deprecated by #7152). Verified again at the 2026-12-10 rename: the same three gateway remain the only live gateway consumers — no new consumer appeared since #7214 — plus the ScreenerAgent module-helper imports of `getPdfAsset` (storage fallback; reads R2 directly, no DO delegation) and the `src/server/exports.ts` re-export. The rename alone does not remove the live gateway consumers; "no one must use it at all" is satisfied only when those gateway are removed, which is deletion-scope work for a separate owner decision.
- Consumers now (2026-12-11, PR #7539): zero callers of both deprecated files — the mesh gateway (list/get), the A2A gateway (`report-asset`), and the chat-turn gateway read/generate through the one SupraDoc seam (`src/supra/supradoc/reportAssets.ts`), owner-scoped per the owner's option-(A) ruling; the live A2A dispatch is `src/a2a/reportAssetDispatch.ts` over that seam; ScreenerAgent's PDF fallback uses the one SupraDoc fetch directly; the seam owns the report-asset types. Both deprecated files keep their frozen bodies per gitops §22. The only remaining reference is the `src/server/exports.ts` re-export of the class from the deprecated file, so the `REPORT_ASSET_AGENT` binding still resolves; no instance is resolved, so nothing calls it and it calls nothing at runtime.
- Deletion condition: zero consumers (reached 2026-12-11, PR #7539) plus an owner decision plus a gate amendment; deletion is never part of a program slice. The binding removal is a separate sequenced decision.

## 2026-12-08 — #7390 deprecates `apiFetch` in place (slice 1)

- File: `src/client/apiFetch.ts` (function `apiFetch`; the module's helpers stay)
- Date: 2026-12-08
- Reason: Issue #7390 (sub of #6439), slice 1 (pattern slice). UI API calls move from the untyped `apiFetch` transport to `createPlatformApiClient` (`src/client/v2/apiClient.ts`, typed over the generated OpenAPI spec), one area slice at a time. `apiFetch` is deprecated in place per gitops §22 — `@deprecated` with successor, frozen, no new callers. The module itself is deleted only in the final #7390 slice, after its helpers (`csrfHeaders`, `withCsrfInit`, ...) are relocated to the typed-client module.
- Replacement: `createPlatformApiClient` (`src/client/v2/apiClient.ts`); the jobs-module twin `apiTyped` (`src/client/jobsApi.ts`) preserves the `ApiFailure` throw contract for migrated `api<T>` callers.
- Consumers at deprecation: 282 untyped call sites across 92 files (149 direct `apiFetch(`, 112 aliased `fetch(`, 21 `api<T>` wrapper calls in `src/client/jobsApi.ts`), per `tests/typed_client_migration_7390.test.ts`; plus direct `globalThis.fetch` callers outside the census. Slice 1 migrates 2 wrapper calls (opportunity-hunt run/report) and the `/api/me` direct-fetch call.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice (the final #7390 slice deletes the module once the helpers are relocated and the pin reads zero).

## 2026-12-03 — #7152 SupraDoc vocab + consolidation deprecations

- Vocabularies: the legacy generate-job kind names
  (`GENERATE_REPORT_KINDS` — `analysis`, `screener-report`,
  `src/services/generateJobs.ts`) map onto the one SupraDoc
  registry type `screener` (compatibility mapping
  `LEGACY_GENERATE_KIND_TO_SUPRADOC_TYPE` /
  `mapLegacyGenerateReportKindToSupraDocType`, marked
  `@deprecated`, successor `src/supra/supradoc/registry.ts`).
  Grounds, verified in code 2026-12-03: `analysis` is the
  family-agnostic analyzed-dataset report (the default kind for
  every generate job `buildGenerateJobRegistry` builds, one per
  analyze job, and analyze jobs carry no family field); the only
  production caller of `runGenerateJob` is the `generate.apply`
  step, and the only family executing these jobs is the stock
  screener family (the stockscr spec overrides the kind to
  `screener-report`; the goal stock leg inherits the override;
  the J1 definitions / MCP gateway run the defaults). No options,
  research, hunt, discovery, or goal-screen family runs
  `runGenerateJob`. `ReportAssetKind` is extended in place to
  the six registry types (screener, options, research,
  opportunity-hunt, goal-screen, discovery) in
  `src/services/unifiedReportPipeline.ts`; `GENERATE_FORMATS`
  (5) stays the renderable subset of the registry's seven
  formats (`ux` = serve, `chat` = id + summary + link, both
  registry-only, never document renders) and
  `OPTIONS_ARTIFACT_FORMATS` stays the options scope subset —
  neither is a second vocabulary. `screener-report` →
  `screener` is the same mapping; `analysis` retires as a kind
  name. Residual shape note: the `analysis` document omits the
  Opportunities section the screener-report document carries —
  whether that survives inside the engine's screener content
  renderer is the engine slice's call, not decided here.
- Date: 2026-12-03
- Reason: Issue #7152 (SupraDoc build, sub-issue of #5109).
  One name per type and format everywhere after this PR.
- Replacement: `src/supra/supradoc/registry.ts`
  (`SUPRADOC_REPORT_TYPES`, `SUPRADOC_FORMATS`).
- Consumers at deprecation: the legacy kind names stay valid
  in `validateGenerateReportKinds` until the callers migrate
  (the stockscr spec's `reports: ["screener-report"]`, the
  `GENERATE_JOB_<ID>_REPORTS` env knob, the J1 pipeline
  definitions). The mapping is the bridge, not a second
  vocabulary.
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Function: `storeReportStage`
  (`src/services/unifiedReportPipeline.ts`, the C4 canonical
  mas_reports write) → retired in place, marked `@deprecated`.
- Date: 2026-12-03
- Reason: Issue #7152. The seam is a thin wrapper over the one
  writer through the ORM facade
  (`ormFacade.storeCanonicalReport` → `storeReportAtGeneration`
  in D1), so the spelling is the duplicate, not the store.
- Replacement: the one SupraDoc writer
  (`src/supra/supradoc/writer.ts`, over
  `storeReportAtGeneration`).
- Consumers at deprecation: 3 live production callers —
  `src/services/scheduledTasks.ts` (discovery run canonical
  row), `src/services/recommendationBundle.ts`
  (`persistBundleReport`), and the retired DO opportunity-hunt
  handler `src/server/routes/handlers/opportunityHunt.ts`
  (frozen fallback per the #6731 entry). Their migration is a
  coordinator follow-up (files outside this slice).
- Update (consolidation follow-through, 2026-12-03, #7152):
  2 of the 3 callers are migrated — `scheduledTasks.ts` (the
  discovery row now calls `storeReportAtGeneration` directly,
  same store through the same writer, `if (this.orm)` guard
  kept) and `recommendationBundle.ts` (`persistBundleReport`
  now calls the ORM's `storeCanonicalReport` directly — the
  seam's own body, minus the wrapper — with a new optional
  `env` threaded through to the facade; the ORM stays the
  injected store handle, proven by the bundle route test's
  double, and the writer is the same one underneath). The
  third caller is NOT migrated: the opportunity-hunt handler
  is `@deprecated` per #6731 (frozen: no new features, no
  behavior changes) and its `storeReportStage` call sits in
  that frozen fallback — left in place, recorded here. The
  function itself stays, marked `@deprecated` as above.
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Function: `storeReportAtGenerationWithR2`
  (`src/services/scheduledReports.ts`) → the R2-body variant
  of the one writer, identified for deprecation in this slice.
- Date: 2026-12-03
- Reason: Issue #7152. Both spellings delegate to the same
  function (`storeReportAtGenerationD1(env, input, false|true)`
  — the boolean is only "put the body to R2 first"), and the
  SupraDoc writer seam plus the `publishDocument` r2-body
  target subsume the variant. The `@deprecated` marker itself
  belongs in `scheduledReports.ts` (outside this slice's
  files) and is a coordinator follow-up; no marker was placed
  by this slice.
- Replacement: `storeReportAtGeneration` via the one SupraDoc
  writer (`src/supra/supradoc/writer.ts`) + the `publishDocument`
  r2-body target.
- Consumers at deprecation: 7 live production call sites in 4
  files — `src/agents/orchestrator/reportDispatch.ts` (4
  sites), `src/api/huntHonoApp.ts`, `src/services/
  parentScreenReportStore.ts`, `src/services/
  workflowScreenDelivery.ts`. Their migration is a coordinator
  follow-up (files outside this slice).
- Update (consolidation follow-through, 2026-12-03, #7152):
  the `@deprecated` marker is now placed on the function
  (naming the one writer + the `publishDocument` r2-body
  target as successor), and 3 of the 7 call sites are
  migrated to `storeReportAtGeneration` (`huntHonoApp.ts`,
  `parentScreenReportStore.ts`, `workflowScreenDelivery.ts`).
  The migration changes where the body lives, not what it
  is: both spellings store the same ≤200k-char body (the
  shared cap truncates before either path), the row now
  carries it inline instead of an R2 pointer, and reads
  resolve both shapes. The 4 remaining sites are all in
  `src/agents/orchestrator/reportDispatch.ts` (outside this
  slice's files) — migration is a coordinator follow-up.
  The function itself stays, marked `@deprecated` as above.
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Name: the tenant-aware canonical leg re-export
  (`createTenantAwareCanonicalReportStore`, re-exported from
  `src/services/generateJobs.ts`) → retired in place, marked
  `@deprecated`.
- Date: 2026-12-03
- Reason: Issue #7152. The leg (#3940) writes through the
  Orchestrator DO gateway, and the one SupraDoc writer
  (`src/supra/supradoc/writer.ts`, over
  `storeReportAtGeneration` in D1) supersedes it. The marker
  on the leg module itself (`src/services/canonicalReportLeg.ts`)
  is a coordinator follow-up (file outside this slice).
- Replacement: the one SupraDoc writer
  (`src/supra/supradoc/writer.ts`).
- Consumers at deprecation: `src/agents/scheduledTasksPipeline.ts`
  and `src/workflows/jobPipelineWorkflow.ts` import the factory
  through this re-export path; `src/workflows/optionsCanonicalLeg.ts`
  imports it from the leg module directly. The generate service
  keeps working through the injected seam until the callers
  migrate.
- Update (consolidation follow-through, 2026-12-03, #7152):
  the `@deprecated` marker is now placed on the leg module
  itself (`src/services/canonicalReportLeg.ts` — module header
  plus `createTenantAwareCanonicalReportStore`), naming the
  one SupraDoc writer as successor. The consumers above are
  NOT migrated (their files are outside this slice) — the
  factory keeps working through the injected seam until they do.
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Surface: the ReportAssetAgent generate/store/fetch service
  (`generateAssetOutcome`, `generateAsset`, `getAsset`, and the
  module helpers `generatePdfAsset`,
  `generatePdfAssetOutcome`, `generatePdfAssetWithBytes` in
  `src/agents/report-asset-agent.ts`) → retired in place,
  marked `@deprecated`.
- Date: 2026-12-03
- Reason: Issue #7152. SupraDoc is deterministic machinery
  (zero DO dependency, owner rule 2026-11-29); generation moves
  to the engine (`generate.apply`), the store to the one
  writer, the fetch to the one R2-direct fetch. The agent class
  itself is NOT removed — it keeps reasoning only, and its
  retirement decision is #7153.
- Replacement: `src/supra/supradoc/engine.ts`
  (`generate.apply`) for generation, `src/supra/supradoc/
  writer.ts` for the store, `src/supra/supradoc/fetch.ts`
  for the fetch.
- Consumers at deprecation: the three module helpers have zero
  production callers outside this file (verified 2026-12-03 —
  the only other src mention is a comment in
  `src/agents/screener-agent.ts`); the methods keep serving the
  A2A gateway (`handleA2A`) frozen until #7153. `listAssets` is
  NOT deprecated here (a listing, not the generate/store/fetch
  surface).
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Function: `getPdfAsset` (`src/agents/report-asset-agent.ts`)
  → the second fetch path, consolidated in place onto the one
  R2-direct fetch (the DO delegation branch is removed, not
  just marked).
- Date: 2026-12-03
- Reason: Issue #7152. The helper read through the
  ReportAssetAgent DO (`ns.get ... agent.getAsset(key)`); it
  now reads R2 directly via `getReportPdf` with the R2-only
  meta shim, the design note's one-fetch mechanism. The
  SupraDoc fetch seam (`src/supra/supradoc/fetch.ts`, behind a
  SupraVia gateway) is the successor this helper will delegate to
  when it lands.
- Replacement: the one SupraDoc fetch
  (`src/supra/supradoc/fetch.ts`); the interim implementation
  is the R2-direct read in this helper.
- Consumers at deprecation: 5 call sites, all in
  `src/agents/screener-agent.ts` — unchanged (same signature;
  `userLogin` is kept for them but no longer read, R2 keys are
  not per-user namespaced). Known edge, stated plainly:
  pre-migration base64-only blobs in a DO instance's storage
  no longer resolve through this helper (reportBlobStore's own
  edge); the DO-owned `getAsset` above keeps serving them.
  Known test fallout: `tests/screener_options_pdf_pipeline.test.ts`
  pins the retired DO fetch with a mock agent (its "retrieves
  stored asset when binding is present" case) and needs a
  coordinator test update — the test file is outside this
  slice's files.
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Branch: the DO delegation branch in `generateReportStage`
  (`src/services/unifiedReportPipeline.ts`) → ALREADY REMOVED
  by #6935 S1 (verified in this slice, not removed here).
- Date: 2026-12-03 (finding recorded under #7152)
- Reason: the body read in this slice (lines 158–260) is
  already in-process (`generateReportPdf` + `putReportPdf`,
  `REPORTS_BUCKET` unbound refuses by name) with no DO branch
  left. This slice removes only what was stale around it: the
  `REPORT_ASSET_AGENT` field from the `generateReportStage` /
  `runReportPipeline` env types and the docstring claiming a
  legacy delegation for callers without residency storage.
  The binding itself (`REPORT_ASSET_AGENT` in `src/types.ts`,
  the A2A resolution, the agent class) stays — it serves the
  deprecated agent surface above until #7153.
- Replacement: the in-process stage (unchanged) + the SupraDoc
  engine (`generate.apply`).
- Consumers at deprecation: none — there was no branch left to
  consume.
- Deletion condition: not applicable (finding, not a
  deprecation).

- Function: `generateTabular` (`src/services/shardExecutors.ts`,
  private) → the hand-rolled tabular leg, retired in place,
  marked `@deprecated`.
- Date: 2026-12-03
- Reason: Issue #7152. The three tabular legs (screener
  strategy report, ResearchAgent workbook seam, options
  artifact formats) consolidate into the one tabular renderer.
  This function carries the screener + options legs (the
  `generateStockTabularBytes` / `generateOptionsXlsx` /
  `generateOptionsCsv` branches inside its `generate:`
  callback); the ResearchAgent workbook seam
  (`src/agents/research-agent.ts`) is the OODA slice's file.
- Replacement: the one SupraDoc tabular renderer
  (`src/supra/supradoc/tabular.ts`: csv-stringify/sync + OWASP
  formula-injection sanitization + @e965/xlsx).
- Consumers at deprecation: 1 call site —
  `executeShardJob` (generate xlsx/csv shards) in the same
  file. The call site stays on this function until the renderer
  lands: `src/supra/supradoc/tabular.ts` does not exist yet in
  this branch (only `pdfConformance.ts` has landed), and a
  rewire to a missing module would break the build. The
  function is removed only if no call site remains.
- Update (consolidation follow-through, 2026-12-03, #7152):
  REMOVED. The leg is inlined into `executeShardJob`'s
  generate xlsx/csv branch (same orchestration: dataset
  lookup, retry policy, `consumeTabularGenerate`, per-format
  failure rule at the caller — issue #2621 P0, options only);
  the branch's `generate:` callback calls the family
  generators, which now render through the one tabular
  renderer (`buildScreenerTable` / `buildOptionsTable` +
  `renderTabularCsv` / `renderTabularXlsx`). Verified by
  grep: zero definitions and zero calls of `generateTabular`
  remain in `src/` (the name survives only in comments in
  files outside this slice). The source pin in
  `tests/stage_tabular_consumer_2869.test.ts` now slices the
  inlined branch instead of the deleted helper.
- Deletion condition: zero consumers plus an owner decision
  plus a gate amendment; deletion is never part of a program
  slice.

- Bypass: the goal-screen bypass in `generateReportPdf`
  (`src/services/unifiedReportPipeline.ts`, the "goal-screen
  artifacts use their direct path" refusal) → retired by the
  goal-screen + discovery registration (#7152).
- Date: 2026-12-03
- Reason: Issue #7152. `goal-screen` and `discovery` are now
  explicit dispatch branches (goal-screen via
  `generateGoalScreenPdf`, discovery via
  `generateDiscoveryReportPdf`), registered through
  `registerGoalScreenContentRenderer`
  (`src/services/goalScreenReports.ts`) and
  `registerDiscoveryContentRenderer`
  (`src/trading/discoveryReportPdf.ts`). The #1731 unknown-type
  refusal still holds for genuinely unknown names — including
  the legacy `goal_screen` underscore spelling, pinned by
  `tests/report_generator_remainders_modes_1731.test.ts`.
- Replacement: the SupraDoc content registry
  (`src/supra/supradoc/registry.ts`, via the two registration
  helpers above).
- Consumers at deprecation: none relied on the refusal —
  goal-screen generation already ran through its direct path
  (`generateAndStoreGoalScreenArtifacts`, unchanged) and
  discovery through `generateAndStoreDiscoveryReport`.
- Deletion condition: not applicable (bypass removal, not a
  deprecation).

- Consolidation (not a deprecation): the family tabular
  generators now render through the one SupraDoc tabular
  renderer (engine slice open item 4, closed here).
- Date: 2026-12-03 (consolidation follow-through, #7152)
- Reason: Issue #7152. `generateScreenerCsv`,
  `generateOptionsCsv`, `generateGoalScreenCsv`,
  `generateOptionsXlsx`, `generateGoalScreenXlsx` and
  `generateStockTabularBytes` kept their own escaping /
  workbook construction; they now build a `TabularTable`
  (`buildScreenerTable`, `buildOptionsTable`,
  `buildGoalScreenTable`) and render it through
  `renderTabularCsv` / `renderTabularXlsx`
  (`src/supra/supradoc/tabular.ts`: csv-stringify/sync +
  OWASP sanitization + @e965/xlsx). Exported names and
  signatures are unchanged; callers are untouched.
- Equivalence (verified by the affected suites, not assumed):
  CSV text is byte-identical except the renderer's quoting
  and the intentional OWASP `'` prefix on formula-like
  string cells (two tests updated with grounds:
  `tests/sharded_jobs_p1355.test.ts` theta `'-0.012`,
  `tests/generate_screener_report_5825.test.ts` score
  `"'-20"`); XLSX cell values are identical per sheet
  (workbooks parsed back and compared — bytes are not
  deterministic), with the multi-sheet workbooks keeping
  every tab in order (the renderer writes one sheet, so its
  bytes are read back and the remaining tabs appended).
  Known formatting-only differences, stated plainly: the
  renderer sets no `!cols` widths on the tabular sheet; the
  screener XLSX at 0 records is headers-only where the old
  `json_to_sheet([])` wrote an empty sheet (a quirk no test
  pins, matching the #1346 CSV acceptance and the
  goal-screen XLSX pin). `generateScreenerXlsx` itself
  (persistRun leg, `src/trading/screenerReportXlsx.ts`,
  outside this slice) is NOT rewired — its row mapping is
  mirrored in `buildScreenerTable` and must change with it;
  unifying that leg is a coordinator follow-up.
- Replacement: `src/supra/supradoc/tabular.ts`.
- Consumers: all existing callers, unchanged (same names,
  same signatures, same bytes modulo the above).

## 2026-12-01 — #7012 retires the options shard-executor path (planner gate + row-handler refusal)

- Function: the old `shard.execute` executor path for options chains → retired; the chain advance no longer rides the `mas_async_jobs` completion hook.
- Date: 2026-12-01
- Reason: Issue #7012 (sub-issue of #3957). The options chain runs as engine units on the `options-chain:<chainId>` job since #4780; the #4780 entry's reservation ("The chain advance still rides the mas_async_jobs completion hook for in-flight chains") is now discharged. `planShardAdvance` (`src/services/shardJobs.ts`) returns no specs for an options chain, and the `shard.execute` row handler (`src/agents/orchestrator/asyncJobs.ts`) refuses options shard rows by name (`options_shard_retired`), so no `shard.execute` row is minted or executed on the options-chain path. Stock sharded chains keep the planner and handler, unchanged.
- Replacement: `startOptionsChainWorkflow` + `buildOptionsChainJobDefinition`, the engine's `planStageFanout` over the feed node's per-symbol units.
- Consumers at deprecation: no live callers remain — no new options chain starts on the old rails since #4780. A legacy options row (pre-#4780 chain, or a retried stuck row) fails loudly with the named refusal instead of executing its scan; re-dispatch goes through `startOptionsChainWorkflow`.
- Kept, never deleted: `executeShardJob`'s options feed branch (`src/services/shardExecutors.ts`) and the chain-stage bridge helpers (`chainStageUnits`' options case, `chainStageCheckpoint`, `chainStageNext`, `chainStageResumeUnits`) stay in place — the bridge helpers still project options rows for the tests, and the executor branch is shared code the stock path owns. The planner's three options blocks were removed in this slice, not kept: the #7012 gate narrows `screenType` past `"options"`, so tsc (TS2367) proves them unreachable — removing compiler-proven dead code inside the retired path, not a capability deletion. Their behavior lives on in the engine chain's steps (per-symbol failed outcomes in the feed step, per-format failed outcomes in generate/store, #4780 P04/P05). Further removal (the executor branch, the bridge helpers) is #3957's follow-up, never part of this slice. Deletion condition: zero consumers plus an owner decision plus a gate amendment.

## 2026-12-01 — #5828 retires runSharded + createScreenerStepRegistry by rename

- Name: `runSharded` → `runShardedRetired5828` (`ScreenerAgent`, `src/agents/screener-agent.ts`)
- Name: `createScreenerStepRegistry` → `createScreenerStepRegistryRetired5828` (`src/supra/supraflo/adapters/screenerPipelineJobs.ts`)
- Date: 2026-12-01
- Reason: Issue #5828 ([One engine] #4437 slice 7, sub-issue of #4437). Both names are dead code with zero live callers (verified from code on main `17758adcb`): `runSharded` (issue #270) fanned "ALL" out into per-universe `runScreen` calls on the agent; `createScreenerStepRegistry` was a 3-line wrapper over the generic registry. Per owner direction (2026-12-01) they are retired by rename, not deleted (gitops §22); the code stays in place and working. PARTIAL #5828: the screener.* steps, `buildScreenerJobDefinition`, `ensureScreenerJob`, and `screenLive` stay live — their deletion is blocked on #4437's generic redefinition, which has not happened.
- Replacement: `runSharded` — sharding is a run property, not a method: the engine branches on `mode.shape === "sharded"` (`src/services/jobPipelineEngine.ts:2283`, refusing with no shard keys at `:2286`); the screener seam assigns the shape from the shard count (`src/supra/supraflo/adapters/screenerPipelineJobs.ts:2043`); "ALL" fans out via `shardsForUniverse` (`src/workflows/screenExecutionBroker.ts:75`); screens dispatch through `ensureScreenerJob` (`src/workflows/screenDispatch.ts:320`) onto `JobPipelineWorkflow`. Known behavior difference: quota is charged once per shard now, where the old method charged once per universe (configurable granularity is #5747). `createScreenerStepRegistry` — `registerScreenerSteps(createBuiltinStepRegistry(), deps)`, the generic builtin step registry (`createBuiltinStepRegistry`, `src/services/jobPipelineSteps.ts:146`); production hosts already call `registerScreenerSteps` on their own registry (`src/supra/supraflo/adapters/enrichPipelineJobs.ts:617`).
- Consumers at deprecation: `runShardedRetired5828` — none in live code; five route test files keep a throwing fake under the retired name as a tripwire (`tests/market_data_research_routes_extraction.test.ts`, `tests/paid_screen_stock_routes_2373.test.ts`, `tests/screener_workflow_routes.test.ts`, `tests/screening_schema_parity.test.ts`, `tests/stock_entry_routing_4278.test.ts`). `createScreenerStepRegistryRetired5828` — no production callers; five test files keep calling the retired name (`tests/goal_composition_nodes_6072.test.ts`, `tests/screener_cutover_4192.test.ts`, `tests/screener_deliver_generic_5826.test.ts`, `tests/screener_goal_definition_5873.test.ts`, `tests/screener_substrate_4190.test.ts`).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-01 — #6799 retires the index-refresh goals, the J6 discrete wrapper, and the standalone nasdaq100 universe job

- File: `config/builtin-scheduled-goals.json` (the `index-refresh-wikipedia` and `index-refresh-holdings` entries removed; the goal tick branches in `src/agents/scheduled-agent.ts` removed with them); `src/services/discreteJobExecutors.ts` (`executeIndexRefreshJob` marked `@deprecated` in place, removed from `DISCRETE_JOB_IDS` and `DISCRETE_JOB_EXECUTORS`); `src/services/feedPipelineJobs.ts` (the standalone nasdaq100 universe job removed from `FEED_PIPELINE_CATALOG`; `buildNasdaqUniverseJobDefinition` and `NASDAQ100_UNIVERSE_JOB_ID` marked `@deprecated` in place).
- Date: 2026-12-01
- Reason: Issue #6799 (SupraFlo R2 parity, B item 5). The index-list refresh is the parameterized feed job's universe-hydration step and its scheduled universe jobs — one feed job, no goals, no discrete wrapper, no standalone job. The two goal entries are retired through the #6503 tombstone mechanism (migration 0103); the stored nasdaq100 definition is redefined once with its schedule disabled by `ensureFeedPipelineJobs`, because `registerSchedules` enumerates stored definitions.
- Replacement: the group universe jobs (`wikipedia-universe` weekly, `holdings-universe` daily, `listings-universe` weekly) on the `feed.universe` step in `JobPipelineWorkflow`, fired by the pipeline tick; the hydration step for cold stores.
- Consumers at deprecation: zero live callers — the wikipedia goal tick was the discrete wrapper's only live caller and the goal is retired with it; the nasdaq100 definition's only firing path was its stored schedule, disabled by the ensure path. Legacy unit tests only.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-29 — #6836 retires the bespoke screener workflow host

- File: `src/workflows/screenerWorkflow.ts` (marked DEPRECATED in place; the workflow class export removed from `src/server.ts` and `src/server/exports.ts`; the workflow binding removed from `wrangler.jsonc` and `src/types.ts`). Renamed to `src/workflows/screenerWorkflow.deprecated.ts` 2026-12-03 (#7131) so the retirement is visible in the tree; the DO `runScreen` path is likewise deprecated (see `ScreenerAgent.runScreen`'s `@deprecated` note) — the one engine seam (`runStockScreenViaEngine`) gates through the D1 quota port and reads back from the D1 canonical rows, never the DO agent.
- Date: 2026-11-29
- Reason: Issue #6836 (host/spec convergence). Screens dispatch through JobPipelineWorkflow: the dispatch seam defines the per-run job in D1, persists the command as a D1 artifact, and starts the generic host with an ids-only payload; the generic flow tail announces, collates, and records the parent row. One host, one spec — the bespoke host is retired, and its binding-schedule branch is retained-by-removal (it only cheap-skipped binding-owned schedules, none migrated; #4112 already removed the wrangler schedule).
- Replacement: `src/workflows/screenDispatch.ts` (dispatch) + `src/workflows/jobPipelineWorkflowFlow.ts` (generic host tail) on `JobPipelineWorkflow`.
- Consumers at deprecation: zero — every screen start (manual, scheduled, goal, paid, saga-observed) routes through the workflow port onto the generic host.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-29 — #6775 retires OptionsScannerMCP DO binding & export

- File: `src/mcps/scanner/cloudflareWalletsScanner.ts` (marked `@deprecated` in place; `OptionsScannerMCP` export removed from `src/server.ts` and `src/server/exports.ts`; `OPTIONS_SCANNER_MCP` binding removed and `deleted_classes: ["OptionsScannerMCP"]` added in Wrangler migration `v16`).
- Date: 2026-11-29
- Reason: Issue #6775 (sub-issue 8 of #6765). All MCP servers, endpoints, state, and settings are extracted out of Durable Objects onto stateless Workers + D1 (`AGENT_DB`). `SessionStore` DO (`SESSION_STORE`) remains untouched as general platform session/IAAA/credential storage (zero historical data migration).
- Replacement: `src/mcps/scanner/workerScannerHandler.ts` + `D1McpStore` (`agent_mcp_jobs`, `agent_mcp_settings`).
- Consumers at deprecation: zero production callers (`src/server/routes/platform.ts` routes `/mcp/scanner` to `handleWorkerScannerMcpRequest`); legacy unit tests only.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-29 — #6771 retires DO-resident MCP loopback and RemoteMcpClient in DOs

- File: `src/agents/orchestrator/meshMcpClient.ts` (marked `@deprecated` in place), plus removal of `this.mcp` (`waitForMcpConnections`, `ensureMeshMcpDiscovery`), DO `/mcp` route handling in `src/agents/routes/mcpChatNlq.ts`, and `RemoteMcpClient` fallback in `src/agents/aiSearchPaths.ts`.
- Date: 2026-11-29
- Reason: Issue #6771 (sub-issue 4 of #6765). Durable Objects must hold zero MCP servers, zero MCP endpoints, zero `cf_agents_mcp_servers` client state, and zero `src/mcps/` dependencies. Chat-turn `tool_openaimp_<name>` catalog tools execute in-process via `PlatformCommandRegistry` without `this.mcp` or `/mcp` loopback.
- Replacement: `src/services/platformTurnTools.ts` (`createPlatformCatalogTurnTools`, `chatNlqTurnGate`, `computeStockCopilotMcpActivation`) + Worker-hosted `/mcp` & `/api/mcp` (`src/mcps/openaimp/workerHandler.ts`, #6770).
- Consumers at deprecation: zero production callers (`OrchestratorAgent` and `AiSearchAgent` migrated in #6771); legacy compatibility tests only.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-29 — #6731 retires the DO hunt routes + DO canonical write in place

- File: `src/agents/routes/opportunityHunt.ts` — the route dispatch (`handleOpportunityHuntRoutes`, marked `@deprecated` in place) and its DO canonical write (the `storeReportStage` call in the report branch, writing the DO mas_reports row).
- Date: 2026-11-29
- Reason: Issue #6731 (sub-issue of #6273). The hunt's API moves out of the OrchestratorAgent DO into the Worker Hono app (`src/api/huntHonoApp.ts`): DO is agent-only, every API endpoint lives outside it. The Worker claims the hunt paths before the /api/* fallthrough, so the DO handler no longer receives Worker traffic; the report canonical row moves to D1 (agent_reports) via the shared D1 writer (`storeReportAtGenerationWithR2`).
- Replacement: `src/api/huntHonoApp.ts` (POST /api/opportunity-hunt/run, POST /api/opportunity-hunt/report, GET /api/opportunity-hunt/report.pdf) + the `opportunity-hunt` job definition (`src/supra/supraflo/core/jobDefinitionCatalog.ts`).
- Consumers at deprecation: the Worker no longer forwards hunt paths here. The file's loader helpers (`loadHuntHoldings`, `loadHuntCloses`) are NOT retired — they stay the interim shared loader home for the Worker route until slice 3 (#6733) consolidates them with the scheduled handler. The DO handler stays as the frozen fallback for direct DO calls; the thin-router inventory still pins its delegation in `routeRequest.ts`.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-26 — #6101 deprecates the run-ledger projector, DO adapters, seed, and sweep in place (gate (i))

- Files (9 src + 2 test, all frozen stubs — no implementation, no callers, no exports):
  - `src/data/runLedgerProjection.ts` — the shared projector (#4116, #6099)
  - `src/services/runLedgerProjectionHooks.ts` — the best-effort projection hooks
  - `src/services/runLedgerProjectionPosting.ts` — the ORM carrier post
  - `src/services/projectionCarriers.ts` — the tenant carrier-config read
  - `src/workflows/runLedgerQueueTransport.ts` — the queue carrier
  - `src/data/doSqliteJobRunRecordAdapter.ts` — the DO run-record adapter
  - `src/data/doSqliteJobStageEventAdapter.ts` — the DO stage-event adapter
  - `src/agents/orchestrator/runLedgerReconcile.ts` — the sweep + its route
  - `src/agents/orchestrator/canonicalReportSeed.ts` — the canonical-report seeder
  - `tests/run_ledger_projection_4116.test.ts` — skipped placeholders (titles preserved)
  - `tests/options_run_recorder_two_ledgers_4069.test.ts` — skipped placeholders (titles preserved)
- Date: 2026-11-26
- Reason: Issue #6101 consolidates the run-ledger family into D1: every writer goes to D1 directly, so the projector, the twin mechanism, the sweep, the DO adapters, and the seed have no writers left. The slice's design deleted these files, but Policy Gate (i) forbids deletion; the owner ruled (2026-11-26, #6101 comment 7205042294) to rework to deprecate-in-place instead of exempting the gate. The files return as frozen stubs; the actual deletion follows in a follow-up. (The canonical §22 form is the `.deprecated.ts` rename; the in-place form is used here because a rename cannot satisfy gate (i) for these files — stub content shares under 20% with the deleted implementations, so git would not pair them as renames and the deletions would still fail the gate.)
- Replacement: run-ledger writes — `src/data/createJobRunRecordPorts.ts` (`recordLedgerRunD1`), on `src/data/d1JobRunRecordAdapter.ts` (`D1JobRunRecordStore`); stage events — `src/data/d1JobStageEventAdapter.ts` (`createD1JobStageEventStore`); reports — `src/data/d1AuditReportAdapter.ts` (`recordReport`); the seed route answers 410 Gone (`reports-seed-retired-6101`).
- Consumers at deprecation: none in live code — every importer was re-pointed at the D1 writers in #6101 steps 2–9; the two test files are skipped placeholders with no live assertions.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice. The frozen DO tables themselves drop in #6627.

## 2026-11-25 — #6040 retires the Copilot research gateway (one dispatch)

- File: `src/agents/orchestrator/meshResearchGateway.ts` → `src/agents/orchestrator/meshResearchGateway.deprecated.ts`
- Date: 2026-11-25
- Reason: Issue #6040 (sub of #5973). The gateway was the #5123 Copilot path for `research:<runId>`, but no production module imported it and its deterministic `execute` returned a literal `{mode: "deterministic"}` — a dispatched run that ran nothing, so the audit trail reported a run that never happened. The Copilot surface is the `run_research_job` MCP command, which now dispatches through `dispatchResearchEngineRun` with a real six-stage target; keeping a second gateway beside it would leave two dispatch paths for one event, one of them hollow.
- Replacement: `dispatchResearchEngineRun` (`src/workflows/researchScreenEngine.ts`) with a `ResearchDispatchTarget`, driven by the `run_research_job` command (`src/mcps/openaimp/researchJobCommands.ts`); per-stage control is `executeResearchStageControl` over `(runId, stageId)`.
- Consumers at deprecation: none in live code — the only importers were three tests (`tests/research_agentic_5123.test.ts`, `tests/research_gateway_mcp_durable_5286.test.ts`, `tests/research_real_deps_5287.test.ts`), repointed to the deprecated path in the same slice and still running.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice. The HITL #277 deliver gate (`evaluateResearchDeliverHitlGate`) stays frozen here until a production deliver-stage gate supersedes it.

## 2026-11-22 — #6165 retires the second grant surface (one admin-creation path)

- Routes: `POST /api/iaaa/role-grants/grant` and `POST /api/iaaa/role-grants/revoke` (`src/server/routes/auth.ts`)
- Date: 2026-11-22
- Reason: Issue #6165 (sub of #945). Creating an admin existed in two grant surfaces: the Members-tab grant (`POST /api/iaaa/membership/grant`) and the Role grants section (`POST /api/iaaa/role-grants/grant`). Both mint through the same `grantMembership` seam, so the second surface was pure duplication. The Members tab is the one grant surface; the Role grants section keeps only its read-only admin-role list and points at the Members tab.
- Replacement: `POST /api/iaaa/membership/grant` (grant) and the Members-tab revoke/edit (revoke). Client `grantRoleGrant` / `revokeRoleGrant` (`src/client/roleGrantsApi.ts`) are `@deprecated` and frozen.
- Consumers at deprecation: `RoleGrantsPanel` no longer calls either function; `tests/iaaa_role_grants_2688.test.ts` still exercises the routes as deprecated aliases (behavior unchanged).

## 2026-11-22 — #6074 retires runGoalScreenOnEngine by deprecation

- Name: `runGoalScreenOnEngine` (`ScreenerAgent`, `src/agents/screener-agent.ts`)
- Date: 2026-11-22
- Reason: Issue #6074 ([One engine] #4437 slice 6d-c, sub-issue of #5886) re-points the goal step's default runner off the legacy dispatch: the `screener.goal` step now runs the 6d-a goal composition itself (`runGoalScreenComposition` in `src/supra/supraflo/adapters/screenerPipelineJobs.ts`), and the goal options leg runs the options-pipeline nodes in-process (`runGoalOptionsLegOnEngineNodes`) instead of the `optionsWorkflow` dep call. The method is retired, not deleted, per gitops §22 — like `runGoalScreen`, which stays as the registry-leg implementation.
- Replacement: `runGoalScreenComposition` (`src/supra/supraflo/adapters/screenerPipelineJobs.ts`) — the eight `goal.*` steps threaded in-process on the captured registry; old stored definitions (single `screener.goal` step) run the composition through it.
- Consumers at deprecation: none in live code — `screenGoalStage`'s default branch was the only caller and now defaults to the composition; the method stays public and pinned by the 6072/4192/6074 suites.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-22 — #6180 deprecates the store-operator legacy-list reads

- Name: the store-operator legacy-list fallback reads — the `COMMERCIAL_STORE_OPERATORS` env list plus the AGENT_DB store operators list, read via `listEffectiveOperatorLogins` / `parseEnvOperators` (`src/data/createStoreOperatorsPorts.ts`)
- Date: 2026-11-22
- Reason: Issue #6180 brings store-operator under IAAA as a tenant-scoped `store-operator` role binding. The env list + store list were a second, login-keyed, unrevocable, unaudited admin gate (capability map §7.2, "Two admin gates"); they are now a deprecated fallback only, kept so no operator loses access during the migration. An unresolvable login keeps access through the fallback until it signs in and the migration mints its membership.
- Replacement: tenant-scoped store-operator memberships — one gate helper `src/security/storeOperatorGate.ts`, migration `src/security/storeOperatorMigration.ts`, `/operators/add` + `/operators/remove` minting/revoking memberships through the grant route's machinery.
- Consumers at deprecation: the six gate sites (`src/agents/routes/dataLifecycle.ts`, `dlq.ts`, `platformChannels.ts`, `platformTenants.ts`, `agenticPayments.ts`), the `/operators` list (env/store rows), and `src/client/StoreOperatorsPanel.tsx` (env/store rows + Expires column).
- Deletion condition: follow-up #6185 (OPEN) — zero consumers of the fallback reads plus live verification that every effective operator holds a store-operator membership, plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-20 — #5915 supersedes the research cutover flag

- Name: `research_engine_cutover` (feature flag key)
- Superseded by: `research_engine_direct_rollback` — same capability, inverted meaning and an explicit name
- Date: 2026-11-20
- Reason: Issue #5915. While the cutover flag could be turned off, the nightly research job took the direct path, which maps every stage to `completed` without running an engine stage and therefore has no retry/pause/cancel. The engine is now the default and the only supported path; the direct branch is reachable solely through the explicitly named emergency flag, so ordinary configuration cannot produce `direct_rollback`. `research_engine_cutover` is no longer read.

## 2026-11-18 — #4253 retires the red probe by rename

- File: `tests/scheduled_goals_removal_red_4253.test.ts` → `tests/scheduled_goals_removal_red_4253.deprecated.ts`
- Date: 2026-11-18
- Reason: Issue #4253's temporary red probe proved the durable-removal bug on pre-#4253 code (a removed built-in goal was re-seeded when the goals list emptied); its red was observed before the fix landed. Per gitops §22 the file is retired by rename, never deleted. Its pins live on, rebuilt for current main's nine goals, in `tests/scheduled_goals_config_4253.test.ts` (4253-P02, 4253-P03).
- Replacement: `tests/scheduled_goals_config_4253.test.ts`.
- Consumers at deprecation: none — the file was a standalone probe, imported by nothing.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames styles.css to styles.deprecated.css (#5178)

- File: `src/client/styles.css` → `src/client/styles.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): the shared sheet is renamed in place, its sole importer (`src/client/main.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 1,296 selectors, 456 with live users in 68 files (heaviest: `BrokerDynamicMenu.tsx`, `landing.ts`, `ScannerPanel.tsx`, `StrategyDiscoveryPanel.tsx`, `ETradeTradingHub.tsx`, `Chat.tsx`, plus ~20 test files asserting on classes).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 68 files use its live selectors (see Reason).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames options/strategyDiscovery.css to strategyDiscovery.deprecated.css (#5178)

- File: `src/client/options/strategyDiscovery.css` → `src/client/options/strategyDiscovery.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its 5 importers updated to the new path, and a deprecation header added. Rules unchanged. 477 selectors, 357 with live users in 23 files (`StrategyDiscoveryPanel`, `OptionsResearchPanel`, `RiskAnalysisModal`, `LlmStrategyEvalModal`, `OptionsDataDownloadDropdown`, `StrategyLibraryModal`, `FlowFiltersSidebar`, `ScannerPanel`, `PortfolioPanel`, `ScheduledOptionsManager`, `RawContractsScreener`, `StockSearchBar`, `MarketTickerTape`, `BrokerDynamicMenu`, `landing.ts`, `Field.tsx`, `AgentChatTabContent`, `OptionsStrategyCard`, `McpApiExplorer`, `StrategyReviewPanel`, `PortfolioRiskPanel`, `WorkflowRunsPanel`).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 23 files use its live selectors (see Reason).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames workflowsHub.css to workflowsHub.deprecated.css (#5178)

- File: `src/client/workflowsHub.css` → `src/client/workflowsHub.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/WorkflowsHub.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 113 selectors, 8 with live users in 6 files (`BrokerDynamicMenu`, `MarkdownContent`, `StockSearchBar`, `landing.ts`, `StrategyDiscoveryPanel`, `LiveResultPreview`); 105 selectors with no static use (WorkflowsHub migrated in S-U3).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 6 files use its live selectors (see Reason).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames accountPanels.css to accountPanels.deprecated.css (#5178)

- File: `src/client/accountPanels.css` → `src/client/accountPanels.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/AccountPanels.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 14 selectors, all 14 with live users in 1 file.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `AccountPanels.tsx` uses all 14 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames agenticWalletPanel.css to agenticWalletPanel.deprecated.css (#5178)

- File: `src/client/agenticWalletPanel.css` → `src/client/agenticWalletPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/AgenticWalletPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 27 selectors, 26 with live users in 2 files (`AgenticWalletPanel.tsx` + its test); 1 unused (`simulated`).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `AgenticWalletPanel.tsx` (+ its test) use 26 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-22 — #6164 retires the four IAAA deprecated sheets (zero consumers)

- Files: `src/client/iaaaAdminPanel.deprecated.css`, `src/client/loggedInUsersPanel.deprecated.css`, `src/client/roleGrantsPanel.deprecated.css`, `src/client/serviceTokensPanel.deprecated.css`
- Date: 2026-11-22
- Reason: Issue #6164 (sub of #945) migrated all 7 consumers to the ui primitives only (Stack/Flex/Card/Notice + `ui-meta`/`ui-mono`/`ui-danger`, the ApiKeysPanel pattern) and removed all 4 imports. No file imports any of the four sheets anymore; zero consumers. The sheets stay on disk — deletion still needs an owner decision plus a gate amendment (gitops §22); deletion is never part of a program slice.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers now: none.
- Deletion condition: zero consumers (met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames iaaaAdminPanel.css to iaaaAdminPanel.deprecated.css (#5178)

- File: `src/client/iaaaAdminPanel.css` → `src/client/iaaaAdminPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/IaaaAdminPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 8 selectors, 3 with live users in 3 files — `ServiceUserSection.tsx`, `AdminQueueWipePanel.tsx`, `PolicyProposalsPanel.tsx` — NOT the importer (`IaaaAdminPanel.tsx` uses 0 of its 8 selectors); 5 unused.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `ServiceUserSection.tsx`, `AdminQueueWipePanel.tsx`, `PolicyProposalsPanel.tsx` use 3 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames loggedInUsersPanel.css to loggedInUsersPanel.deprecated.css (#5178)

- File: `src/client/loggedInUsersPanel.css` → `src/client/loggedInUsersPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/LoggedInUsersPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 19 selectors, all 19 with live users in 2 files (`LoggedInUsersPanel.tsx`, `BootstrapProposalsPanel.tsx`).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `LoggedInUsersPanel.tsx` + `BootstrapProposalsPanel.tsx` use all 19 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames roleGrantsPanel.css to roleGrantsPanel.deprecated.css (#5178)

- File: `src/client/roleGrantsPanel.css` → `src/client/roleGrantsPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/RoleGrantsPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 17 selectors, all 17 with live users in 1 file.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `RoleGrantsPanel.tsx` uses all 17 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames serviceTokensPanel.css to serviceTokensPanel.deprecated.css (#5178)

- File: `src/client/serviceTokensPanel.css` → `src/client/serviceTokensPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/ServiceTokensPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 27 selectors, all 27 with live users in 1 file.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `ServiceTokensPanel.tsx` uses all 27 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames reports.css to reports.deprecated.css (#5178)

- File: `src/client/reports.css` → `src/client/reports.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its 2 importers (`src/client/ReportsPanel.tsx`, `src/client/SchedulesPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 52 selectors, 32 with live users in 18 files (shared sheet: research tabs, `BrokerDynamicMenu`, `StrategyDiscoveryPanel`, `ScheduleFormModal`, `NotificationFields`, `DiscoveryFormSections`, `Field.tsx`, `landing.ts`, `McpApiExplorer`, `PendingReviewQueue`, `SetupCatalogPanel`, `StrategyReviewPanel`, `PortfolioRiskPanel`, `AgentChatTabContent`, `ResearchIdeasBrowser`, `ResearchRunDetail`, `ResearchTrackRecord`, `StockSearchBar`, `OptionsDataDownloadDropdown`). `schedules-toolbar` stays live here.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 18 files use its live selectors (see Reason).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames scannerPanel.css to scannerPanel.deprecated.css (#5178)

- File: `src/client/scannerPanel.css` → `src/client/scannerPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/ScannerPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 67 selectors, 7 with live users in 7 files (`ScannerPanel`, `AccountPanels`, `BrokerDynamicMenu`, `StockCopilotPanel`, `StockSearchBar`, `Checkbox.tsx`, `landing.ts`); 60 selectors with no static use (ScannerPanel migrated in S-U2).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 7 files use its live selectors (see Reason).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames portfolioRiskPanel.css to portfolioRiskPanel.deprecated.css (#5178)

- File: `src/client/portfolioRiskPanel.css` → `src/client/portfolioRiskPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/PortfolioRiskPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 35 selectors, 27 with live users in 1 file; 8 unused (`prp-badge-*`, `prp-binding`, `prp-table`).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `PortfolioRiskPanel.tsx` uses 27 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames stockCopilotPanel.css to stockCopilotPanel.deprecated.css (#5178)

- File: `src/client/stockCopilotPanel.css` → `src/client/stockCopilotPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its sole importer (`src/client/StockCopilotPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 12 selectors, all 12 with live users in 3 files (`StockCopilotPanel.tsx`, `StockCopilotVoiceControl.tsx` + its test).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: `StockCopilotPanel.tsx` + `StockCopilotVoiceControl.tsx` use all 12 selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames optionsResearch.css to optionsResearch.deprecated.css (#5178)

- File: `src/client/optionsResearch.css` → `src/client/optionsResearch.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its 2 importers (`src/client/ScreenersHub.tsx`, `src/client/StockHub.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 95 selectors, 8 with live users in 12 files; 87 unused. This copy differs from `src/client/options/optionsResearch.css` (158 changed lines, different tail block) — the pair is NOT unified in this slice (separate migration; importer sets differ).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 12 files use its 8 live selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames options/optionsResearch.css to options/optionsResearch.deprecated.css (#5178)

- File: `src/client/options/optionsResearch.css` → `src/client/options/optionsResearch.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) deprecates the bespoke CSS files per gitops §22 (rename form): renamed in place, its 2 importers (`src/client/options/LlmOptionsIdeasPanel.tsx`, `src/client/options/OptionsResearchPanel.tsx`) updated to the new path, and a deprecation header added. Rules unchanged. 101 selectors, 20 with live users in 10 files; 81 unused. This copy differs from `src/client/optionsResearch.css` (158 changed lines, different tail block) — the pair is NOT unified in this slice (separate migration; importer sets differ).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: 10 files use its 20 live selectors.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames workflowRuns.css to workflowRuns.deprecated.css (#5178)

- File: `src/client/workflowRuns.css` → `src/client/workflowRuns.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) renames the already-retired sheet per gitops §22 (rename form): it was retired in place by S-U4 (#4820) with a deprecation header and no rules; this slice renames the file so the name itself says it can be deleted, keeping the header text (first line changed to the rename note). No importers, no rules, no freeze entries.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames agentsPanel.css to agentsPanel.deprecated.css (#5178)

- File: `src/client/agentsPanel.css` → `src/client/agentsPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) renames the already-retired sheet per gitops §22 (rename form): it was retired in place by S-U5 (#4927) with a deprecation header and no rules; this slice renames the file so the name itself says it can be deleted, keeping the header text (first line changed to the rename note). No importers, no rules, no freeze entries.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames docsAndReports.css to docsAndReports.deprecated.css (#5178)

- File: `src/client/docsAndReports.css` → `src/client/docsAndReports.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) renames the already-retired sheet per gitops §22 (rename form): it was retired in place by S-U5 (#4927) with a deprecation header and no rules; this slice renames the file so the name itself says it can be deleted, keeping the header text (first line changed to the rename note). No importers, no rules, no freeze entries.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames dataProvidersPanel.css to dataProvidersPanel.deprecated.css (#5178)

- File: `src/client/dataProvidersPanel.css` → `src/client/dataProvidersPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) renames the already-retired sheet per gitops §22 (rename form): it was retired in place by tail slice 1 (#5016) with a deprecation header and no rules; this slice renames the file so the name itself says it can be deleted, keeping the header text (first line changed to the rename note). No importers, no rules, no freeze entries.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — S-U7 renames apiKeysPanel.css to apiKeysPanel.deprecated.css (#5178)

- File: `src/client/apiKeysPanel.css` → `src/client/apiKeysPanel.deprecated.css`
- Date: 2026-11-17
- Reason: Issue #5178 (sub of #3695, S-U7) renames the already-retired sheet per gitops §22 (rename form): it was retired in place by tail slice 3 (#5140) with a deprecation header and no rules; this slice renames the file so the name itself says it can be deleted, keeping the header text (first line changed to the rename note). No importers, no rules, no freeze entries.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — options sharded chain start routes through the one engine (#4780)

- Function: the bespoke options chain start (`planOptionsFeedShards` +
  the `shardSubmit` async-job port + `applyShardPacing`) → retired;
  the chain now dispatches as one engine job `options-chain:<chainId>`
  through `startOptionsChainWorkflow`
  (`src/supra/supraflo/adapters/optionsWorkflowHost.ts`), defined by
  `buildOptionsChainJobDefinition` (`src/supra/supraflo/adapters/optionsChainPipelineJobs.ts`)
- Date: 2026-11-17
- Reason: Issue #4780 (sub-issue of #3550, [One engine]) removes the
  last bespoke chain-start path. The chain is built exactly as before
  (same broker/mode provenance, same schedule attribution, same
  per-symbol screen inputs) and dispatched through the engine seam;
  the feed node's sharded shape with sequential units IS the pacing
  now — each unit is its own journaled workflow step, its own Worker
  invocation, its own subrequest budget — so the 1s stagger / `runAt`
  is retired, not dropped (the step boundary replaces it
  structurally). The #4280 entry's reservation ("the options sharded
  chain still uses the `shardSubmit` port, which stays") is now
  discharged: no scheduled chain executes outside the engine after
  this slice. The feed unit reuses the sync per-symbol scan path
  (`runStrategyScreenViaEngine`); the chain advance still rides the
  mas_async_jobs completion hook for in-flight chains.
- Replacement: `startOptionsChainWorkflow` +
  `buildOptionsChainJobDefinition` (`src/supra/supraflo/adapters/optionsChainPipelineJobs.ts`),
  called by `ScheduledTasksService.autonomousOptionsAnalysis` with
  `jobId = options-chain:<chainId>`. The chain job's six stages are
  feed → assemble → generate → store → serve → deliver; the root
  node's shape follows the symbol count (sharded when more than one
  symbol, monolith for a single symbol — the stock idiom).
- Consumers at deprecation: no production callers remain — the one
  live caller (`autonomousOptionsAnalysis`) was migrated in the same
  slice. The pin `tests/options_chain_engine_4780.test.ts` (wired
  into `test:pins`) asserts no second chain-start path remains.
- Kept, never deleted: `planFeedStart` (`src/services/shardJobs.ts`)
  — its only caller remains the frozen deprecated module
  (`src/workflows/startScheduledShardedChain.deprecated.ts`), which
  must keep working as the record (#4776 owns its eventual removal).
  "planFeedStart has no callers" is read as no LIVE callers.
  `staggerRunAt` stays (the in-flight executor's generate/store
  shards still use it). `src/config/shardPacing.ts` and
  `config/shard-pacing.json` are deprecated in place by #5833 (2026-11-19,
  kept on disk per §22 no-deletion rule; zero `src/` importers).
  The two `.deprecated.ts` files stay in place.
- Known gaps (recorded, not blockers): the engine path does not write
  the serve-record summary row (`recordOptionsServeReport` needs a
  `DatabaseORM` the step residency has no handle to) — per-format
  canonical rows carry the run's provenance; a follow-up sub-issue
  under #4780 is prepared
  (`~/workspace/verify-priority-queue/4780/followup-serve-record-body.md`,
  to be filed by the main agent). The chain job is not in
  `workflowCatalog` (its six stages differ from the
  options-screener family's eight). #4423 retry lineage (shard ids,
  retried-shard counts) is not carried in the canonical body — the
  workflow step journal is the retry record. The blob seam refuses by
  name (`OPTIONS_CHAIN_REPORTS_BUCKET_UNBOUND`) when `REPORTS_BUCKET`
  is unbound, rather than silently dropping bytes to legacy DO storage.
- Deletion condition: zero consumers plus an owner decision plus a gate
  amendment; deletion is never part of a program slice.
## 2026-11-17 — tail slice 3 retires apiKeysPanel.css in place (#5140)

- File: `src/client/apiKeysPanel.css` → retired in place (no rules remain)
- Date: 2026-11-17
- Reason: Issue #5140 (sub of #3695, tail slice 3) migrates `src/client/ApiKeysPanel.tsx` to primitives and tokens; the sheet's sole importer no longer imports it and no other component uses any of its 18 selectors (checked `className=` AND `wrapperClassName=` uses). The sheet stays on disk (no file deletion, gitops §22) with a deprecation header naming its successor. The other nine files in the slice import no sheet: their classes were dead (13 distinct, zero CSS rules repo-wide) or shared rules that stay (`section-label-row` in `src/client/styles.css`, still used by `BrokerDynamicMenu.tsx`; `schedules-toolbar` in `src/client/reports.css`).
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities, incl. `ui-meta`, `ui-mono`, `ui-danger`, `ui-grow`) and `src/client/tokens.css` (design tokens), plus the Card, CardHeader, Flex, Notice, PageSection, and Stack primitives.
- Consumers at deprecation: none — the sole importer was migrated in the same slice.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-17 — tail slice 1 retires dataProvidersPanel.css in place (#5016)

- File: `src/client/dataProvidersPanel.css` → retired in place (no rules remain)
- Date: 2026-11-17
- Reason: Issue #5016 (sub of #3695, tail slice 1) migrates `src/client/DataProvidersPanel.tsx` to primitives and tokens; the sheet's sole importer no longer imports it and no other consumer exists. The sheet stays on disk (no file deletion, gitops §22) with a deprecation header naming its successor. `src/client/PlatformAdminPanel.tsx` is migrated in the same slice but has no sheet of its own — its classes lived in the shared `src/client/styles.css`, whose rules stay for the other consumers.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities, incl. `ui-link`, `ui-mono`, `ui-meta-sm`, `ui-meta`, `ui-label`, `ui-danger`, `ui-grow`, `ui-scroll-frame`) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none — the sole importer was migrated in the same slice.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-16 — S-U5 retires agentsPanel.css + docsAndReports.css in place (#4927)

- Files: `src/client/agentsPanel.css`, `src/client/docsAndReports.css` → retired in place (no rules remain)
- Date: 2026-11-16
- Reason: Issue #4927 (sub of #3695, S-U5) migrates `src/client/AgentsPanel.tsx` and `src/client/DocsAndReportsPanel.tsx` to primitives and tokens; each sheet's sole importer no longer imports it and no other consumer exists. The sheets stay on disk (no file deletion, gitops §22) with a deprecation header naming their successor.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities, incl. the new `ui-page-frame`, plus `ui-link`, `ui-mono`, `ui-meta-sm`, `ui-meta`, `ui-cell-nowrap`, `ui-scroll-frame`) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none — each sole importer was migrated in the same slice.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-16 — #4913 retires WorkCard in place (rule-of-three rationalization)

- Component: `WorkCard` (`src/client/components/ui/WorkCard.tsx`) → deprecated in place
- Date: 2026-11-16
- Reason: Issue #4913 (sub of #3695) folds the single use (OrderTicketPanel's order form card) into the inline Card + Stack gap 5 + CardHeader composition WorkCard itself renders — the component is only that composition, so a second use would be a duplicate, not a reuse. The component stays on disk and exported (no file deletion, gitops §22) with a @deprecated JSDoc naming its successor.
- Replacement: `<Card><Stack gap="5"><CardHeader … />…</Stack></Card>` (see the OrderTicketPanel fold in the same slice).
- Consumers at deprecation: none — the sole use was folded in the same slice; the census test (tests/template_rule_of_three_4913.test.ts) pins zero prod uses.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-16 — S-U4 retires workflowRuns.css in place (#4820)

- File: `src/client/workflowRuns.css` → retired in place (no rules remain)
- Date: 2026-11-16
- Reason: Issue #4820 (sub of #3695, S-U4) migrates `src/client/WorkflowRunsPanel.tsx` to primitives and tokens; the sheet's sole importer no longer imports it and no other consumer exists. The sheet stays on disk (no file deletion, gitops §22) with a deprecation header naming its successor.
- Replacement: `src/client/components/ui/primitives.css` (ui-* utilities, incl. the new `ui-label`, `ui-mono`, `ui-pre`, `ui-scroll-x`, `ui-clip`, `ui-grow`) and `src/client/tokens.css` (design tokens).
- Consumers at deprecation: none — the sole importer was migrated in the same slice.
- Deletion condition: zero consumers (already met) plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-15 — UX docs consolidation D0 retires three stale UX docs to archive/docs/archive/ (#4632)

- File: `docs/architecture/domains/UX/design-system-01.md` → `docs/architecture/domains/UX/design-system-01.md`
- File: `docs/architecture/domains/UX/assessment-01.md` → `docs/architecture/domains/UX/assessment-01.md`
- File: `docs/architecture/domains/UX/exceptions-01.md` → `docs/architecture/domains/UX/exceptions-01.md`
- Date: 2026-11-15
- Reason: Issue #4632 (sub of #3695, W6 docs consolidation) makes `docs/architecture/domains/UX/` the one home for UX docs. These three are stale: design-system-01 is superseded in substance by the consolidated-design-system draft (#3096) and carries stale counts (C1, C2, C4) plus a self-contradictory header; assessment-01 and exceptions-01 are 2026-10-25 point-in-time snapshots, partially addressed or superseded since (C5, C6). They move to `archive/docs/archive/` (Ceos decision Q4) so the folder holds only live, draft, and pattern docs, indexed by its new README.
- Replacement: `docs/architecture/domains/UX/consolidated-design-system.md` (DRAFT, #3096) for design-system-01; no successor for the two snapshots — their live state is the gates (`tests/ux_primitive_usage_freeze_1580.test.ts`, token ratchet, contrast gate) and `docs/architecture/domains/security/ux-primitives-1772-verification.md` (44/44 converted).
- Consumers at deprecation: `docs/architecture/domains/UX/consolidated-design-system.md` §4 source map and C1–C10 analysis (citations updated to the archive paths in this slice); `docs/architecture/ADD.md` (three links updated); `docs/compliance/anti-drift.md` (assessment-01 path updated); `docs/architecture/domains/security/ux-primitives-1772-verification.md` (exceptions-01 audit-source path updated); `docs/architecture/standards/standards.md` §9.1, `docs/architecture/standards/stock-programme-evidence.md`, `docs/architecture/foundations/blueprints/blueprint-01.md`, `docs/architecture/domains/code/component-taxonomy-01.md`, `docs/architecture/planning/evolution/evolution-01.md`, `docs/architecture/planning/plan/plan-01.md`, `docs/compliance/facts-n-findings-01.md`, `docs/compliance/system-duplicates-scan-1717-appendix-p-docs-architecture.md` (paths updated in this slice); the neutrality census baseline rows (updated to the archive paths); `tests/ux_primitives_exceptions_1772.test.ts` (comment cite updated). Historical records left as-is: `docs/architecture/adr/0003-messaging-port.md`, `CHANGELOG.md`, `changelog.d/2860-standards-evidence.md`, and bare-name comment cites in code and tests (the filename is unchanged).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-12 — the scheduled firer routes through the engine panel (#4275)

- Function: `runPanelWithAgents` → `runPanelWithAgentsRetired4275` (`src/trading/options/panelPipeline.ts`)
- Date: 2026-11-12
- Reason: Issue #4275 (#3551 follow-up) routes the scheduled firer
  (`runDiscoveryRequest`, `src/services/scheduledTasks.ts`) — the ONE
  remaining direct panel call recorded in the #3551 §15 — through the
  engine-routed panel. The engine panel helper accepts pre-built
  agents (`runOptionsPanelViaEngineWithAgents`), the shape the #4068
  entry below prescribed: the firer constructs shared `PanelAgents`
  once from the scheduled universe deps. No scheduled options screen
  executes outside the engine-routed workflow after this slice.
- Replacement: `runOptionsPanelViaEngineWithAgents`
  (`src/workflows/optionsScreenEngine.ts`), over the firer's
  pre-built agents; `runOptionsPanelViaEngine` delegates to it.
- Consumers at deprecation: no production callers remain. Tests that
  pin the panel decomposition keep calling the retired name
  (strategy-screen workflow parity suite).
- Deletion condition: zero consumers plus an owner decision plus a
  gate amendment; deletion is never part of a program slice.

## 2026-11-12 — the one workflow engine supersedes the bespoke screener flow (#4192)

- File: `src/workflows/screenerWorkflowFlow.ts` → `src/workflows/screenerWorkflowFlow.deprecated.ts`
- Date: 2026-11-12
- Reason: Issue #4192 (#3550 S2 cutover) moves production screens onto
  the one workflow engine. The bespoke child-workflow fan-out
  (`runParentFlow` / `runShardFlow`: fan-out, poll loop, child
  workflows, `SHARD_DONE_EVENT`) is a parallel stage model, which
  #3550's body forbids. The engine owns fan-out, retries, and stage
  control now; the flow's pure collation helpers live on in
  `src/workflows/screenerCollation.ts` (one home, no copy).
- Replacement: `src/workflows/screenerWorkflow.ts` (engine dispatch)
  + `src/workflows/screenerCollation.ts` (collation) +
  `src/supra/supraflo/adapters/screenerPipelineJobs.ts` (definition, six nodes).
- Consumers at deprecation: none — every importer was migrated to the
  engine path or to `screenerCollation.ts` in the same slice
  (`screenerWorkflow.ts`, `inMemoryWorkflowAdapter.ts`, and the
  flow/mesh/goal/stage test suites).
- Deletion condition: zero consumers (already met) plus an owner
  decision plus a gate amendment; deletion is never part of a program
  slice.

## 2026-10-29 — outcome catalog supersedes the error catalog (#2381)

- File: `src/errors/errorAspects.ts` → `src/errors/errorAspects.deprecated.ts`
- File: `src/errors/errorCatalog.json` → `src/errors/errorCatalog.deprecated.json`
- Date: 2026-10-29
- Reason: Issue #2381 replaces the failure-only error catalog with the
  unified outcome catalog (success + failure, outcome-encoded names
  `SUCCESS_*` / `FAILURE_*`). The old cryptic codes
  (`AUTH_*`, `SCREEN_*`, `REPORT_*`, `DELIVER_*`, `SYS_001`, `QUOTE_*`,
  `WATCHLIST_001`, `DATA_001`, `MCP_001`) are retired as emitters;
  pre-rename stored values still resolve at read time through the
  outcome catalog's `legacyAliases` map.
- Replacement: `src/outcomes/outcomeCatalog.json` +
  `src/outcomes/outcomeAspects.ts` (single catalog, single resolver).
- Consumers at deprecation: none — every importer was migrated to the
  outcome module in the same slice (emitters, P1 channel renderers,
  and the report parsers now resolve through `outcomeAspects`).
- Deletion condition: zero consumers (already met) plus an owner
  decision plus a gate amendment; deletion is outside the #2381
  program slices. Retain until the owner confirms no pre-rename
  debugging still needs the frozen originals.

## 2026-11-08 — anti-drift framework supersedes the anti-drift controls document (#3802)

- File: `docs/compliance/anti-drift-controls.md` → `docs/compliance/anti-drift-controls.deprecated.md`
- Date: 2026-11-08
- Reason: Two documents stated the same anti-drift thesis, the same active
  controls, and the same eight mandatory future controls (the standards-set
  survey under #3791 found the duplication). One subject, one home: the
  framework document is the surviving home.
- Replacement: `docs/compliance/anti-drift.md` (single anti-drift home;
  the controls document's one unique control — zero-FOUC pre-paint
  hydration — was folded into its §2 in the same slice).
- Consumers at deprecation: the standards set README
  (`docs/architecture/domains/code/README.md`) and
  `docs/compliance/facts-n-findings-01.md` referenced the controls path;
  both were updated in the same slice. The compliance-docs pin
  (`tests/compliance_docs.test.ts`) now asserts the deprecated path.
- Deletion condition: zero consumers plus an owner decision plus a gate
  amendment; deletion is never part of a program slice.
- Archive addendum (2026-11-09, #3802): the rename above initially left a
  stale un-headered original at `docs/compliance/anti-drift-controls.md`
  (the ship script created the `.deprecated.md` copy but never removed the
  old path). On the user's direction it was moved, unchanged, to
  `docs/compliance/anti-drift-controls.md` as a true rename, so the old
  compliance path no longer resolves as a live document. This entry's
  retirement record is unchanged: the frozen retirement copy remains
  `docs/compliance/anti-drift-controls.deprecated.md`.

## 2026-11-11 — unified schedule store supersedes the duplicated per-kind schedule paths (#3123)

- File: `src/data/pausedSchedulePorts.ts` → `archive/src/data/pausedSchedulePorts.deprecated.ts` (archived 2026-12-22 #7865)
- File: `src/data/doSqlitePausedScheduleAdapter.ts` → `archive/src/data/doSqlitePausedScheduleAdapter.deprecated.ts` (archived 2026-12-22 #7865)
- File: `src/data/inMemoryPausedScheduleAdapter.ts` → `archive/src/data/inMemoryPausedScheduleAdapter.deprecated.ts` (archived 2026-12-22 #7865)
- File: `src/services/scheduleManagement.ts` → `archive/src/services/scheduleManagement.deprecated.ts` (archived 2026-12-22 #7865)
- File: `src/client/scheduleApi.ts` → `archive/src/client/scheduleApi.deprecated.ts` (archived 2026-12-22 #7865)
- Date: 2026-11-11
- Reason: Issue #3123 (sub-issue of #3121) unifies the six schedule
  stores, the split run ledger, and the ten management code paths
  into one ScheduleStore port, one ledger write entry, and one
  management service. Pause becomes a record state in
  `unified_schedules` instead of a copy in `paused_schedules`;
  the goals KV key migrates into the store; the client modules
  converge onto `jobsApi.ts`. The five modules above are the
  duplicated halves and are frozen, not deleted.
- Replacement: `src/data/unifiedSchedulePorts.ts` +
  `src/data/doSqliteUnifiedScheduleAdapter.ts` +
  `src/data/inMemoryUnifiedScheduleAdapter.ts` +
  `src/data/createUnifiedSchedulePorts.ts` (store);
  `src/services/unifiedLedger.ts` (`recordLedgerRun`, merged read
  `GET /api/ledger/runs`); `src/services/unifiedScheduleManagement.ts`
  (management); `src/client/jobsApi.ts` (client wrappers, incl.
  `listAllRuns`).
- Consumers at deprecation: none in production — every importer was
  migrated in the same slice (routes, panels, maintenance, tests).
  The frozen `paused_schedules` table and its adapter still own the
  legacy table for old instances; the retention registry
  (`src/privacy/privacyDsar.ts`) keeps a KEEP rule for it alongside
  the new `unified_schedules` rule. The legacy `paused_schedules`
  DDL fixtures in `tests/async_jobs_step4a_characterization_2358.test.ts`,
  `tests/data_lifecycle_3250.test.ts`, and
  `tests/orchestrator_migration_2681.test.ts` still assert the old
  table's shape (migration copies its rows); they are fixtures, not
  consumers.
- Deletion condition: zero consumers plus an owner decision plus a
  gate amendment; deletion is never part of a program slice. The
  legacy `paused_schedules` table itself is deleted only with the
  frozen adapter, under the same conditions.

## 2026-11-12 — engine-routed options screens supersede the direct entry points (#4068)

- Function: `runPanelPipeline` → `runPanelPipelineRetired4068` (`src/trading/options/panelPipeline.ts`)
- Function: `screenOptionsWithSource` → `screenOptionsWithSourceRetired4068` (`src/trading/optionChainSource.ts`)
- Function: `UnifiedOptionsService.screenContracts` → `screenContractsRetired4068` (`src/trading/options/unifiedOptionsService.ts`)
- Function: `UnifiedOptionsService.scanOpportunities` → `scanOpportunitiesRetired4068` (`src/trading/options/unifiedOptionsService.ts`)
- Date: 2026-11-12
- Reason: Issue #4068 (sub-issue of #3551) routes every options screen
  through the one engine-routed workflow (`runOptionsScreenViaEngine`,
  `src/workflows/optionsScreenEngine.ts`) — the 9 direct
  `runOptionsScreenWorkflow` call sites and the four bypasses above. No
  options screen executes outside the workflow after this slice. The four
  functions are the bypasses: the direct panel pipeline, the direct plain
  screen, and the service's direct screen/scan statics. They are frozen,
  not deleted, and keep their `@deprecated` marker naming the successor.
- Replacement: `runOptionsPanelViaEngine` (panel),
  `runOptionsPlainScreenViaEngine` (plain screen),
  `runOptionsScanViaEngine` (scan) — all in
  `src/workflows/optionsScreenEngine.ts`, all executing the same
  decomposition through the engine's `options.runStage` step.
- Consumers at deprecation: no production callers remain. Tests that pin
  the workflow decomposition keep calling the retired names:
  `runPanelPipelineRetired4068` (panel/strategy/kernel-parity suites),
  `scanOpportunitiesRetired4068` (the per-symbol shard parity test).
  `tests/options_stage_vocabulary_4067.test.ts` still asserts the OLD
  name `runPanelPipeline` is absent from `src/workflows/stageRuntimeIds.ts`
  — that assertion is about the catalog file, not the renamed function.
- Known remaining direct panel call (NOT retired here, follow-up):
  `runPanelWithAgents` at `src/services/scheduledTasks.ts:4183` (the
  scheduled firer) — it constructs shared `PanelAgents` once from the
  scheduled universe deps and passes them to both `runPanelWithAgents` and
  agent methods; routing it needs the engine panel helper to accept
  pre-built agents or universe deps. Recorded in the #4068 PR body and
  §15 draft. Resolved by #4275 (2026-11-12): the helper accepts
  pre-built agents (`runOptionsPanelViaEngineWithAgents`), the firer
  routes through it, and the function is retired by rename — see the
  #4275 entry at the top of this ledger.
- Deletion condition: zero consumers plus an owner decision plus a gate
  amendment; deletion is never part of a program slice.

## 2026-11-12 — scheduled sharded chain onto the engine (#4280)

- Function: `startScheduledShardedChain` → frozen in place as
  `src/workflows/startScheduledShardedChain.deprecated.ts` (no rename;
  the module IS the deprecation marker, with an `@deprecated` tag
  naming the successor)
- Date: 2026-11-12
- Reason: Issue #4280 (sub-issue of #3550, [One engine] S5) routes the
  scheduled sharded chain through the one engine seam
  (`submitStockScreenViaEngine`, `src/workflows/runStockScreenViaEngine.ts`)
  — the chain's submit-and-return contract, the engine job id IS the
  chain id, and the delivery envelope + stageChain ride the workflow
  command to the deliver stage. The G7 note's three conditions are now
  met (stageChain-in-workflow, chain-run-model migration, channel
  plumbing). No scheduled screen executes outside the engine after
  this slice. The function is frozen, not deleted, and keeps the
  broker's old chain start (planFeedStart + the shardSubmit async-job
  port) exactly as it was.
- Replacement: `submitStockScreenViaEngine`
  (`src/workflows/runStockScreenViaEngine.ts`), called by
  `ScheduledTasksService.autonomousMarketScreenSharded` with
  `jobId = chainId`. Chain-mode scheduled goal screens ride the goal
  workflow instead (`buildGoalScreenCommand` carries `stageChain` +
  `slackChannel`; the workflow's deliver stage bridges).
- Consumers at deprecation: no production callers remain — the one live
  caller (`autonomousMarketScreenSharded`) was migrated in the same
  slice. Tests that pin the retired shape keep calling it:
  `tests/g7_callers_2914.test.ts` (chain-start describe),
  `tests/scheduled_sharded_chain_4280.test.ts` (no-live-chain-calls
  pin allows the deprecated module + tests).
- Known remaining direct call (NOT retired here, out of scope):
  `planFeedStart` (`src/services/shardJobs.ts`) is now unreachable in
  live code — its only caller is the deprecated module. It is kept,
  never deleted; the options sharded chain still uses the `shardSubmit`
  port (`autonomousOptionsAnalysis`), which stays.
- Deletion condition: zero consumers plus an owner decision plus a gate
  amendment; deletion is never part of a program slice.

## 2026-11-18 — Broker-neutral naming sweep deprecates ETradeDynamicMenu.tsx in place (#5236)

- File: `src/client/ETradeDynamicMenu.tsx` (marked `@deprecated` in place)
- Date: 2026-11-18
- Reason: Issue #5236 (Slice 1 of broker-neutral naming sweep) marks the legacy `ETradeDynamicMenu.tsx` shim `@deprecated` in place per gitops §22 (keeping the file in place to satisfy no-deletion), removes the `ETradeDynamicMenu` / `ETradeDynamicMenuProps` symbol aliases, and updates all callers to import `BrokerDynamicMenu` / `SettingsMenu` from `src/client/BrokerDynamicMenu.tsx`.
- Replacement: `src/client/BrokerDynamicMenu.tsx` (`BrokerDynamicMenu`, `SettingsMenu`).
- Consumers at deprecation: zero production consumers (`SettingsMenu.tsx` and all tests import `BrokerDynamicMenu.tsx` directly).
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-11-23 — #6029 (b) retires the dead `research.scheduleCron` setting

- Setting: `research.scheduleCron` (the "Daily schedule (cron)" row of the research settings schema)
- Date: 2026-11-23
- Reason: Issue #6029 (b), sub-issue #6299. The setting was stored, validated and served, and **no code read it** — the filter editor advertised a schedule the nightly run never honoured (the run fires from the tick rider plus `shouldFireResearchTick`). Removing a dead setting removes nothing that runs, which is why this half of #6029 lands before the stored schedule (#6298).
- Tolerance: a stored `research.scheduleCron` value is ignored — the loader iterates the declared settings, so the value is never read and never fails a load. A `POST /api/research/settings` that names the key is refused by name with this reason instead of being persisted again (`RESEARCH_CONFIG_RETIRED_KEYS`).
- Follow-on: the cadence becomes editable when the stored schedule record lands (#6298); the rider branch is retired in the same sub-issue after that.

## 2026-11-24 — #6438 retires the hand-maintained client MCP catalogue

- File: `src/client/mcpEndpointsData.ts` → `src/client/mcpEndpointsData.deprecated.ts` (rename only, gitops §22: never deleted)
- Date: 2026-11-24
- Reason: Issue #6438 (sub-issue of #6266). The Tools tab, the chat Endpoints tab, and the IAAA admin MCP tab read the served catalogue from GET /api/mcp/catalog (`src/mcps/openaimp/catalog.ts`, built from `McpToolFactory.getToolDefinitions()` plus the resource/prompt registries), so a newly registered tool appears on every surface after deploy with no client-file edit. The hand-maintained file held 38 tools against 147 on the server, and its descriptions contradicted each other (10 vs 8 enterprise tables). The served catalogue is the single source; tool categories are now the tools' permission scopes, as served.
- Replacement: `GET /api/mcp/catalog` + `src/client/mcpCatalog.ts` (`fetchMcpCatalog`, `toClientCatalog`); REST entries moved verbatim to `src/client/restEndpointsData.ts` (REST cannot be derived from the OpenAPI spec in this slice — the spec covers only a subset and carries no runner samples; deriving it is #6439 follow-up).
- Consumers at deprecation: zero production consumers — `ToolSearchTab.tsx`, `McpApiExplorer.tsx`, `IaaaAdminPanel.tsx`, and `iaaaEndpointCatalog.ts` (now `buildMcpCorrelationRows`) all read the served catalogue in the same slice. One test reads the file as text (`tests/payment_seed_transactions_removed.test.ts`); it now reads the `.deprecated.ts` path.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-02 — #7096 retires the Main Audit workflow (dead detector)

- File: `.github/workflows/main-audit.yml` → `.github/workflows/main-audit.yml.deprecated` (rename only, gitops §22: never deleted). The renamed file no longer ends in `.yml`, so GitHub Actions ignores it and the workflow never runs.
- Date: 2026-12-02
- Reason: Issue #7096 (CI/CD lean optimization). The workflow was a detector that detected nothing: red on 27 of 27 runs since 2026-10-26 (root cause: `gh api -f` sends POST to GET-only endpoints; issue #6096). The owner decision was to delete it; the standing no-deletion rule (gitops §22, gate check (i)) requires deprecation by rename instead, so it is renamed and frozen here. Deletion needs the gate amendment, which is outside this program slice.
- Replacement: the ruleset (`protectmain`, id 25543527) blocks direct pushes to `main` at the API level (`pull_request` required, `deletion`/`non_fast_forward` blocked), so a detector for a direct push that cannot land is redundant. The §23 process-documentation-drift detection the second Main Audit job carried is retired with the workflow; the Policy Gate (§22) remains the enforcement — it fails any PR whose body lacks the §9 process-documentation checklist line.
- Consumers at deprecation: zero — no workflow, script, or test invokes Main Audit; it ran on a schedule and on manual dispatch only.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-02 — #7096 retires the self-heal fixer workflow (deprecated no-op)

- File: `.github/workflows/self-heal-fixer-nocopilot.yml` → `.github/workflows/self-heal-fixer-nocopilot.yml.deprecated` (rename only, gitops §22: never deleted). The renamed file no longer ends in `.yml`, so GitHub Actions ignores it and the workflow never runs.
- Date: 2026-12-02
- Reason: Issue #7096 (CI/CD lean optimization). The workflow was a deprecated no-op: both jobs echo only, and the Copilot auto-assignment steps were already commented out (owner directive 2026-10-18: no tasks to Copilot). The owner decision was to delete it; the standing no-deletion rule (gitops §22, gate check (i)) requires deprecation by rename instead, so it is renamed and frozen here. Deletion needs the gate amendment, which is outside this program slice.
- Replacement: the Muse fixer pollers (`ci-failure-fast-poll`, every 10 min; `self-heal-fixer-poll`, every 30 min) claim `[QA self-heal]` issues directly. Copilot auto-assignment no longer happens.
- Consumers at deprecation: zero — no workflow, script, or test invokes the fixer; `ci-failure-self-heal.yml` files the `[QA self-heal]` issues the pollers claim.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment; deletion is never part of a program slice.

## 2026-12-07 — #7279 retires hardcoded schema catalogues and migration runner DDL constants

- Files / symbols deprecated in place:
  - `src/data/schemaComponent/d1Catalogue.ts` (`D1_CATALOGUE_ENTRIES`, `D1_MIGRATION_CODES`, `d1TableSql`, `d1IndexSql`, `d1StatementSql`, `d1MigrationSql`)
  - `src/data/schemaComponent/doCatalogue.ts` (`DO_CATALOGUE_ENTRIES`, `doTableSql`, `doIndexSql`, `doStatementSql`)
  - `src/data/schemaComponent/ormCatalogue.ts` (`ORM_CATALOGUE_ENTRIES`, `ormTableSql`, `ormIndexSql`, `ormAuditChainAlterSql`, `ormTransactionTenantAlterSql`)
  - `src/data/schemaComponent/remainderCatalogue.ts` (`REMAINDER_CATALOGUE_ENTRIES`, `remainderTableSql`, `remainderD1TableSql`, `remainderFrozenTableSql`, `remainderIndexSql`, `remainderAlterSql`, `remainderStatementSql`)
  - `src/data/migrationReconciler.ts` (`reconcileReferentialSpine`, `isReferentialSpineComplete`)
  - Hand-written `MIGRATION_0001_*`..`MIGRATION_0115_*` and `ALL_MIGRATIONS` constants in `src/data/migrationRunner.ts`
- Date: 2026-12-07
- Reason: Issue #7279 eliminates duplicated DDL definitions across the codebase: `src/data/drizzleSchema.ts` (3NF per approved S2 design) is now the single TypeScript schema source of truth, and `drizzle-kit generate` produces externalized `.sql` files under `src/data/migrations/*.sql`. No inline DDL (`CREATE TABLE`, `CREATE [UNIQUE] INDEX`, `ALTER TABLE`, `DROP TABLE`) remains in application `.ts` files. Catalogue helper modules remain in place per Policy Gate `(i)` and delegate dynamically to `src/data/externalDdl.ts`.
- Replacement: `src/data/drizzleSchema.ts`, `drizzle.config.ts`, `src/data/migrations/*.sql`, `src/data/migrations/index.ts`, `src/data/externalDdl.ts`, and `migrateD1Database` / `applyMigrations(db)` in `src/data/migrationRunner.ts`.
- Consumers at deprecation: all D1 storage adapters now call `applyMigrations(db)` directly; catalogue compatibility exports resolve dynamically from externalized `.sql` assets with zero duplicated DDL.
- Deletion condition: zero consumers plus an owner decision plus a gate amendment.

## 2026-12-07 — #7316 deprecates the DO sql handle on the feed capture deps (in place)

- File: `src/services/feedProviderWiring.ts` (`FeedProviderWiringDeps.sql`, marked `@deprecated` in place) and `src/trading/dataProviders/adapters.ts` (the capture-deps `sql` field, marked `@deprecated` in place)
- Date: 2026-12-07
- Reason: Issue #7316 (defect (b) of the stockscr fix program, #6251 verification). Owner directive 2026-12-06: feeds have no dependency on DO at all; all DO-dependent feed code is deprecated. No feed factory passes the DO sql handle — the two live call sites of `createCaptureWiredFeedProvider` pass only the D1 capture port — so the handle is dead input on the feed path. The legacy `recordCapture(sql)` flow stays, frozen with no behavior change, for its one live consumer.
- Replacement: the D1 capture port (`capturePort: ProviderCaptureStore`), the only row path in the workflow residency.
- Consumers at deprecation: zero feed consumers. Remaining live consumer of the shared legacy `recordCapture(sql)` flow: `src/services/goalGather.ts` (goal-gather capture reads/writes via `input.sql`); test-only hand-built deps in `tests/data_provider_service_capture_p1661.test.ts`. The DO adapter files (`doSqliteJobRunRecordAdapter.ts`, `doSqliteIndexListAdapter.ts`) and the `createJobPipelineStoresFromSql` fallback are NOT deprecated here — they are the CDO lane's #7298 cut-over scope (hand-off recorded in the #7316 §15 loose-ends).
- Deletion condition: goalGather migrates to the capture port (or #7298 cuts over the remaining DO/ORM callers) plus an owner decision plus a gate amendment; deletion is never part of a program slice.


## 2026-12-07 — #7350 retires `chanfana` and deprecates `honoAdapter.ts` / `huntHonoApp.ts` wrapper apps in place

- Package / files deprecated or retired:
  - `chanfana` (`3.4.0` removed from `package.json` & `package-lock.json`)
  - `src/api/honoAdapter.ts` (`handleContractApiRoutes`, `createContractApp` marked `@deprecated` in place, zero `chanfana`, backed by `OpenAPIHono`)
  - `src/api/huntHonoApp.ts` (`handleHuntApiRoutes`, marked `@deprecated` in place, zero `chanfana`, delegating to `src/api/v2/routes/opportunityHuntRoutes.ts`)
- Date: 2026-12-07
- Reason: Issue #7350 (Round 2A of #7347) unifies Hono API routing, OpenAPI 3.0/3.1 schema generation, and Scalar docs onto one shared `@hono/zod-openapi` factory (`src/api/v2/openApiFactory.ts`), removing the duplicate `chanfana` dependency and per-domain Scalar setup while keeping legacy paths `/api/me`, `/api/opportunity-hunt/*`, and `/api/docs` compatible until Round 3 (#7352).
- Replacement: `src/api/v2/openApiFactory.ts`, `src/api/v2/app.ts`, and `src/api/v2/routes/opportunityHuntRoutes.ts`.
- Consumers at deprecation: `src/server/routes/core.ts` still mounts `handleContractApiRoutes`, `handleHuntApiRoutes`, and `handlePlatformDocsRoutes` until Round 3 consolidates all REST routes onto `src/api/v2/app.ts`.
- Deletion condition: Round 3 (#7352) migration complete plus zero remaining imports plus an owner deletion decision.


## 2026-12-07 — #7351 consolidates `/mcp`, `/api/mcp`, and `/mcp/scanner` onto `@hono/mcp` and SupraFlo

- Transports / methods deprecated in place:
  - `src/data/d1McpStore.ts`: `D1McpStore.submitJob` and `D1McpStore.getJobForOwner` (alongside the remaining `agent_mcp_jobs` helpers; `agent_mcp_settings` runtime flags and `mintScannerReceiptToken` / `verifyScannerReceiptToken` remain active)
  - Custom `WebStandardStreamableHTTPServerTransport` + duplicated `Accept` normalization removed from `src/mcps/openaimp/handler.ts` and `src/mcps/scanner/workerScannerHandler.ts`
- Date: 2026-12-07
- Reason: Issue #7351 (Round 2B of #7347) consolidates Streamable HTTP MCP transport onto ONE `@hono/mcp` bridge (`src/mcps/v2/mcpHonoBridge.ts`) across `/mcp/v2`, `/mcp`, `/api/mcp`, and `/mcp/scanner`, and routes queued MCP + paid scanner jobs through SupraFlo (`submitSupraFloMcpJob`, `getSupraFloMcpJob`, `listSupraFloMcpJobs` over D1 `job_run_records`, `mas_runs`, and `mas_run_aliases`) rather than writing new rows to parallel `agent_mcp_jobs`.
- Replacement: `src/mcps/v2/mcpHonoBridge.ts` and `src/services/supraFloJobs.ts`.
- Consumers at deprecation: zero production writers to `agent_mcp_jobs` remain; legacy unit test `tests/d1_mcp_store_6768.test.ts` continues to verify `D1McpStore` schema compatibility in place per Policy Gate `(i)`.
- Deletion condition: Round 3 (#7352) cleanup + owner deletion decision.


## 2026-12-08 — #7352 migrates all 11 API domains & MCP mounts onto OpenAPIHono and cuts UI clients to `openapi-typescript` / `openapi-fetch`

- Modules / adapters deprecated in place (`Superseded by src/api/v2/platformApp.ts` and `src/api/v2/routes/*.ts`):
  - `src/security/openapiSpec.ts` (`buildOpenApiSpec` marked `@deprecated Superseded by src/api/v2/platformApp.ts`)
  - Legacy imperative route dispatchers (`src/server/routes/{auth,privacy,trading,platform,core}.ts` & `src/server/routes/*WorkerApi.ts`), now front-mounted via `handleUnifiedDomainRoutes` inside `handleV2HttpRequest` (`src/api/v2/app.ts`) while keeping Policy Gate `(i)` and route inventory pins compatible until owner deletion amendment.
- Date: 2026-12-08
- Reason: Issue #7352 (Round 3 of #7347) consolidates all 11 API domains (`src/api/v2/routes/{marketDataRoutes,schedulesRunsRoutes,iaaaRoutes,authPublicRoutes,commercialRoutes,tradingRoutes,agentsChatRoutes,sagaRoutes,messagingSocialRoutes,privacyUserRoutes,opsRoutes}.ts`) and `/mcp`, `/api/mcp`, `/api/mcp/catalog`, `/mcp/scanner*` (`src/api/v2/routes/mcpMountRoutes.ts`) onto `@hono/zod-openapi` + `@hono/mcp` + SupraFlo, auto-generates `src/generated/openapi/platformV2.ts` via `openapi-typescript`, wires `openapi-fetch` (`createPlatformApiClient` in `src/client/v2/apiClient.ts`) and `@tanstack/react-table` (`src/client/components/ui/Table.tsx`), and exposes the zero-gap 299-path OpenAPI 3.1 document on `/api/v2/openapi.json` & `/api/v2/docs`.
- Replacement: `src/api/v2/platformApp.ts`, `src/api/v2/routes/*.ts`, `src/generated/openapi/platformV2.ts`, `src/client/v2/apiClient.ts`, and `scripts/generate/generate-openapi-types.mjs`.
- Consumers at deprecation: Worker traffic enters `handleV2HttpRequest` -> `handleUnifiedDomainRoutes` first; legacy `src/security/openapiSpec.ts` stays solely for legacy `/openapi.json` catalog pin compatibility (`tests/openapi_spec.test.ts`, `tests/rest_catalog_generated_7056.test.ts`).
- Deletion condition: Zero legacy catalog/pin dependencies plus an owner deletion decision and Policy Gate `(i)` amendment.

## 2026-12-09 — #7481 moves agentic-loop settings off the DO into D1

- Store / methods deprecated in place:
  - The per-login OrchestratorAgent DO `mas_settings` key `agent_schedule_loop_settings` (read via `createSettingsPort(this.ctx.storage.sql)` in `src/agents/orchestrator.ts` `getAgentScheduleLoopSettings()` and written via the DO-served `/api/copilot-channels/config` gateway in `src/agents/orchestrator/routeRequest.ts`)
  - The `ScheduledAgent.getAgentScheduleLoopSettingsForLogin()` RPC into the per-login OrchestratorAgent instance (`actorGateway.stub(env.ORCHESTRATOR_AGENT, login)` in `src/agents/scheduled-agent.ts`)
- Date: 2026-12-09
- Reason: Issue #7481 (sub of #6861) gives the agentic-loop settings a D1 home (`agent_schedule_loop_settings`, one row per login) so PR #7419 (#7215) can merge: its host resolves `agentScheduleLoopSettings` on the ScheduledAgent host, and DO-only settings resolved to `null` there, aborting in-flight loops with `settings-unavailable`. The D1 home replicates the DO behavior exactly (stored-layer-only resolution, no code defaults, absent/malformed fails closed, `enabled: false` is the owner kill switch); only the store changes. No DO rows are copied (NO-COPY): owners re-enter their four-field JSON via the `/api/copilot-channels/config` gateway after cutover.
- Replacement: `src/data/d1AgentScheduleLoopSettingsAdapter.ts` + `resolveAgentConfigAsync` / `writeAgentConfigValueAsync` in `src/services/agentConfigResolver.ts` (entry `storedBackend: "d1"` in `src/services/agentScheduleLoopSettings.ts`); the Worker config gateway in `src/server/routes/copilotSchedulesWorkerApi.ts` and the DO route in `src/agents/orchestrator/routeRequest.ts` both serve the gateway from D1 now.
- Consumers at deprecation: none — both read paths (`OrchestratorAgent.getAgentScheduleLoopSettings(login)`, `ScheduledAgent.getAgentScheduleLoopSettingsForLogin(login)`) and both gateway mounts read/write D1. The DO key is unread and unwritten.
- Deletion condition: zero consumers (already met) plus an owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-10 — #7505 moves the async-job ledger off the DO into D1

- File deprecated by rename: `src/data/doSqliteAsyncJobAdapter.ts` → `src/data/doSqliteAsyncJobAdapter.deprecated.ts`
- Date: 2026-12-10
- Reason: Issue #7505 (slice 2b, under #7503/#7456) moves the async-job ledger to D1 `mas_async_jobs` only; the DO-SQLite adapter is retired by deprecation rename (gitops §22), never deleted.
- Replacement: `src/data/d1AsyncJobAdapter.ts` (composition root `src/data/createAsyncJobPorts.ts`, fail-closed when `AGENT_DB` is unbound).
- Consumers at deprecation: none — all consumers serve through the async D1 ports.
- Deletion condition: zero consumers (already met) plus an owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-11 — #7542 merges the options catalog to 73 canonical definitions

- Files deprecated by rename: `config/catalog/strategies/long_call.json` → `config/catalog/strategies/long_call.deprecated.json`; `config/catalog/strategies/short_put.json` → `config/catalog/strategies/short_put.deprecated.json`
- Date: 2026-12-11
- Reason: Issue #7542 (slice 1 of #6606) completes the 73 canonical options JSON definitions. Owner decisions 2026-12-10: `leaps_call` survives `long_call` and `cash_secured_put` survives `short_put`, losing ids gone with no alias maps; losing content merges losslessly into the survivors. The losing files retire by deprecation rename (gitops §22), never deletion; the tombstones keep the original content, marked `status: "deprecated"` with a `successor` field, and are not loaded by `src/data/catalogDefinitions.ts`.
- Replacement: `config/catalog/strategies/leaps_call.json` (DTE parameters cover short-dated long calls) and `config/catalog/strategies/cash_secured_put.json` (`marginOrCollateral` parameter carries the cash-vs-margin distinction).
- Consumers at deprecation: the catalog loader and pattern `pairedStrategies` reference canonical ids only. Remaining non-catalog references to the losing ids are out of this slice and migrate with their consumers (slices 7–10): NLQ mapping `src/agents/nlqOptionsStrategy.ts`, `src/client/portfolioRiskApi.ts`, `config/options-reports.json`.
- Deletion condition: zero consumers of the losing ids plus an owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-11 — #7543 one live options catalog source (slice 2 of #6606)

- Files deprecated by rename: `src/client/options/strategyLibrary.ts` → `strategyLibrary.deprecated.ts`; `src/trading/options/strategies/catalog.ts` → `catalog.deprecated.ts`; `src/shared/optionsStrategyVocabulary.ts` → `optionsStrategyVocabulary.deprecated.ts`; setup-catalog options families extracted to `src/trading/setupCatalogOptionsFamilies.deprecated.ts`; OODA arms extracted to `src/services/researchStructureArms.deprecated.ts`; `scripts/generate-options-catalog.ts` → `generate-options-catalog.deprecated.ts`; generated pages `public/strategies/long_call.html` / `short_put.html` → `.deprecated.html`.
- Date: 2026-12-11
- Reason: Issue #7543 makes the 73 canonical JSON definitions (D1 via CatalogService, Worker-native API) the one live source; every former representation retires in the same slice, no shims, no alias maps.
- Replacement: `src/client/catalog` barrel (cached view), `src/trading/options/strategies` barrel (runtime registry), `src/shared/catalog` barrel (derived vocabulary), `src/server/catalog` barrel (Worker handler).
- Consumers at deprecation: none — census pin `tests/options_catalog_census_7543.test.ts` proves zero importers and barrel-only imports.
- Deletion condition: owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-11 — #7424 moves the watchdog marker stores off DO storage onto D1

- DO-backed paths deprecated in place:
  - The first-seen map's DO key `SCHEDULE_WATCHDOG_FIRST_SEEN_KEY` (`src/services/scheduleWatchdog.ts`) as read/written through `ScheduledAgent.ctx.storage` (`src/agents/scheduled-agent.ts`, `runScheduleWatchdog`) and through `ScheduleWatchdogDeps.storage` (`src/agents/orchestrator/scheduleWatchdog.ts`, `watchdogMissedSchedules`).
  - The goal-firing marker's DO key `goalFiring:<goalId>` (`goalFiringKey`, `src/services/goalFiringClaims.ts`) as read/written through `ScheduledAgent.ctx.storage` in `onCron` (claim + release).
  - `ScheduleWatchdogDeps.storage` itself is now the deprecated DO-backed fallback; the sweep prefers the D1-backed `firstSeenStore` when present.
- Date: 2026-12-11
- Reason: Issue #7424 (sub-issue of #6861) moves the watchdog first-seen map + goal-firing markers to D1 tables `schedule_watchdog_first_seen` and `goal_firing_markers` (schema file 0010) behind the `FirstSeenStore` / `GoalFiringMarkerStore` ports (`src/supra/supratik/core/goals.ts`, D1 factories `createFirstSeenStoreD1` / `createGoalFiringMarkerStoreD1`). The orphaned DO keys become unreachable dead data; new D1 tables start empty (no-copy rule).
- Replacement: `createFirstSeenStoreD1` / `createGoalFiringMarkerStoreD1` over `createWatchdogMarkerDb(this.env.AGENT_DB)`; pin test `tests/supratik_watchdog_markers_d1_7424.test.ts`.
- Consumers at deprecation: no production caller uses the `storage`-only path — the OrchestratorAgent stub (`src/agents/orchestrator.ts:2572`) forwards to `ScheduledAgent.watchdogMissedSchedules`, whose context now passes `firstSeenStore`. The `storage` fallback stays only for the legacy watchdog tests that pass a Map-backed `storage` double (`tests/schedule_watchdog_orchestrator_3788.test.ts`, `tests/scheduled_goals_watchdog_3788.test.ts`). `goalFiringKey` and `SCHEDULE_WATCHDOG_FIRST_SEEN_KEY` stay defined (deprecated in place), never deleted.
- Deletion condition: Zero `storage`-only callers plus an owner deletion decision plus a gate amendment. (The DO keys themselves are never deleted while the DO exists; the ScheduledAgent DO is only the thin tick host.)
## 2026-12-11 — #7558 catalog Supra home: legacy handler + client barrel deprecated
- Files deprecated by rename: `src/server/routes/handlers/catalog.ts` → `catalog.deprecated.ts`; `src/server/catalog.ts` → `catalog.deprecated.ts`; `src/client/catalog/index.ts` → `index.deprecated.ts`. Moved (not deprecated): definitions `config/catalog/` → `src/supra/suprares/assets/{equity,options}/`; generator → `src/supra/suprares/migration/generator/`; registry machinery → `src/supra/suprareg/{core,store,api,usage,mcp,client,seeding,integrity}/`; vocabulary → `src/supra/suprares/taxonomy/`.
- Reason: Issue #7558 gives the catalog its Supra home (SupraReg machinery, SupraRes definitions/assets) and build-standard conformance (ORM/no inline SQL, v2 APIs, Supra folders, barrel-only imports). Catalog routes exist only as v2 Hono/Zod/OpenAPI routes; the legacy Worker handler retires in place with no bridge or delegation route.
- Replacement: `@supra/reg` barrel (server), `@supra/reg/client` (typed client cached view), `@supra/reg/seeding` (file definitions), `@supra/res/taxonomy` (vocabulary).
- Consumers at deprecation: none — census pin `tests/options_catalog_census_7543.test.ts` + conformance pin `tests/catalog_supra_home_7558.test.ts` prove zero importers.
- Deletion condition: owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-11 — #7523 one run place, one ledger

- Files deprecated by rename: `src/client/FeedsPanel.tsx` → `src/client/FeedsPanel.deprecated.tsx`; `src/client/ScheduleRunLedgerPanel.tsx` → `src/client/ScheduleRunLedgerPanel.deprecated.tsx`
- Date: 2026-12-11
- Reason: Owner direction 2026-12-11 — Workflows is the one place to run all jobs and the one run ledger; no Feeds page, no second Schedules ledger. Lossless mapping in `docs/plans/CAIO/7523-feed-jobs-and-supratap-decisions.md` section 18.1.
- Replacement: `src/client/WorkflowJobsPanel.tsx` (Jobs view: every seeded definition, Run + controls + uniform status) and `src/client/WorkflowRunsPanel.tsx` (the one ledger, feeds filter), over `GET /api/workflow-runs/catalogue`, `POST /api/workflow-runs/run|control`, and the canonical `GET /api/workflow-runs` read.
- Consumers at deprecation: no UX consumers (routes/nav/views removed, old addresses redirect to Workflows). Existing tests pin the frozen ledger module per gitops §22; no new consumers.
- Archived #8371 (2026-12-23): ScheduleRunLedgerPanel test coverage migrated to `src/client/WorkflowRunsPanel.tsx` (coverage moved, differences named in the §10 record in `docs/plans/supraflo-migration-7948-census.md`), zero callers both ways, pure rename to `archive/src/client/ScheduleRunLedgerPanel.deprecated.tsx` with `superseded-by: src/client/WorkflowRunsPanel.tsx`; remaining deprecated in `src/` 21 -> 20.
- Deletion condition: zero consumers plus an owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-10 — S4 (#6118) deprecates the runtime data/schema migration machinery by rename

- File: `src/data/migrationRunner.ts` → `src/data/migrationRunner.deprecated.ts`
- File: `src/data/schemaComponent/d1Catalogue.ts` → `src/data/schemaComponent/d1Catalogue.deprecated.ts`
- File: `src/data/schemaComponent/doCatalogue.ts` → `src/data/schemaComponent/doCatalogue.deprecated.ts`
- File: `src/data/schemaComponent/ormCatalogue.ts` → `src/data/schemaComponent/ormCatalogue.deprecated.ts`
- File: `src/data/schemaComponent/remainderCatalogue.ts` → `src/data/schemaComponent/remainderCatalogue.deprecated.ts`
- File: `src/data/schemaComponent/recreatePlanner.ts` → `src/data/schemaComponent/recreatePlanner.deprecated.ts`
- File: `src/data/schemaComponent/recreateRunner.ts` → `src/data/schemaComponent/recreateRunner.deprecated.ts`
- File: `src/data/migrations/index.ts` → `src/data/migrations/index.deprecated.ts`
- Date: 2026-12-10
- Reason: S4 (#6118, sub-issue of ENEO programme #6113) deprecates all code that does data migration and/or schema migration at runtime. Schema is created pre-deploy only (`drizzle-kit migrate (drizzle.config.ts)`), on demand by an operator, never by application code. The runtime migration runner, the DDL catalogues (D1, DO, ORM, remainder), the recreate planner/runner, and the migration-SQL index module are frozen, not deleted. The DML catalogues (`dmlCatalogue`, `doDmlCatalogue`, `ormCatalogue` DML surface) and the catalogue infrastructure (`catalogue.ts`, `catalogueTypes.ts`, `executor.ts`) are NOT deprecated — DML externalization is the desired end state. The 42 DO adapters that exec DDL at runtime are NOT renamed here; their porting/deprecation is tracked by #7530–#7533 (deprecate only once the D1 port is proven, by code).
- Replacement: `drizzle-kit migrate (drizzle.config.ts)` (reads the migration SQL files directly; it never imported `migrations/index.ts`) for schema creation; `src/data/drizzleSchema.ts` + `src/data/migrations/*.sql` for the one schema definition; the D1/Drizzle adapters for data access.
- Consumers at deprecation: the deprecated modules remain imported (all imports updated to the `.deprecated` paths in this slice) — `migrationRunner` by 79 files, `d1Catalogue` by 23, `doCatalogue` by 55, `ormCatalogue` by 16, `remainderCatalogue` by 29, `recreatePlanner` by 4, `recreateRunner` by 10, `migrations/index` by 16 (counts overlap; 173 files touched, 233 import updates). No new consumers may be added.
- Deletion condition: zero consumers plus an owner deletion decision and a Policy Gate `(i)` amendment; deletion is never part of this slice.
## 2026-12-13 — #7385 retires the SessionStore agent (deprecation lifecycle: deprecated in place, archived out of the source tree)

- Files deprecated and archived (owner directive 2026-12-13: deprecate in place with `.deprecated.ts` suffix and superseded-by markers, then move out of the source tree into repo-root `archive/`, paths mirrored; no replacement agent): `archive/src/security/sessionStore.deprecated.ts`, `archive/src/config/sessionStoreConfig.deprecated.ts`, `archive/config/sessionstore.deprecated.json`, `archive/src/data/durableKv.deprecated.ts`, `archive/src/data/createBucketPorts.deprecated.ts`, `archive/src/data/createSessionPorts.deprecated.ts`, `archive/src/data/doSessionStoreAdapter.deprecated.ts`, `archive/src/data/doSessionFamilyAdapter.deprecated.ts`, `archive/src/data/doBucketFamilyAdapter.deprecated.ts`, `archive/src/data/doTokenFamilyAdapter.deprecated.ts`, `archive/src/data/doAuditLogAdapter.deprecated.ts`, `archive/src/data/auditLogStoreImpl.deprecated.ts`, `archive/src/data/inMemoryAuditLogAdapter.deprecated.ts`, `archive/src/data/createAuditPorts.deprecated.ts`, `archive/src/data/bucketFamilyKvImpl.deprecated.ts`, `archive/src/data/inMemoryBucketFamilyAdapter.deprecated.ts`, `archive/src/agents/social/durableStores.deprecated.ts`, plus DO-subject tests under `archive/tests/`.
- Date: 2026-12-13
- Reason: SupraSec is deterministic only. The agent was first emptied completely — social, Slack links, Alpaca/Tastytrade credentials, payments claims, kvWipe/dataLifecycle, genesis config, audit clean/export, recreate reports all extracted to D1/config — then proven to own nothing deterministic, with zero inbound callers and zero outbound calls, deprecated in place, and archived. Wrangler binding removed; migration v17 `deleted_classes: ["SessionStore"]` (v6 retained, tags are append-only).
- Replacement: D1 adapters `src/data/d1SessionAdapter.ts`, `src/data/d1SocialAdapter.ts`, `src/data/d1SlackLinkAdapter.ts`, `src/data/d1ClaimAdapter.ts`, `src/data/d1AuditAdapter.ts`; D1 tables `social_briefs`, `social_drafts`, `social_pending_approvals`, `social_pipeline_runs`, `iaaa_slack_principal_links`, `data_lifecycle_recreate_reports` (migration 20261213172223_sessionstore_exit_7385), `iaaa_claims`, `iaaa_broker_tokens`, `iaaa_audit_events`; genesis config `config/genesis.json`.
- Consumers at deprecation: none — grep for the binding across `src/` and `wrangler.jsonc` is empty; `SESSION_STORE` references remain only inside the archived `.deprecated` files.
- Deletion condition: `archive/` is the end state (gitops §22 deprecation lifecycle); deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-12 — #5828 deprecates the ScreenerAgent class

- Files deprecated by rename: `src/agents/screener-agent.ts` → `archive/src/agents/screener-agent.deprecated.ts` (class `ScreenerAgent`); `src/agents/screenerAgentName.ts` → `archive/src/agents/screenerAgentName.deprecated.ts` (instance naming). Both carry a "Superseded by …" header naming the successor and a deliberate `@deprecated` marker.
- Date: 2026-12-12
- Reason: Issue #5828 (owner rulings 2026-12-11/12): deprecate ScreenerAgent completely in one PR, no slices, no dependency left. The stage logic already lives in the SupraRes stage services (`createScreenerStageServices`) executing as JobPipelineWorkflow steps; the DO held only bindings, artifact/latest/history reads, and the A2A host. No data migration: the DO tables are deleted with the class (Wrangler migration v17 `deleted_classes: ["ScreenerAgent"]`, binding removed; historical v4 entry stays).
- Replacement: SupraRes stage services on SupraFlo/JobPipelineWorkflow (execution); SupraRes gateway over D1 run records and the D1 task ledger (latest/history/list_tasks); SupraDoc fetch/writer over SupraFlo/R2 (reports); the thin Worker A2A shell (`dispatchScreenerA2A` over `createScreenerGateways`, operations unchanged: `screener.run_screen` / `run_goal_screen` / `latest` / `history` / `list_tasks`) — no logic, data, schema, or state of its own, and everything it does is doable without it through the same gateway. Catalogue listing reads registry/SupraSku data (no agent card, no class name); PayPerUse charging is deterministic in D1 (SupraPay), decoupled from A2A. Identity is SupraWho context (service login for A2A), replacing instance naming.
- Consumers at deprecation: zero production consumers after this PR — every binding site re-points to stage services/gateway/engine seams, the `SCREENER_AGENT` binding and Env field are removed, the registry entry is a retired tombstone with empty bindings, and the capability-manifest entry is deleted. The frozen files keep their bodies per gitops §22; deprecated tests keep running until deletion.
- Deletion condition: zero consumers (reached in this PR for the class surface) plus an owner decision plus a gate amendment; deletion is never part of a program slice. The DO namespace deletion itself ships in this PR as migration v17 per the owner ruling (no data migration, DO tables deleted).
## 2026-12-12 — #7577 moves the config/settings estate out of the Orchestrator

- Files deprecated by rename: `src/agents/orchestrator/settingsWebhook.ts` → `src/agents/orchestrator/settingsWebhook.deprecated.ts`; `src/agents/orchestrator/researchConfigGateway.ts` → `src/agents/orchestrator/researchConfigGateway.deprecated.ts`; `src/agents/orchestrator/idpProfileConfig.ts` → `src/agents/orchestrator/idpProfileConfig.deprecated.ts`; `src/agents/orchestrator/governanceSeed.ts` → `src/agents/orchestrator/governanceSeed.deprecated.ts`
- Date: 2026-12-12
- Reason: Issue #7577 (slice 3 of #7456) moves deterministic settings ownership out of the Orchestrator agent into SupraSet/SupraSec services with API+MCP gateway; the agent keeps only delegation.
- Replacement: `src/supra/supraset/core/webhook/settingsWebhook.ts`, `src/supra/supraset/core/researchConfig/researchConfigGateway.ts`, `src/supra/suprasec/core/idpProfile/idpProfileConfig.ts`, `src/supra/suprasec/core/governance/governedHalt.ts`.
- Consumers at deprecation: none — all consumers serve through the SupraSet/SupraSec gateway.
- Deletion condition: zero consumers (already met) plus an owner deletion decision and Policy Gate `(i)` amendment; deletion is never part of this slice.

## 2026-12-15 — ReportAssetAgent retired (#7153, owner-directed)

- **What:** `ReportAssetAgent` (Durable Object class, wrangler binding and
  server export) and its deprecated A2A dispatch
  (`reportAssetA2aDispatch`) are retired. The class and identity records
  are removed from `src/agents/registry.ts`; the `report-asset` A2A
  surface and the five capability-gateway records now name the conformed
  home, `SupraDoc`, as owner.
- **Archive (mirrored path):** `archive/src/agents/report-asset-agent.deprecated.ts`
  (421 lines) and `archive/src/agents/reportAssetA2aDispatch.deprecated.ts`
  (403 lines) — 824 deprecated lines mapped; the archived test is
  `archive/tests/report-asset-agent.test.ts`.
- **Replacement:** the conformed SupraDoc home
  `src/supra/supradoc/{core,gateway,ports,adapters,config}` with V2 HTTP
  and MCP gateway (`reportAsset.list` / `reportAsset.get`, plus the
  `report-asset` A2A surface). The old flat paths
  `src/supra/supradoc/{registry,reportAssets,tabular,types}.ts` are
  deleted; the moved copies live under `src/supra/supradoc/core/`.
- **Named loss:** pre-migration base64-only blobs stored in a
  `ReportAssetAgent` Durable Object instance's own storage cannot be
  served through the R2-only shim (no per-instance DO storage exists
  Worker-side) and are lost on retirement; only R2-backed report blobs
  (D1 metadata + R2 bytes) continue to serve.

## 2026-12-15 — Orchestrator reconciles + audit gateway to SupraLin (#7790)

- Files deprecated by rename: `src/agents/orchestrator/usageEventsReconcile.ts` → `archive/src/agents/orchestrator/usageEventsReconcile.deprecated.ts`; `src/agents/orchestrator/usageEventsGateways.ts` → `archive/src/agents/orchestrator/usageEventsGateways.deprecated.ts`; `src/agents/orchestrator/shardJobReconcile.ts` → `archive/src/agents/orchestrator/shardJobReconcile.deprecated.ts` (rename + archive move, path-mirrored)
- Date: 2026-12-15
- Reason: Issue #7790 (slice 4 of #7456) moves deterministic reconcile + audit ownership out of the Orchestrator agent into the WisHub/CDO-owned SupraLin service with API+MCP gateway; the agent keeps only delegation.
- Replacement: `src/supra/supralin/core/usageEventsReconcile.ts`, `src/supra/supralin/core/usageEventsGateways.ts`, `src/supra/supralin/core/shardJobReconcile.ts`, `src/supra/supralin/core/usageEventsFromD1.ts`, `src/supra/supralin/gateway/auditGateway.ts`.
- Consumers at deprecation: none — all consumers serve through the `@supra/lin` barrel / SupraLin gateway.
- Deletion condition: zero consumers (already met) plus an owner deletion decision; deletion is never part of this slice.



## 2026-12-15 — #7780 SupraSec gateway deprecation markers

13 old security-gateway locations are frozen `@deprecated` markers naming their SupraSec-home successors (zero consumers, no code); archive/ path-mirrored move follows the deprecation lifecycle in batched slices (snapshot-push rename limitation, Policy Gate batched-rename guard).

## 2026-12-15 — #7706 archives the bridge OpenAPI spec generator (SupraVia #7677)

- File deprecated and archived: `src/supra/suprasec/gateway/openapiSpec.ts` (conformed home on latest main; originally `src/security/openapiSpec.ts`) → `archive/src/supra/suprasec/gateway/openapiSpec.deprecated.ts` (path mirrored, lossless, superseded-by header; gitops §22 lifecycle).
- Date: 2026-12-15
- Reason: two spec generators served two truths (bridge 305 ops, 164 schema-less, 241 ops of disagreement with the platform document). Designation recorded on #7677: platform surfaces canonical (`/api/v2/openapi.json` + `/api/v2/docs` from `getPlatformOpenApiDocument()`); legacy `/openapi.json` + `/api/docs` regenerate from the platform document; `/api/opportunity-hunt/docs` redirects to `/api/v2/docs`; REST explorer generates from the platform document. All 45 legacy-only census operations dispositioned by name (live ones registered in v2 route modules; wildcards retired; WebSocket/static documented non-REST).
- Replacement: `getPlatformOpenApiDocument()` (`src/api/v2/platformApp.ts`); supravia-SW-8 (one spec surface way).
- Consumers at deprecation: zero in `src/` — pin `tests/spec_completeness_7706.test.ts` asserts no bridge import remains and the legacy surface op set equals the platform op set.
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.
## 2026-12-12 — #7654 one seeding place

- Deprecated in place: `scripts/ci/generate-job-definition-seeds.mjs`
  (refuses by name; generated seed SQL retired, migration DDL-only).
- Date: 2026-12-12
- Reason: seeding job inserts catalogue definitions empty->insert
  with verified counts; no generated migration inserts.
- Replacement: `src/supra/supraflo/seeds/catalogueDefinitions.ts` +
  SupraReg seed mechanism.
- Consumers at deprecation: none.
- Deletion condition: owner deletion decision + Policy Gate (i) amendment.


## 2026-12-16 — SupraPub slice 5 remainder extraction (#7579)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): the 31 delivery/publishing modules listed in `tests/suprapub_remainder_7579.test.ts` (agent/service/event/workflow homes under `src/agents/`, `src/services/`, `src/events/`, `src/workflows/`) → `archive/<old path>.deprecated.ts`.
- Date: 2026-12-16
- Reason: SupraPub consolidation slice 5 — deterministic delivery code leaves agent/service homes for the one delivery capability (SW-59/SW-60); document publish legs converge on SupraDoc.
- Replacement: `src/supra/suprapub/{core,ports,adapters,gateway}/` behind `@supra/pub` / `@supra/pub/delivery`; `src/supra/supradoc/adapters/` behind `@supra/doc`.
- Consumers at deprecation: none — zero old-path imports pinned by `tests/suprapub_remainder_7579.test.ts` (both directions: new homes exist, old homes absent + archived).
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-17 — Thin Orchestrator slice 5 residual (#7798)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/agents/orchestrator/researchScheduleRun.ts`, `src/agents/orchestrator/reportConfirmationTtl.ts`, `src/agents/orchestrator/canonicalReportSeed.ts` → `archive/src/agents/orchestrator/*.deprecated.ts`.
- Date: 2026-12-17
- Reason: reports/research estate already extracted to SupraPub (#7579); these were the residual agent-owned modules. Agent owns nothing deterministic.
- Replacement: `src/supra/suprapub/adapters/researchScheduleRun.ts` via `@supra/pub/research`; SupraSet `REPORT_CONFIRMATION_TTL_MS_DEFAULT` + managed setting `report_confirmation_ttl_ms`; canonical seed already superseded by `src/data/d1AuditReportAdapter.ts` (#6101).
- Consumers at deprecation: none — all consumers re-pointed to barrels in the same PR.
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

### screenerPresets handler (#7838)
- Date: 2026-12-17
- Reason: presets moved whole to the SupraRes screener service, D1 only; the DO/SQLite branch was deleted and an unbound AGENT_DB is a named 503.
- Replacement: `src/supra/suprares/core/screenerPresetService.ts` via `createScreenerService` (generated gateway only; legacy dispatch retired #7949).
- Consumers at deprecation: none — zero callers both ways in `src/` at archive time.
- Archived: `archive/src/server/routes/handlers/screenerPresets.deprecated.ts` (path mirrored).
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-17 — ResearchAgent DO task store (#7895)

- Deprecated in place: `src/data/doSqliteResearchTaskStore.deprecated.ts`
  (`DoSqliteResearchTaskStore` + `InMemoryResearchTaskStore`, moved from
  `doSqliteResearchStoreAdapter.ts` / `inMemoryResearchStoreAdapters.ts`
  with superseded-by markers; the `research_task_store` DO table is
  frozen history, readable as history only, never merged into D1 —
  suprarec-SW-3).
- Date: 2026-12-17
- Reason: the research task ledger is SupraRec run-ledger data; a DO
  must not own it. ResearchAgent defines no onStart; recovery is a
  bounded D1 service sweep.
- Replacement: D1 `research_tasks` + `research_task_history`
  (migration `20261218001338_research_tasks_7895`) behind
  `ResearchTaskLedgerStore` (`src/data/d1ResearchTaskLedgerAdapter.ts`,
  `src/data/inMemoryResearchTaskLedgerAdapter.ts`,
  `src/data/createResearchTaskLedger.ts`); sweep in
  `src/services/researchTaskRecoverySweep.ts`.
- Consumers at deprecation: none — zero live importers pinned by
  the research ledger D1 census in `tests/research-task-ledger.test.ts`.
- Deletion condition: archive-move with the ResearchAgent class
  archival (elimination phase 3, #7214 remainder); deletion from
  `archive/` only via a Policy Gate amendment.
## 2026-12-20 — SupraDoc storage/index/config residency (#7800)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/config/{reportBodyStore,reportGeneratorModes}.ts`, `src/services/{reportBodyStore,reportBlobStore,reportAiSearchIndex,reportSemanticIndex,parentScreenReportStore,canonicalReportLeg,reportTimestamp,stockReportFormatStatus}.ts`, `src/data/{canonicalReportPorts,canonicalReportStorePorts,createCanonicalReportStorePorts,doSqliteCanonicalReportStoreAdapter,inMemoryCanonicalReportStoreAdapters}.ts` → `archive/<old path>.deprecated.ts`.
- Date: 2026-12-20
- Reason: SupraDoc singularity — report storage, indexing and storage configuration are SupraDoc code and live in the SupraDoc home; `src/services/`, `src/data/` and `src/config/` held them as parallel residency.
- Replacement: `src/supra/supradoc/{adapters,ports,config,core}/` behind `@supra/doc/storage` (client-safe vocabulary via `@supra/doc/client`).
- Consumers at deprecation: none on old paths — all consumers rerouted in the same PR; zero old-path imports pinned by `tests/supradoc_singularity_7800.test.ts`.
### Screener merge reconciliation duplicates (#7949 x #7838)
- Date: 2026-12-18
- Reason: one definition, one execution path — the CTO generated-gateway handler modules and the CPO legacy-path dispatch duplicated the SupraRes service; the CTO base-URL resolver duplicated the env binding port; the CTO MCP gateway factory duplicated the generated-tools registration.
- Replacement: `src/supra/suprares/core/screenerService.ts` behind the generated gateway in `src/supra/suprares/gateway/screenerRoutes.ts`; `src/config/envBindings.ts`; generated tools in `src/mcps/openaimp/index.ts` + `registerScreenerMcpTools`.
- Consumers at deprecation: none — all consumers re-pointed in the same merge.
- Archived: `archive/src/supra/suprares/gateway/screenerScreenGateway.deprecated.ts`, `archive/src/supra/suprares/gateway/screenerPresetGateways.deprecated.ts`, `archive/src/supra/suprares/gateway/screenerReportGateways.deprecated.ts`, `archive/src/supra/suprares/gateway/legacyScreenerDispatch.deprecated.ts`, `archive/src/supra/suprares/ports/screenerStorePort.deprecated.ts`, `archive/src/mcps/openaimp/screenerMcpGateways.deprecated.ts`, `archive/src/config/appBaseUrl.deprecated.ts` (path mirrored).
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-20 — Index-list job/provider homes (#8045)

- Moved as-is into SupraTap: `src/services/indexListProducer.ts` → `src/supra/supratap/core/indexListProducer.ts`; `src/services/nasdaqListings.ts` → `src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts`; job skeleton + Wikipedia fetcher extracted from `src/services/indexListJob.ts` to `core/indexListJob.ts` + `adapters/providers/wikipedia/indexHtmlFetcher.ts`.
- Delegate remainders stay at the old paths for existing importers (re-export only, except the iShares section awaiting PR #8040); archive mirrored + rename once importers reach the barrel — remainder tracked in #8035.
- Replacement: `@supra/tap` barrel; gateway via `@supra/tap/gateway`.
## 2026-12-20 — SupraTap Yahoo/Nasdaq provider + Public broker homes (#8046)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/services/nasdaqListings.ts`, `src/services/publicData.ts`, `src/config/yahooDataMode.ts` → `archive/src/services/*.deprecated.ts`, `archive/src/config/yahooDataMode.deprecated.ts`.
- Date: 2026-12-20
- Reason: adapter code lives in SupraTap standardized homes (Public under brokers/, never providers/) (owner direction 2026-12-20; #7553 programme); moved as-is, behavior unchanged.
- Replacement: `src/supra/supratap/adapters/providers/{nasdaq/nasdaqListings,yahoo/yahooDataMode}.ts` + `src/supra/supratap/adapters/brokers/public/publicData.ts` behind `@supra/tap`; strategy registry `providerStrategies.ts` keyed by seed adapterKind.
- Consumers at deprecation: none on old paths — all repointed to barrel in same PR, pinned by `tests/supratap_providers_ynp_8046.test.ts`.
- Deletion condition: `archive/` is the end state; deletion only via Policy Gate amendment.

## 2026-12-21 — Options Copilot gateway out of Orchestrator (#8127, 6b of #7466)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/agents/orchestrator/meshOptionsStrategyGateway.ts`, `src/agents/orchestrator/meshOptionsStageControlGateway.ts` → `archive/src/agents/orchestrator/*.deprecated.ts`.
- Date: 2026-12-21
- Reason: deterministic Options Copilot gateway are capability code; OrchestratorAgent is a thin think wrapper owning no copilot gateway (Mars 2026-12-21).
- Replacement: `src/supra/suprares/gateway/optionsStrategyGateway.ts`, `src/supra/suprares/gateway/optionsStageControlGateway.ts` (direct server-gateway import, screenerGateways precedent).
- Consumers at deprecation: none on old paths — MCP commands, patterns seam, registry/productAccess text and tests repointed in the same PR; zero old-path imports pinned by `tests/options_gateway_home_8127.test.ts`.
### DO/in-memory screener preset adapters (#8015)
- Date: 2026-12-20
- Reason: parallel preset store — CRUD wrote the D1 ledger (#7838) while run-time resolution read the DO-SQLite adapter; one D1 ledger only.
- Replacement: `src/data/d1ScreenerPresetsAdapter.ts` (CRUD + `getD1ScreenerPresetResolutionRow`); resolution in `src/services/screenerPresetResolution.ts` (`resolvePresetFilter`).
- Consumers at deprecation: none — zero callers both ways in `src/` at archive time (ports composition, tableSchema ensure, scheduled resolution all re-pointed in the same PR; in-memory class removed with its port).
- Archived: `archive/src/data/doSqliteScreenerPresetAdapter.deprecated.ts` (path mirrored).
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

### Hand-defined screener criteria panels (#8015)
- Date: 2026-12-20
- Reason: panels hand-defined filter fields (stock 7/29, options 22/29) — a second drifting definition of the filter vocabulary.
- Replacement: one definition `src/supra/suprares/components/screenerFilterFields.ts` (29+29) + generated `ScreenerCriteriaPanel.tsx`; panel files are thin bindings.
- Consumers at deprecation: none for the retired field lists/`extra` carry/renamed IV state — grep-verified in `src/`; parity pin `tests/screener_filter_parity_8015.test.ts`.
- Archived: none — unique logic moved into the generated panel, never archived.
- ADR: `docs/architecture/adr/deprecations/2026-12-20-hand-defined-criteria-panels-8015.md`.
- Deletion condition: n/a (replaced in place).

## 2026-12-22 — Alpaca provider home (#8046)

- What: `src/supra/supratap/adapters/providers/alpaca/`.
- Successor: `src/supra/supratap/adapters/brokers/alpaca/` (Alpaca is a broker, never a provider; owner correction 2026-12-22), consumed via `@supra/tap/brokers/alpaca`.
- Archive: `archive/src/supra/supratap/adapters/providers/alpaca/README.deprecated.md`.
- Consumers at deprecation: none on old paths — all repointed in same PR, pinned by `tests/supratap_alpaca_provider_8043.test.ts` and `tests/feed_registry_move_7412.test.ts`.

## 2026-12-23 — SupraTik move slice D meshGateways/handler (#8306)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/services/goalScheduleService.ts` → `archive/src/services/goalScheduleService.deprecated.ts`; `src/agents/scheduledA2aDispatch.ts` → `archive/src/agents/scheduledA2aDispatch.deprecated.ts`; `src/server/routes/handlers/schedules.ts` → `archive/src/server/routes/handlers/schedules.deprecated.ts`. Scheduled-goal mesh gateway section extracted from `src/agents/orchestrator/meshGateways.ts` (file stays live for CBO #8193 6c-1+ families; unique logic moved, not archived).
- Date: 2026-12-23
- Reason: SupraTik-owned goal/schedule code lives in the SupraTik folder; consumers reach it only through `@supra/tik` / `api_tik_*`/`mcp_tik_*` gateway.
- Replacement: `src/supra/supratik/core/goalScheduleService.ts`, `src/supra/supratik/gateway/{scheduledA2aDispatch,schedulesHandler,scheduledGoalsGateway}.ts` behind `@supra/tik`.
- Consumers at deprecation: none on old paths — repointed in the same PR, zero callers both ways (`tests/supratik_meshgateway_handler_home_8306.test.ts`).
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-23 — Stock Copilot gateway out of Orchestrator (#8129, 6d-1 of #7466)

- File deprecated by rename + archive move (path-mirrored, superseded-by header, identical apart from header): `src/agents/orchestrator/meshStockCopilotGateway.ts` -> `archive/src/agents/orchestrator/meshStockCopilotGateway.deprecated.ts`.
- Date: 2026-12-23
- Reason: deterministic Stock Copilot gateway is capability code; OrchestratorAgent is a thin think wrapper owning no copilot gateway (Mars 2026-12-21; SupraOne evidence record in the PR body).
- Replacement: `src/supra/suprares/gateway/stockCopilotGateway.ts` + `src/supra/suprares/gateway/stockCopilotMcpTools.ts` (direct MCP gateway) + `src/supra/suprares/core/stockCopilotSchemas.ts`, consumed in the same PR by the openaimp catalogue, /mcp/v2, chat turn tools and the REST handler.
- Consumers at deprecation: none on the old path — production consumers (meshGatewayCommands command classes, REST handler) and all test consumers repointed/deleted in the same PR; zero old-path imports pinned by `tests/stock_copilot_gateway_home_8129.test.ts`.
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-23 — SupraTik data-ports home move (programme #7675)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/data/{unifiedSchedulePorts,chainSchedulePorts,createUnifiedSchedulePorts,d1UnifiedScheduleAdapter,inMemoryUnifiedScheduleAdapter,unifiedScheduleIndexSchema,d1ScheduleSettings,d1AgentScheduleLoopSettingsAdapter,d1ScheduleTickHistoryAdapter,d1PendingScheduleApprovalsAdapter,tikGoalStore,createChainSchedulePorts,d1ChainScheduleAdapter,inMemoryChainScheduleAdapter,chainScheduleProjection,chainAuthority,chainStatusRoute}.ts`, `src/services/agentScheduleLoopSettings.ts` → `archive/<old path>.deprecated.ts`.
- Date: 2026-12-23
- Reason: SupraTik-owned data ports/adapters/settings/tick/pending/tikGoal/chain code lives in the SupraTik capability folder; `src/data/` and `src/services/` held it as parallel residency.
- Replacement: `src/supra/supratik/{ports,adapters,config,core,gateway}/` behind the `@supra/tik` barrel.
- Consumers at deprecation: none on old paths — production consumers repointed to the barrel and tests to the new home in the same PR; zero old-path imports proven by `tests/supratik_data_ports_home.test.ts`.
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.
## 2026-12-22 — SecHub residency slice 2: SupraAud home (#8125)
- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/data/auditLogPorts.ts`, `src/data/auditPolicyPorts.ts`, `src/data/d1AuditAdapter.ts`, `src/data/d1AuditEventAdapter.ts`, `src/data/d1AuditPolicyAdapter.ts`, `src/data/inMemoryAuditPolicyAdapter.ts`, `src/data/createAuditEventPorts.ts`, `src/data/createAuditPolicyPorts.ts`, `src/services/auditGate.ts`, `src/services/auditChainVerification.ts`, `src/services/auditTamperAlert.ts` → `archive/<old path>.deprecated.ts`.
- Date: 2026-12-22
- Reason: security-audit code lives in the SupraAud capability home inside SupraHub; the data/services folders held it as parallel residency.
- Replacement: `src/supra/supraaud/{ports,adapters,core}/` behind the `@supra/aud` barrel.
- Consumers at deprecation: none on old paths — all consumers rerouted to `@supra/aud` in the same PR; zero old-path imports pinned by `tests/supra/supraaud/static/supraaud-residency.static-pin.small.i3.test.ts`.

## 2026-12-23 — TickerAgent DO extraction (#8143)

- File deprecated by rename + archive move (path-mirrored, superseded-by header, identical apart from header): `src/agents/ticker-agent.ts` -> `archive/src/agents/ticker-agent.deprecated.ts`.
- Date: 2026-12-23
- Reason: deterministic ticker-push record control ran as record-only RPCs on a Durable Object; deterministic work never runs in a DO (SupraOne Deprecate/Archive, programme #8287).
- Replacement: D1-direct helpers `readTickerPushRecord` / `pauseTickerPush` / `resumeTickerPush` / `setTickerPushInterval` in `src/services/unifiedScheduleManagement.ts`, consumed by `src/supra/supratik/gateway/schedulesHandler.ts`; quotes WebSocket remains the Worker accept in `src/services/marketStream.ts`.
- Consumers at deprecation: none — schedulesHandler cut over in the same PR; wrangler `TICKER_AGENT` binding removed, migration v20 `deleted_classes: ["TickerAgent"]`, Env/exports/registry/identity/gateway/stub/manifest entries removed; zero callers both ways (grep census in PR).
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-23 — Browser/Slack/AiSearch/Sandbox/Payments DO batch extraction (#8143)

- Files deprecated by rename + archive move (path-mirrored, superseded-by header): `src/agents/browserAgent.ts`, `src/agents/slackAgent.ts`, `src/agents/aiSearchAgent.ts`, `src/agents/sandbox-agent.ts`, `src/agents/payments-agent.ts` -> `archive/src/agents/*.deprecated.ts`.
- Date: 2026-12-23
- Reason: stateless/env-driven Think shells executed deterministic gateway in Durable Objects; deterministic work never runs in a DO (SupraOne Deprecate/Archive, programme #8287).
- Replacement: Worker executors in the existing dispatch modules (`browserA2aDispatch`, `slackA2aDispatch`, `sandboxA2aDispatch`, `aiSearchDispatch`/`aiSearchPaths`, `payments/workerExecutor`) over the same services; A2A workerHandler surfaces, mesh gateway, HTTP intercepts and MCP/search routes consume them.
- Consumers at deprecation: none on the classes — all stub callers cut over in the same PR; wrangler bindings removed, migration v21 `deleted_classes` names all five, Env/exports removed, registry entries tombstoned retired.
- Deletion condition: `archive/` is the end state; deletion from `archive/` only via a Policy Gate amendment.

## 2026-12-25 — Options gateway flat manual test retired on generated equivalence (#7895)

- File retired by deletion on generated equivalence (titles preserved verbatim in the successor, assertion superset — the SupraTik gateway-parity pattern): `tests/options_gateway_8031.test.ts`.
- Date: 2026-12-25
- Reason: manual tests retire per PR on generated equivalence (owner direction 2026-12-25, Policy Gate check (r) #8621/#8643); the flat pin's subject is the one OPTIONS_OPERATIONS definition, which the generated mirrored suite already consumes.
- Replacement: `tests/supra/suprares/component/options-operation-contract.generated.contract.small.i2.test.ts` — every retired title preserved verbatim with its assertions, plus generated valid/invalid contract cases and the default-deny permission matrix from `src/supra/supraops/generation` (#8612, pipeline #8163).
- Consumers at deprecation: none — enforcement reference in `docs/supra/supraways/suprares-supraway.md` repointed in the same PR.
- Deletion condition: none — deleted on generated equivalence; the successor suite is the live home.

## 2026-12-25 — SupraTap broker/provider-port homes, delegate shims pending archive (#8042)

- Files: `src/trading/tastytrade/{credentials,platform}.ts`, `src/config/{tastytrade,ibkr}.ts`, `src/data/{providerConfigPorts,providerCapturePorts,dataProviderPortsProvider,buildDataProviderPorts,createProviderConfigPorts,createProviderCapturePorts,d1ProviderConfigAdapter,d1ProviderCaptureAdapter,inMemoryProviderConfigAdapter,inMemoryProviderCaptureAdapter}.ts` — now delegate-only re-exports, no logic. Superseded provider placeholder archived mirrored: `archive/src/supra/supratap/adapters/providers/tastytrade/README.deprecated.md`.
- Reason: implementations moved whole-file as-is into SupraTap homes (adapters/brokers/tastytrade, seeds, ports, adapters); the mixed credentials file split method-by-method, credential/OAuth/verify to SupraSec identity (`src/supra/suprasec/core/identity/tastytradeOAuth.ts`), broker binding to `adapters/brokers/tastytrade/binding.ts`.
- Replacement: `src/supra/supratap/{ports,adapters,seeds}/` and SupraSec identity barrels.
- Consumers at deprecation: existing importers via shims; archive path-mirrored after importers repoint (Qunsultant/cfagent#8050), zero-caller proof both ways then.
- Deletion condition: archive is end state; deletion only via Policy Gate amendment.


## Archive census (consolidated)

# SupraFlo migration + legacy deprecation census (#7948)

Owner direction 2026-12-20: multiple PRs migrate SupraFlo into
`src/supra/supraflo/` {core,ports,adapters,gateway,seeds}; deprecate ALL
legacy in place and archive it; DO-independent platform. No legacy
left parallel.

## Census at base 01bfc74dd (re-census each slice)

- Home `src/supra/supraflo/`: 18 files before slice 1, 21 after.
- Outside: `src/workflows/` 92, `src/agents/` 90, `src/services/` 333.
- Legacy `.deprecated.ts` in src: 65 files, most still referenced by
  name — each needs caller extraction before archive; none archived
  on name-grep alone.
- `archive/` already holds 90 files path-mirrored.

## Slice plan (one PR per logical change set, serial merge)

1. Pure stage engine: stageBatching, stageConfig, stageAdvice → core/.
   No DO/binding entanglement. (This PR.)
2. Stage contract: stageMessage, stageRuntimeIds, stageRunnerPlan,
   stageRunnerCheckpoint(+Adapter) → core/ports.
3. Stage transport/consumers: stageQueueTransport, stageBoundaryEmitter,
   stageReportConsumer/Production, stageTabularConsumer → adapters/gateway.
4. Workflow classes: jobPipeline/discrete/payment/saga ThinkWorkflow
   classes → core; wrangler binding/class-name plan per class.
5. Orchestrator/pipeline/dispatcher evacuation (coordinate COO #7904).
6. services/*Jobs executors → capability homes; job definitions seeds.
7. DO deprecation: every DO class censused; deterministic ownership
   extracted to D1/services (coordinate CDO #7918, CBO #7848,
   CEO #5828 screener); zero callers both ways; rename
   `.deprecated.ts` superseded-by; archive/ path-mirrored; bindings
   and DO migrations removed per class.
8. Legacy sweep: all 65 `.deprecated.ts` + legacy-named surfaces —
   found/deprecated/archived/remaining census updated each slice,
   remaining items filed as sub-issues, never parallel.

## Legacy census

| State | Count |
|---|---|
| Found (.deprecated.ts in src) | 65 |
| Archived already (archive/) | 90 files |
| Deprecated this slice | 0 (move slice; no zero-caller proof yet) |
| Remaining | 65, tracked #7948 slices 7-8 |

## Slice 2 (stage contract) — stacked on slice 1 head 2877a51f6

- Moved (5): stageMessage, stageRuntimeIds, stageRunnerPlan,
  stageRunnerCheckpoint `src/workflows/` -> `src/supra/supraflo/core/`;
  stageRunnerPorts (directly coupled pure contract) ->
  `src/supra/supraflo/ports/`. stageMessage + stageRuntimeIds
  blob-identical; plan/checkpoint/ports import-path lines only.
- Rewired: 101 files (src + tests), path literals and census pins
  updated not weakened; old-path references in src/tests: 0 both
  ways. Barrel `src/supra/supraflo/index.ts` + ports barrel export
  the five modules; no export-name collisions.
- Census after slice 2: home 21 -> 26 files; `src/workflows/`
  89 -> 84; `src/agents/` 90, `src/services/` 333 unchanged.
- Remains outside: stageRunnerCheckpointAdapter (not pure: logger +
  store projection) stays in `src/workflows/` for slice 3
  adapters/gateway, imports rewired; slices 3-8 unchanged.
- Legacy: no deprecated file in slice-2 scope, nothing archived
  (moved code lives on in the home). Deprecated-named in src
  re-censused: 65 = 40 .ts + 2 .tsx + 20 .css + 3 .json, remaining
  slices 7-8; archive/ still 90 files. Historical docs/surveys
  still name old paths (not rewired).

## Slice 3 (stage transport/consumers) — recomposed on main 5111a2435 (#8235 merged)

- Moved (6): stageQueueTransport, stageBoundaryEmitter,
  stageReportConsumer, stageReportProduction, stageTabularConsumer,
  stageRunnerCheckpointAdapter `src/workflows/` ->
  `src/supra/supraflo/adapters/`. Consumers execute claim/generate
  work, so adapters not gateway (gateway execute nothing). Import-path
  and logger-component lines only; no logic change.
- Rewired: 46 files (src + tests), path literals and census pins
  updated not weakened; old-path references in src/tests: 0.
  Adapters barrel + capability barrel export the six modules
  (stageReportProduction named exports avoid the stageAnalysisKey
  re-export collision with core).
- Census after slice 3 (re-censused on recomposed tree): home
  27 -> 33 files; `src/workflows/` 84 -> 78; `src/agents/` 86,
  `src/services/` 322 (main moved since slice-3 first census).
- Remains outside: workflow classes (slice 4), orchestrator/
  pipeline/dispatcher (slice 5, COO #7904), services/*Jobs
  (slice 6), DO/legacy sweep (slices 7-8; CDO #7918, CBO #7848,
  CEO #5828 coordination). runLedgerQueueTransport stays for
  slice 4/5 census (ledger transport, not stage transport).
- Legacy: no deprecated file in slice-3 scope, nothing archived;
  deprecated-named in src re-censused 60 (= 35 .ts + 2 .tsx +
  20 .css + 3 .json), archive/ 263 files.

## Slice 4 (workflow classes) — recomposed serially on #8068 composed head on main 5111a2435 (#8235 merged)

- Moved (5, 2,118 lines): jobPipelineWorkflow (773),
  paymentWorkflow (794), sagaWorkflow (442, CrossDomainSagaWorkflow),
  discreteJobWorkflow (59), portThinkWorkflow (50)
  `src/workflows/` -> `src/supra/supraflo/adapters/`. Blob-identical
  to main 5111a2435 apart from the lines below; moved files differ only in
  import/export specifiers (normalized-blob equality verified).
  Log component strings (`workflows/paymentWorkflow`,
  `workflows/sagaWorkflow`) deliberately unchanged — runtime
  identifiers, not paths.
- Bindings/class_names unchanged: wrangler.jsonc untouched
  (PAYMENT_WORKFLOW/PaymentWorkflow, SAGA_WORKFLOW/
  CrossDomainSagaWorkflow, JOB_PIPELINE_WORKFLOW/JobPipelineWorkflow,
  DISCRETE_JOB_WORKFLOW/DiscreteJobWorkflow); no DO migration.
  `src/server/exports.ts` re-exports the same class names from the
  new home. No barrel re-export added: jobPipelineWorkflow imports
  `@supra/flo`, so re-exporting adapters from the SupraFlo barrel
  would cycle; consumers keep deep imports as before the move.
- Rewired: 45 files (src + tests), 65 path replacements (imports,
  sourceFile/file literals, census pins updated not weakened);
  old-path references in src/tests: 0 (except the two log
  component strings above). TradingTradeWorkflow stays product
  (`src/agents/trading-trade-workflow.ts`), import rewired only.
- Census after slice 4 (re-censused on recomposed tree): home
  33 -> 38 files; `src/workflows/` 78 -> 73.
- Runtime proof: `tests/supraflo_home_slice4_7948.test.ts` executes
  DiscreteJobWorkflow.run -> one durable step
  `resource.rollup_daily` -> real executor against D1 stand-in:
  expected 1 step/success/detail 2026-12-19, actual matched;
  unknown job refuses by name (`discrete_job_unknown`) inside the
  step. Saga class run proof remains
  `tests/saga_audit_forwarder_2041.test.ts` (3 refused rows).
- Remains outside: slices 5
  (orchestrator/pipeline/dispatcher), 6 (services/*Jobs), 7 (DO
  deprecation), 8 (legacy sweep) unchanged; workflow *Flow modules
  stay in `src/workflows/` for their owning slices.
- Legacy: no deprecated file in slice-4 scope, nothing archived
  (moved code lives on in the home); remaining 60 deprecated-named
  tracked slices 7-8.
## Slice 6 (*Jobs executors) — recomposed onto main 0d4d3a0f2 (2026-12-23, supersedes #8069)

Census: 14 `src/services/*Jobs.ts` outside the home. Ownership
split by what the code computes, not its filename:

- Moved to the SupraFlo home (3, SupraFlo-owned mechanism):
  `shardJobs` -> `core/` (shard.execute planning/advance on the
  async-job rails), `storePipelineJobs` -> `adapters/` (generic
  `store.apply` engine stage over the dataset ports),
  `supraFloJobs` -> `gateway/` (unified SupraFlo submit/ID gateway).
  Import-path lines only; barrel + gateway/adapters barrels export
  them; 40 caller/test files rewired, census pins repointed not
  weakened.
- Stay, product-owned (11): analyze/analyzePipeline,
  enrich/enrichPipeline, generate/generatePipeline,
  chainPipeline, optionsChainPipeline, optionsPipeline,
  researchPipeline, screenerPipeline. These compute product
  semantics (rule sets, rendering, screen/options/research
  composition); SupraFlo executes them, it does not own them.
  Their capability-home moves belong to their owning lanes
  (screener CEO #5828; definitions-to-seeds under #7827
  items 1-6 / #7951-#7956), filed as remainder on #7948, not
  crossed here. Deep SupraFlo imports in enrich/research/
  screener job files rewired to the `@supra/flo` barrel.
- Adjacent *Jobs already in capability homes (8, verified, no
  move): SupraPub deliver/deliverPipeline, SupraTap
  feed/feedPipeline + seeds/feedJobs, SupraReg catalogue/jobs,
  SupraTik core/jobs + gateway/jobs.
- `src/client/scheduledOptionsManager/systemJobs.ts` discrepancy
  resolved: client-only derived view of the one externalized
  catalogue (`supra/supraflo/core/jobCatalogue.ts`); no server duplicate
  exists. It stays client UX, pinned by
  `tests/job_catalogue_5880.test.ts`.
- Census after slice 6 (composed tree on main 0d4d3a0f2, slices
  3-4 already merged): home 39 -> 42 files; `src/services/` 318
  files; `src/workflows/` 73, `src/agents/` 86. Remaining
  outside: 11 product *Jobs (above), slices 5/7/8.
- Runtime proof (owner addendum 2026-12-20):
  `tests/supraflo_slice6_runtime_7948.test.ts` executes the
  moved executors through the barrel — store.apply for all 5
  storeOf kinds (expected 5, actual 5; counts 101/99/2 each,
  artifact refs recorded), shard advance across three providers
  (1 spec each), SupraFlo submit gateway (exactly 1 workflow
  create), failures by name STORE_ARTIFACT_UNREADABLE and
  supraflo_unknown_job. Owner-Docker/D1 persisted-count proof
  remains the live gate, not claimed here.
## Slice 7 (DO deprecation census + legacy sweep, recomposed onto main ea2acf36c 2026-12-23, supersedes #8071)

- DO census (wrangler.jsonc, re-censused on main ea2acf36c): 10 bound
  classes, all live Think agents with production binding callers
  (binding-name grep counts in src excl. types.ts):
  ORCHESTRATOR_AGENT 111, TRADING_AGENT 31, SCHEDULED_AGENT 29,
  PAYMENTS_AGENT 15, SANDBOX_AGENT 13, AI_SEARCH_AGENT 12,
  RESEARCH_AGENT 11, SLACK_AGENT 7, BROWSER_AGENT 6, TICKER_AGENT 5. None is
  zero-caller; no binding/migration removal this slice — removal per
  class requires its deterministic extraction + caller cutover first
  (CDO #7918 data, CBO #7848, CEO #5828 screener, COO #7904
  orchestrator/SupraTik). Already deleted+unbound: OptionsScannerMCP
  v16, SessionStore v17, ScreenerAgent v18, ReportAssetAgent v19
  (pin: tests/supraflo_do_legacy_slice7_7948.test.ts).
  ScreenerAgent file remains as static A2A shell (src/a2a/index.ts
  caller), CEO #5828 — not crossed. ScheduledAgent is thin delegate
  shell over @supra/tik; alarm/RPC still executes in DO until COO
  firer/alarm/host cutover (#7604/#7605/#7607) — named blocker.
- Legacy sweep: exact-import census of all 65 deprecated-named files
  (prod/deprecated/test importers): 34 zero-import, 31 still imported
  (incl. 10 CSS live-imported, data/schemaComponent catalogue family
  41 prod importers for doCatalogue, migrationRunner, supratik
  orchestratorDelegation 4 prod). Archived this slice (zero importers
  both ways, SupraFlo-owned): screenerWorkflow.deprecated.ts,
  screenerWorkflowFlow.deprecated.ts -> archive/src/workflows/
  (pure git rename, pins updated to archive/absent, not weakened).
- Census after slice 7 (composed tree on main ea2acf36c, slices 1-4
  and 6 merged, #8250 DO-exit landed): home 42, workflows 73->71,
  agents 86, services 318; legacy deprecated-named in src 56->54
  (29 .ts + 2 .tsx + 20 .css + 3 .json); archive 314 files.
- Remaining 54: still-imported need caller extraction first;
  zero-import other-lane/pin-owned files archive only with owning
  lane or as filed sub-issues under #7948, never parallel (slice 8
  carries the next sweep).
- Runtime proof (owner addendum): tests/supraflo_do_legacy_slice7_7948
  executes feed->analysis->store x 4 units through home
  planRun/planNext/resumeUnits/checkpointFromStageRows: expected
  12 entries/13 attempts/12 completed rows/1 named failure
  (slice7_injected_failure:u3, resumed exactly) — actual matches,
  0 never-attempted.
## Slice 5 (orchestrator/pipeline/workflows, recomposed onto main 1f58a69db 2026-12-23, supersedes #8271 and #8150)

- Coordinate COO #7904: closed/merged 2026-12-20 (Orchestrator onStart
  evacuation, empty onStart) — no live overlap; this slice moves the
  deterministic pipeline/dispatch/workflow-residency code out of
  `src/agents/` + `src/workflows/` + `src/services/` into the home.
  The OrchestratorAgent DO class itself stays a thin Think wrapper
  (SupraRSI/agent home, slice 7 DO census owns binding removal);
  SupraTik schedule surfaces in `src/agents/orchestrator/` stay COO.
- Moved (20): pipeline, scheduledTasksPipeline, workflowCatalog,
  envStrings, blocks/{blockContract,contractStack,uniformExecution}
  -> core/; pipelineDispatcher, scheduledTasksPipelineGateways,
  pipelineTick -> gateway/; cfWorkflowAdapter, inMemoryWorkflowAdapter,
  createWorkflowPorts, workflowInstanceSeam, orchestrator/runBridge
  -> adapters/; workflowPorts, workflowEventWait,
  workflowCommandEnvelope, legRegistry, blocks/plannerPort -> ports/.
  Imports rewired repo-wide (src+tests), barrel exports added
  (DO-coupled scheduledTasksPipelineGateways/scheduledTasksPipeline not
  barrelled). Old-path references in src/tests: 0.
- Legacy (2 archived, zero callers both ways, @deprecated stubs):
  workflows/runLedgerQueueTransport and
  agents/orchestrator/runLedgerReconcile ->
  archive/ path-mirrored as .deprecated.ts. Slice-5-scope legacy: 0.
  Remaining .deprecated-named in src: 49 (slice 8 / owning lanes).
- Census after slice 5 (composed tree on main 1f58a69db, slices
  1-4, 6, 7 merged): home 42 -> 62 files; `src/workflows/`
  71 -> 56; `src/agents/` 77 -> 71; `src/services/` 315 -> 314;
  archive/ 353 -> 355.
- Remains outside (not slice-5 SupraFlo-owned): product workflow
  semantics in `src/workflows/` (screen/options/research/saga/payment
  flows, 56 files), jobPipelineEngine and
  *PipelineJobs families in `src/services/` (slice 8 + engine slice),
  OrchestratorAgent + SupraTik/mesh/settings gateway in
  `src/agents/orchestrator/` (COO/SupraTik, slice 7 DO census).
  Capability not done until slice 8 lands and remains = 0.
- Runtime proof: tests/supraflo_home_slice5_7948.test.ts executes the
  moved pipeline executor on a real 4-stage job
  (feed->enrich->analyze->store): first run fails by name
  (slice5_injected_failure:analyze, executions 1/1/1/0), resume
  completes (executions 1/1/2/1, 4/4 stages completed, ledger record
  completed, brief restored) — expected equals actual. Moved
  workflow catalogue validates (7 families).
## Slice 8 (agents/services/workflows remainder + legacy sweep, recomposed onto slices 1-7 merged tree 2026-12-23, supersedes #8151)
- Moved into home (26): engine/stage core from src/services
  (jobPipelineEngine, jobPipelineControlFactory, jobPipelineSteps,
  jobPipelineEvents, jobPipelineDeadLetter, agenticStageControl,
  workflowStageSchedule, workflowLifecycle, stageChain,
  stageInMemoryExecution, stageTimeouts, jobStageEvents,
  jobStageStatus, pipelineChains, discreteJobDispatch,
  discreteJobExecutors, discreteJobResidency, pipelineJobResidency,
  asyncJobGate, jobCatalogueResolution -> core/); stage families
  analyze/chain/generate/options PipelineJobs + jobPipelineWorkflowFlow
  -> adapters/; orchestrator pipelinePolicySettings -> config/.
  (pipeline/pipelineDispatcher/scheduledTasksPipelineGateways/runBridge
  and workflows residency already moved by slice 5.) Importers
  rewired repo-wide; old-path import references verified on the
  composed tree.
- Legacy archived (34): zero-prod-importer .deprecated files
  (exact-import census) + cascade + test-only meshResearchGateway,
  feedsFamily, startScheduledShardedChain -> archive/ path-mirrored.
  Legacy deprecated-named in src 54 -> 21.
- Census after slice 8 (composed tree, slices 1-7 merged): home
  62 -> 88 files; workflows 56 -> 54, agents 80 -> 74, services
  317 -> 292; archive 316 -> 350.
- Remaining legacy 21, all prod-imported live code: client
  CSS/panel 12, data/schema+migration 8, SupraTik
  orchestratorDelegation 1. Caller extraction / canonical rename
  per owning lane; filed as sub-issue #8142 under #7948, never parallel.
- Remaining SupraFlo-owned outside home, itemized + filed:
  DO agent classes 10 bound none zero-caller (#8143);
  services enrich/research/screener/optionsChain PipelineJobs +
  shardExecutors (#8140); workflows product-family flows/blocks
  options/saga/payment/screener/research/stock (#8141); records
  ledger services workflowRuns/jobRunRecords/runLedger* (#8144);
  orchestrator remainder #8139. All parented under #7948.
  Not zero; no claim otherwise.
- Runtime proof: tests/supraflo_home_slice8_7948 executes moved
  JobStepRegistry record step through home planner/checkpoint,
  feed->analysis->store->serve x 5 units: expected 20 planned
  entries / 21 attempts / 20 completed rows / 1 named failure
  (slice8_injected_failure:u4, resumed exactly) / 0
  never-attempted — actual matches.

## Legacy archive evidence (#8142, SupraOne/deprecation-process §10) — 28 archived in #8339

Regression check 2026-12-23 on current main: 28 src files archived
path-mirrored in #8339 are absent from `src/` and present under
`archive/`; only 3 carried a generic `superseded-by:` marker and none
carried a per-file §10 record. This section is the durable record;
the PR body carries the same records. Marker correction only:
each archived file now carries the machine-checkable
`superseded-by: <exact successor path>` (JSON files as a
`"superseded-by"` key, keeping valid JSON). Remaining legacy in
`src/` was 21 live-imported files (11 CSS, 8 CDO data/schema,
1 COO SupraTik orchestratorDelegation, ScheduleRunLedgerPanel),
tracked #8142. Update #8371 (2026-12-23): ScheduleRunLedgerPanel
test coverage migrated to WorkflowRunsPanel and the panel archived
(record at end of this section); remaining legacy in `src/` is
exactly 20, pin ratcheted 21 -> 20 in the same PR.

### Retention records (generator / errorCatalog)

- Generator `generate-options-catalog.deprecated.ts`: retained in
  `archive/` as record only, DO NOT RUN/IMPORT. Its header's
  "kept in case it is ever needed again" is NOT a fallback: archive
  is the record, never a bridge (deprecation-process §5). If
  regeneration is ever needed it is re-implemented in the successor
  home under a new issue. Live source is the 73 canonical JSON
  definitions seeded to D1.
- errorCatalog `errorCatalog.deprecated.json`: retained frozen as
  record only, never imported. Live successor
  `src/outcomes/outcomeCatalog.json` preserves all 22 old codes
  (verified 22/22 this PR) via legacyAliases; stored rows resolve
  at read time, never rewritten.

### CSRF approver gap (security code, §10)

Proposer: #CAIO-quns (#7387 deprecation, #8339 archive). Named
approver different from proposer: NONE FOUND in evidence searched
2026-12-23 — #7387 issue has 0 comments, the deprecations ledger
entry (2026-12-08) names no approver, the archived header names
none. `docs/supra/supraone.md` §4 records a CISO flag on the
SupraSec CSRF archive, which is a flag, not an approval signature.
Gap remains open for a named approver ≠ proposer to sign this
record; it is not filled by assertion here.

### Retired test

Archival record: archive/tests/iaaa_csrf_3113.deprecated.ts
- Successor: tests/csrf_hono_ingress_7387.test.ts
- Equivalence: successor tests the live Hono ingress gate (cross-origin form POST 403, safe methods, bearer pass, exempt paths, PUT/PATCH gated, no csrf_token minted, quota-save regression); the archived file unit-tested the retired double-submit module only
- Consumed: successor runs against worker.fetch ingress in CI
- Zero callers: archived test imported the removed @supra/sec/throttle/csrf.deprecated path — that import is gone from tests/ with this rename; no src importer
- Data: none
- Survivor decision: ingress contract test survives over retired-module unit test; coverage moved, not weakened
- Identical copy: git rename + marker header line only
- Rollback: revert this PR; trigger: successor test proven non-equivalent
- Deprecated by: #CAIO-quns, #8142 (module retired #7387)
- Observation window: successor live since #7387 (2026-12-08)
- Docs: this census section

### Per-file §10 records (28)

Archival record: archive/src/client/FeedsPanel.deprecated.tsx
- Successor: src/client/WorkflowJobsPanel.tsx
- Equivalence: Owner 2026-12-11 one run place, no Feeds page (#7523); difference accepted: stored-index Feeds page removed, jobs run/view in WorkflowJobsPanel
- Consumed: WorkflowJobsPanel live client panel (router-wired)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; feed job definitions/status remain seeded/served, no data in panel
- Survivor decision: WorkflowJobsPanel survives over FeedsPanel (one run place)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7523 as in file header
- Observation window: deprecated before #8339 archive; successor live in client
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/agentsPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Sheet had no rules remain; ui-* utilities + tokens.css replace it (#5178)
- Consumed: primitives.css+tokens.css imported once by src/client/main.tsx; AgentsPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive over per-panel sheet
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired in place before archive; successor live
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/apiKeysPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-meta/ui-mono/ui-danger/ui-grow + Card/Flex/Notice primitives (#5178)
- Consumed: main.tsx imports primitives/tokens; ApiKeysPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/catalog/index.deprecated.ts
- Successor: src/supra/suprareg/client/index.ts
- Equivalence: Barrel re-exported suprareg catalogApi/strategyCatalogView; @supra/reg/client barrel is same surface (#7558)
- Consumed: live importers of @supra/reg/client in src/client (EquityHub, PatternsPanel, OptionsResearchPanel et al.)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; catalog data in D1/file definitions
- Survivor decision: SupraReg client barrel survives over client-local barrel
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7558 as in file header
- Observation window: zero importers at deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/dataProvidersPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-link/ui-mono/ui-meta/ui-scroll-frame etc. (#5178)
- Consumed: main.tsx primitives/tokens; DataProvidersPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/docsAndReports.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-page-frame/ui-link/ui-mono/ui-scroll-frame etc. (#5178)
- Consumed: main.tsx primitives/tokens; DocsAndReportsPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/feedsFamily.deprecated.ts
- Successor: src/client/WorkflowJobsPanel.tsx
- Equivalence: Stored-index family filter had no UI consumer (#7523); chain: FeedsPanel.tsx successor itself retired to WorkflowJobsPanel, dropdowns over seeded job list
- Consumed: WorkflowJobsPanel live; GET /api/data-providers feedJobs served
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; family declared by server catalog
- Survivor decision: one Jobs surface survives over family projection
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7523 as in file header
- Observation window: deprecated 2026-12-11, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/iaaaAdminPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Last consumers moved to ui primitives only (#6164 A3, named in IaaaAdminPanel.tsx); bespoke selectors retired, difference accepted
- Consumed: main.tsx primitives/tokens; IaaaAdminPanel/ServiceUserSection/AdminQueueWipePanel/PolicyProposalsPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/loggedInUsersPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Layout/text from Stack/Flex/Card+ui-meta, no bespoke class remains (#6164 A3)
- Consumed: main.tsx primitives/tokens; LoggedInUsersPanel/BootstrapProposalsPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/mcpEndpointsData.deprecated.ts
- Successor: src/client/mcpCatalog.ts
- Equivalence: Served MCP catalogue GET /api/mcp/catalog (src/mcps/openaimp/catalog.ts) read via mcpCatalog.ts; REST entries moved verbatim to src/client/restEndpointsData.ts (#6438)
- Consumed: mcpCatalog/restEndpointsData live client modules with src importers
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: catalogue data served from registry, not static file; retained there
- Survivor decision: served catalogue survives over static metadata
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #6438 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/options/strategyLibrary.deprecated.ts
- Successor: src/supra/suprareg/client/strategyCatalogView.ts
- Equivalence: Version-stamped cached view over GET /api/catalog/entries?kind=options, canonical JSON in D1 (#7543); census tests/options_catalog_census_7543
- Consumed: @supra/reg/client consumers (OrderTicketPanel, ScannerPanel, StrategyDiscoveryPanel et al.)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: 73 canonical definitions in src/supra/suprares/assets/options/strategies/*.json seeded to D1
- Survivor decision: canonical JSON+D1 survives over hand-written library
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/roleGrantsPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Stack/Flex/Card+ui-meta only, no bespoke class remains (#6164 A3)
- Consumed: main.tsx primitives/tokens; RoleGrantsPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/serviceTokensPanel.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: Stack/Flex/Card/Notice+ui-meta/ui-mono; fieldset becomes Stack+strong label, named difference (#6164 A3)
- Consumed: main.tsx primitives/tokens; ServiceTokensPanel on primitives
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178/#6164 as in file header
- Observation window: consumers migrated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/workflowRuns.deprecated.css
- Successor: src/client/components/ui/primitives.css
- Equivalence: No rules remain; ui-* utilities+tokens (#5178)
- Consumed: main.tsx primitives/tokens; WorkflowRunsPanel no longer imports sheet
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none
- Survivor decision: ui primitives survive
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #5178 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/data/strategyProfilePorts.deprecated.ts
- Successor: src/supra/suprares/ports/strategyProfilePorts.ts
- Equivalence: Same port contract in SupraRes home, import via @supra/res barrel (#7402 S3)
- Consumed: successor in capability home with live src references
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: per-user strategy profile data unchanged, owned by SupraRes ports/adapters
- Survivor decision: capability home survives over src/data copy
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7402 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/errors/errorAspects.deprecated.ts
- Successor: src/outcomes/outcomeAspects.ts
- Equivalence: Outcome resolver supersedes error aspects (#2381); businessMessage to UI, technicalDetail to logs preserved
- Consumed: outcomeAspects imported across src (actors, agents, client panels)
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: error codes preserved in outcomeCatalog.json legacyAliases (22/22, verified this PR)
- Survivor decision: outcome catalog/aspects survive over error catalog
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #2381 as in file header
- Observation window: long-retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/errors/errorCatalog.deprecated.json
- Successor: src/outcomes/outcomeCatalog.json
- Equivalence: Failure entries renamed 1:1, fields preserved verbatim; stored rows never rewritten, legacyAliases resolve at read (#2381); verified 22/22 old codes present in successor
- Consumed: outcomeCatalog consumed via outcomeAspects across src
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: RETAINED as archive record only (see retention note); live data in outcomeCatalog.json, owner outcomes module
- Survivor decision: outcomeCatalog survives; errorCatalog retained frozen, never imported
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #2381 as in file header
- Observation window: long-retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/server/catalog.deprecated.ts
- Successor: src/supra/suprareg/index.ts
- Equivalence: Barrel re-exported deprecated handler; @supra/reg barrel is the one surface (#7558), zero importers
- Consumed: platformApp registers catalog routes from @supra/reg
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: none; catalog data in D1
- Survivor decision: SupraReg barrel survives over server-local barrel
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7558 as in file header
- Observation window: zero importers at deprecation
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/server/routes/handlers/catalog.deprecated.ts
- Successor: src/supra/suprareg/api/catalogRoutes.ts
- Equivalence: v2 Hono/Zod/OpenAPI catalog routes registered in src/api/v2/platformApp.ts (#7558); no bridge/delegation route
- Consumed: registerCatalogRoutes(app) live in platformApp
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: catalog entries/definitions in D1 via CatalogService
- Survivor decision: v2 routes survive over legacy handler
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7558 as in file header
- Observation window: zero importers, census-pinned before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/services/researchStructureArms.deprecated.ts
- Successor: src/services/researchPipeline.ts
- Equivalence: Generic catalog-driven builder replaces ten hand-written arms; definitions in canonical JSON, vocabulary in SupraRes strategyVocabulary (#7543)
- Consumed: researchPipeline live with many src importers
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: structure definitions in canonical JSON/D1
- Survivor decision: catalog-driven builder survives over hand-written arms
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/shared/optionsStrategyVocabulary.deprecated.ts
- Successor: src/supra/suprares/core/strategyVocabulary.ts
- Equivalence: Vocabulary derived from canonical entries by buildOptionsStrategyVocabulary (#7543; header's src/shared/catalog home has since moved to SupraRes core)
- Consumed: strategyVocabulary consumed by researchPipeline et al.; tests/suprares_core_convergence_8007
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: canonical JSON definitions are source
- Survivor decision: derived vocabulary survives over hand-maintained vocabulary
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprares/assets/options/strategies/long_call.deprecated.json
- Successor: src/supra/suprares/assets/options/strategies/leaps_call.json
- Equivalence: Owner merge 2026-12-10: leaps_call survives long_call (DTE parameters), content merged, no alias map; tests/options_catalog_json_7542 pins pair
- Consumed: leaps_call.json among 73 canonical definitions seeded/served
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: definition content merged into leaps_call.json; loser id retired, retained archive record
- Survivor decision: leaps_call survives long_call (decided merge)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: deprecated tombstone before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprares/assets/options/strategies/short_put.deprecated.json
- Successor: src/supra/suprares/assets/options/strategies/cash_secured_put.json
- Equivalence: Owner merge 2026-12-10: cash_secured_put survives short_put (marginOrCollateral parameter), no alias map; tests/options_catalog_json_7542 pins pair
- Consumed: cash_secured_put.json among 73 canonical definitions
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: content merged into cash_secured_put.json; loser id retired
- Survivor decision: cash_secured_put survives short_put (decided merge)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: deprecated tombstone before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprares/migration/generator/generate-options-catalog.deprecated.ts
- Successor: src/supra/suprares/assets/options/strategies/leaps_call.json
- Equivalence: One-time slice-1 generator (#7542/#7543); its output, the 73 canonical JSON definitions, is the source now (marker names one representative; successor set is the whole strategies directory)
- Consumed: canonical JSON set seeded to D1 and served via catalog API
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: RETAINED as archive record only (see retention note); generated data lives in canonical JSON/D1
- Survivor decision: canonical JSON survives over generator; generator never re-run
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543/#7558 as in file header
- Observation window: one-time tool, deprecated before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/supra/suprasec/core/throttle/csrf.deprecated.ts
- Successor: src/api/v2/app.ts
- Equivalence: Hono built-in csrf middleware at Worker ingress createIngressApp (#7387); named differences: origin-based not double-submit token, application/json not checked by middleware (CORS preflight covers), csrf_token cookie no longer minted; tests/csrf_hono_ingress_7387 covers negative/safe/bearer/exempt/PUT-PATCH/no-mint
- Consumed: createIngressApp live ingress for v2+main routes; quota panel save regression case in successor test
- Zero callers: 1 test importer remained (tests/iaaa_csrf_3113.test.ts via @supra/sec alias) — archived path-mirrored in this PR, successor tests/csrf_hono_ingress_7387.test.ts; stale registry occupant in src/supra/suprasec/registry.ts removed in this PR; 0 production importers
- Data: no data; session cookie unchanged
- Survivor decision: framework middleware survives over custom gate (framework over custom)
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7387 as in file header
- Observation window: deprecated 2026-12-08, successor live since, archived #8339; security code — approver gap named below
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/trading/options/strategies/catalog.deprecated.ts
- Successor: src/trading/options/strategies/catalogRuntime.ts
- Equivalence: Canonical JSON definitions loaded into D1 via CatalogService, served by catalog API, registry built by catalogRuntime (#7543)
- Consumed: catalogRuntime live registry builder; catalog API served
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: 73 canonical JSON definitions in SupraRes assets, seeded to D1
- Survivor decision: canonical JSON+D1 survives over hand-written registry
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/trading/setupCatalogOptionsFamilies.deprecated.ts
- Successor: src/supra/suprares/assets/options/strategies/call_debit_spread.json
- Equivalence: Family content lives in canonical entries' details.collections[] (defined_risk_spread/pmcc; marker names one representative entry, successor set is the strategies directory) (#7543)
- Consumed: canonical entries seeded/served; collections present in strategy JSON
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: collections data in canonical JSON/D1
- Survivor decision: canonical collections survive over setup-catalog families
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #7543 as in file header
- Observation window: slice-2 deprecation, archived #8339
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/workflows/startScheduledShardedChain.deprecated.ts
- Successor: src/workflows/runStockScreenViaEngine.ts
- Equivalence: Scheduled sharded chain on the one engine via submitStockScreenViaEngine (#4280); ScheduledTasksService submits through engine seam jobId=chainId
- Consumed: scheduledTasks.ts live caller of submitStockScreenViaEngine
- Zero callers: 0 importers in src/tests/scripts/config/public at census 2026-12-23 (references are census/pin/comment/archive-path literals only); archived file imports/owns nothing live
- Data: run/ledger data in engine records, unchanged
- Survivor decision: one engine survives over bespoke chain start
- Identical copy: yes — pure rename in #8339 (git rename, marker header only where added); this PR adds only the machine-checkable superseded-by marker line/key
- Rollback: revert #8339 (or this PR for marker) restores src path; trigger: successor proven non-equivalent in production
- Deprecated by: archived by #CAIO-quns in #8339 (#7948 slice 8); deprecation #4280 as in file header
- Observation window: retired before archive
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/supra/supraflo.md slice-8 mapping (#8339)

Archival record: archive/src/client/ScheduleRunLedgerPanel.deprecated.tsx
- Successor: src/client/WorkflowRunsPanel.tsx
- Equivalence: one ledger on Workflows (#7523, owner 2026-12-11); linkage (job/async/schedule/workflow, null as dash), family/trigger/reports filters, options Symbols/Actionable columns, OODA/Opportunity Hunt trigger buttons, masked account binding, documents columns and Details dialog all live in the successor. Test coverage migrated, not weakened: run_ledger_trigger_buttons_6157, run_ledger_filters_4262 (family/trigger), run_ledger_reports_fold_4262, run_ledger_newest_row_6926, run_ledger_options_columns_4332, account_binding_records_5102, schedule-3121-3605-ledger-links, schedule-3121-3650-ledger-undefined-jobid, schedule-3121-s2-parity, stock_copilot_sync_tools_3624, scheduler_copilot_surface_3122, typed_client_migration_7390. Named differences accepted: one row per run newest-first (no per-job collapse), no per-kind live counts on filter pills, filter selection refetches with family= instead of writing kind= to the URL, job click filters in place (Showing runs for) instead of run=<id> navigation (old address redirects to job=<id>).
- Consumed: WorkflowRunsPanel mounted in src/client/Chat.tsx (Workflows) and src/client/chat/SchedulerCopilotSurface.tsx; canonical GET /api/workflow-runs
- Zero callers: 0 src importers before archive; after test migration 0 importers/refs in src/tests/scripts/config/e2e except archive-path literals in census/evidence/tab-wiring pins; archived file imports/owns nothing live (archive excluded from build/tests)
- Data: none; run records unchanged in D1, read through canonical workflow-runs
- Survivor decision: WorkflowRunsPanel (one ledger) survives over the Schedules second ledger (owner #7523)
- Identical copy: yes — git rename, marker header lines only
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, deprecated #7523 (2026-12-11), archived #8371 (2026-12-23)
- Observation window: deprecated since 2026-12-11, successor live since #7523; archived 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

### Final 20 batch cutover records (#8142, 2026-12-23)

Archival record: archive/src/client/accountPanels.deprecated.css
- Successor: src/client/accountPanels.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 19 before = 19 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/accountPanels.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/agenticWalletPanel.deprecated.css
- Successor: src/client/agenticWalletPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 32 before = 32 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/agenticWalletPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/options/optionsResearch.deprecated.css
- Successor: src/client/options/optionsResearch.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 151 before = 151 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/options/optionsResearch.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/options/strategyDiscovery.deprecated.css
- Successor: src/client/options/strategyDiscovery.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 707 before = 707 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (12 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/options/strategyDiscovery.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/optionsResearch.deprecated.css
- Successor: src/client/optionsResearch.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 148 before = 148 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/optionsResearch.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/portfolioRiskPanel.deprecated.css
- Successor: src/client/portfolioRiskPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 46 before = 46 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/portfolioRiskPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/reports.deprecated.css
- Successor: src/client/reports.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 58 before = 58 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (5 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/reports.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/scannerPanel.deprecated.css
- Successor: src/client/scannerPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 79 before = 79 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/scannerPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/stockCopilotPanel.deprecated.css
- Successor: src/client/stockCopilotPanel.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 13 before = 13 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (6 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/stockCopilotPanel.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/styles.deprecated.css
- Successor: src/client/styles.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 1844 before = 1844 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (21 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/styles.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/client/workflowsHub.deprecated.css
- Successor: src/client/workflowsHub.css (canonical live home, CSS 11 #8368 (CPO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 147 before = 147 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (4 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/client/workflowsHub.deprecated.css; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

AOP note (#8142 publish): canonical data/schema homes convert moved raw `throw new Error(` to cataloged `BusinessError` (extends Error, messages unchanged, Policy Gate m1) — the only body delta beyond the header in migrationRunner, migrations/index, d1Catalogue, doCatalogue, ormCatalogue, recreateRunner, remainderCatalogue; archived copies remain original + marker.

Archival record: archive/src/data/migrationRunner.deprecated.ts
- Successor: src/data/migrationRunner.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 151 before = 151 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (56 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/migrationRunner.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/migrations/index.deprecated.ts
- Successor: src/data/migrations/index.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 9 before = 9 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (146 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/migrations/index.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/d1Catalogue.deprecated.ts
- Successor: src/data/schemaComponent/d1Catalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 24 before = 24 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (5 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/d1Catalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/doCatalogue.deprecated.ts
- Successor: src/data/schemaComponent/doCatalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 25 before = 25 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/doCatalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/ormCatalogue.deprecated.ts
- Successor: src/data/schemaComponent/ormCatalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 16 before = 16 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (8 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/ormCatalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/recreatePlanner.deprecated.ts
- Successor: src/data/schemaComponent/recreatePlanner.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 20 before = 20 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (1 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/recreatePlanner.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/recreateRunner.deprecated.ts
- Successor: src/data/schemaComponent/recreateRunner.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 207 before = 207 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (2 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/recreateRunner.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/data/schemaComponent/remainderCatalogue.deprecated.ts
- Successor: src/data/schemaComponent/remainderCatalogue.ts (canonical live home, data/schema 8 #8369 (CDO))
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 26 before = 26 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (6 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/data/schemaComponent/remainderCatalogue.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md

Archival record: archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts
- Successor: src/supra/supratik/adapters/orchestratorDelegation.ts (canonical live home, SupraTik 1 #8370 (COO); decisions #7215/#7614/#7615 remain tracked for the per-method successor cutovers, not blocking the canonical-home rename)
- Equivalence: body unchanged byte-for-byte below the header (same line count, header replaced in place); selectors/exports identical by construction (brace/rule count 16 before = 16 after); visual/behaviour parity, no gate/test/pin weakened
- Consumed: every importer rewired to the canonical path in this PR (5 referencing files in src/tests after cutover, by exact basename census); import-graph refs to the deprecated path in src/tests/config/scripts = 0 outside archive/formerly-header literals
- Zero callers: 0 importers of archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts; archived copy imports/owns nothing live (archive excluded from build/tests)
- Data: none moved; D1 schema/FKs unchanged (no FK removal, no migration renumbering)
- Survivor decision: canonical non-deprecated home survives; future migration into ui primitives / Drizzle / per-method successors stays on owning-lane issues and is not claimed done
- Identical copy: yes — archive copy is the original file plus one superseded-by marker line
- Rollback: revert this PR; trigger: successor proven non-equivalent in production
- Deprecated by: #CAIO-quns, archived #8142 batch (2026-12-23, owner direction batch all 20 in one PR)
- Observation window: rename-only deprecation since #5178/#6118/#7606 with live importers throughout; cutover 2026-12-23
- Docs: docs/plans/supraflo-migration-7948-census.md (this record), docs/architecture/transition/deprecations.md, docs/supra/supraflo.md, docs/architecture/design/supraflo-design.md, docs/supra/supraways/supraflo-supraway.md
