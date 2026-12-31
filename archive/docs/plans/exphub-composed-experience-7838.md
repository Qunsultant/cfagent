<!-- superseded-by: docs/plans/supraexp-plan.md — combined into the one SupraExp plan 2026-12-23, owner direction. Preserved identical below; prior plan continues to exist as record. -->
# ExpHub Composed Experience — Slice 1: measured inventory + foundation design (#7838)

Status 2026-12-17: Slice 2 built on fresh main (9237dcb0) at owner
direction "build the generated UI now, merge after" — stack Fluent seam
#7799 + foundation #7840 rebased, generated run form + opportunities/
all-symbols tables on the screener surface, consumer composition.
Inventory accounting is 114 sections, 82 generated / 32 custom (§9
correction). Row schemas remain untyped loose objects on fresh main;
columns derive from returned keys until typed rows land.

Owner direction 2026-12-16 (Ceos): Fluent + schema-generated sections combined
with custom sections + persona composition (consumer/tenant/platform/admin) as
configuration over one surface registry. Stock Screener first, consuming
CTO-mbshr's real stock-screener API/MCP (#7835, PR #7836). No page-by-page
custom UX. No documentation-only PRs — this plan rides the Slice 2 code PR.

Verified 2026-12-16 against fresh `origin/main` `513d70e99c` (#7826) and
PR #7836 head `8c7713fc` (open, held for merge tap, not merged, 2 checks red).

## 1. Surface inventory (fresh main)

Sources: `src/supra/supraexp/config/nav-config.json`, `src/client/routes.ts`,
`src/client/navConfig.ts`, `src/client/Chat.tsx` (`TAB_CONTENT`/`SHELL_CONTENT`),
`src/client/router.ts`. No Fluent/Stock-Screener-v2 route on main yet
(PR #7799 unmerged).

| Layer | Count |
|---|---|
| Registry routes | 47 (28 with `navEntry`, 19 without) |
| Live top-level surfaces | 39 (TAB_CONTENT 20 + SHELL_CONTENT 3 + retained TradeHub 16) |
| Redirect-only route ids | 8 |
| Built left-nav top items | 26 (18 registry + 8 hard-coded synthetic in `navConfig.ts:100-207`) |
| Sub-menu items | 105 (21 parents; 99 attached in built nav) |
| Nav-availability ids | 125 |
| Unique nav URLs | 130 |
| Deep-link sub-tab values | 157 (31 surfaces) |

**Classification (consumer = research + execution + own-account only; no
schedules/workflows/jobs/run records):**

- Top-level (39): **consumer 21, tenant 6, platform 6, admin 6.**
- Sub-menus (105): **consumer 42, tenant 11, platform 15, admin 37.**

Consumer top-level: stock-hub, options-screener, options, assets-hub,
goal-screen, scanner, chat, autopilot, trading, order, orders, portfolio,
ledger, voice, docs, reports, track-record, billing, checkout, payments,
nav-settings.
Tenant: omnichannel, marketing-hub, product-hub, data-hub, audit-vault,
schedules.
Platform: workflow-runs, workflow-catalog, workflows, agents, search, review.
Admin: platform-admin, security-hub, endpoints, observability, revenue,
payment-assurance.

Mixed parents exist and prove per-surface (not per-page) classification is
required: billing (3 consumer / 9 admin sub-views), schedules (tenant list,
platform runs, admin queue/DLQ/flags), search (2 consumer / 6 platform /
1 admin), security-hub (6 admin / 2 consumer), platform-admin (6 admin /
2 tenant), data-hub (2 tenant / 1 consumer / 1 admin). Full per-surface table
with rationale is in the Slice 1 inventory report; it becomes the seed data
for the surface registry in Slice 2, re-derived by census test, not hand-kept.

Registry gaps found: Settings views (broker/data-provider/display/ticker/
navigation) absent from `deepLinkSurfaces`/`subMenus`; 8 synthetic nav items
hard-coded in `navConfig.ts`; `productMenuMapping` empty; **no
class/persona/role field on any registry entry**; `personaDefaults` maps all
four personas to `"alltabs"` — persona mechanism exists, restriction does not.

## 2. Existing mechanisms to reuse (verified in code)

- **Nav registry** `nav-config.json`: routes/sections/subMenus/deepLinks/
  deepLinkSurfaces/hostedIds/personaDefaults/presetKeys. Route fields include
  `id, navGroup, crumb, category, icon, description, url, surface,
  surfaceReason`, optional `navEntry{...}`. This is the seed of the one
  surface registry — extend with `audience` classification, do not build a
  second registry.
- **Persona visibility (not authorization)**: `GET /api/platform/nav-availability`
  returns `visibleTabs` over 125 ids, narrowed by persona default → saved
  preset → product mapping → admin allowance. `NavPersona =
  platform-admin|tenant-admin|paid|non-paid`, classified server-side
  (`classifyNavPersona`, `src/server/routes/nav.ts:220`). Presets in
  `src/client/navPresets.ts` (alltabs/research/trading/payment/marketing/
  platform/minimal/none) are the embryonic composition — replace section-
  computed presets with explicit persona compositions over classified surfaces.
- **SupraReg catalogue** `src/supra/suprareg/catalogue/`: 17 picker kinds,
  105 entries, `{id,kind,shortName,description,capability,lifecycle,
  precedence}`. No surface/persona registration yet — surface registry entries
  register here (new kind) or the nav registry becomes a catalogue projection;
  one registry either way, generated index.
- **SupraSet config** `src/supra/supraset/`: settings-family contract
  `{id,owner,keys,defaults,validate}`, scope global|tenant|login, D1 store,
  gateway + MCP tools. Only 2 families registered (pipeline, quota). Persona
  compositions land as a SupraSet family (versioned config, add/remove =
  config change), replacing nav-config.json + D1 nav-admin/preset stores over
  time.
- **PlatformContext**: canonical shape
  (`src/supra/supraset/core/platformContext.ts`) carries identity
  (tenant/principal/login), environment, brokers, providers, delivery —
  **no role/persona/tier/entitlements field**. Persona reaches the client
  only via nav-availability response (`persona, tier, userClass`). Foundation
  slice adds persona/audience to PlatformContext identity (resolved
  server-side from SupraWho/SupraSec), so shell and gateway read one context.
- **SupraSec authorization**: PDP with 18 permissions, 7 roles
  (platform-admin, tenant-admin, store-operator, workspace-admin, member,
  approver, auditor), scopes, default-deny. Live PEP coverage thin: 10 gates
  in `PEP_GATE_INVENTORY`, conditional enforcement. Audience enforcement
  extends this: surface/gateway classification checked server-side, not menu
  hiding.
- **platformApiClient + OpenAPI/Zod**: typed `openapi-fetch` client over
  `generated/openapi/platformV2.ts` (469 paths), generated from
  `getPlatformOpenApiDocument()` (OpenAPI 3.1, `@hono/zod-openapi`).
  Caveats: many response schemas transitional `.catchall(z.unknown())`,
  generic placeholders remain, only 50 `createRoute(` calls — much surface is
  bridged, not field-level Zod. Schema-generated sections are only as good as
  gateway schemas; tightening row schemas is part of each surface's slice.
- **Fluent seam** (PR #7799 branch `fix/7788-fluent-stock-screener`, worktree
  `~/workspace/cfagent-7788`): `src/supra/supraexp/fluent.tsx` (69 lines) is
  the only `@fluentui` importer, pass-through re-exports (Fluent components,
  our names/props), pin-enforced. Page consumes `@supra/exp` only. Renderer
  library imports join behind this seam.

## 3. CTO stock-screener gateway contract (#7835 / PR #7836)

**Not merged.** PR #7836 open, held for merge tap, auto-merge off, head
`8c7713fc`, base `513d70e99c`, 16 files +2452/−1931, checks: shard 1/4 +
Test & Build [PROD] failing. `src/supra/suprares/gateway/screenerRoutes.ts`
does not exist on main; the 12 paths pre-exist via `marketDataRoutes.ts`,
this PR redefines them. Until merge+deploy, page consumes main's routes
without the new projection/auth guarantees.

**One-definition mechanism**: `SCREENER_OPERATIONS` in
`src/supra/suprares/gateway/screenerRoutes.ts` + strict Zod in
`screenerSchemas.ts` (presets are drizzle-zod projections; userLogin/
tenantId/criteriaJson never on wire). Generates REST registration
(`app.openapi(createRoute(...))`), OpenAPI 3.1 document + checked-in
generated types (469 paths), MCP input schema (shared
`RunStockScreenInputSchema`), and `screenerCatalogue()` — caveat: catalogue
and `mcpInputSchema` field have no consumer except the pin test; no
platformApiClient change in PR. Gateway: auth once (`resolveApiCaller`, session
or tenant service token, caller headers deleted/re-stamped server-side),
audit `screener.<id>`, dispatch to legacy handlers, response projection
through declared schema (undeclared fields stripped). No PlatformContext,
audience, or role fields in the definition.

**API (12 ops)**: POST/GET `/api/market-data/screen` (run/read; universe
enum NASDAQ100|SP100|SP500|RUSSELL2000|ETF|LEV_ETF|ALL; full filter schema;
sync 200 / async 202 jobId+statusUrl), GET/POST `/api/screener/presets`,
DELETE `/api/screener/presets/{id}`, POST `/api/screener/report/regenerate`,
GET `/api/screener/report.pdf|.xlsx|.csv`, GET `/api/screener/latest`,
GET `/api/screener/history`, GET `/api/screener/tasks`. Error envelope
`{error, code?, message?, success?}`.

**MCP**: one tool `run_stock_screen` (scope `mcp:write`), input schema
shared with gateway, catalogue-derived JSON Schema pin-proven. No output Zod
schema (TS-only result type). No MCP tools for presets/latest/history/tasks.

**Gaps for the composed Stock Screener page**:
- Positions: nothing. Schedules: nothing (`tasks` is run ledger, not
  schedules). Page keeps existing positions/schedules gateway until their
  capabilities publish definitions the same way.
- Row typing absent: `opportunities/stocks/allStocks` rows are
  `z.looseObject({})` — no declared symbol/price/score columns. Generated
  table section needs typed row schema; request to CTO lane / ride Slice 3.
- Preset `criteria` is `Record<string, unknown>`; no preset update/get-by-id.
- No async-status poll route (only `statusUrl` string).
- Inherits #7146 latest/history defect until CEO fix lands.

## 4. Schema-renderer recommendation

**Adopt react-jsonschema-form (RJSF core) with native Fluent v9
widgets/templates in the seam** (#7960 supersedes the fluentui-rc theme:
its migration/northstar peer chain forced legacy-peer-deps and broke
Docker npm ci). Imported behind the SupraExp seam.
Fallback JSON Forms (EclipseSource) only if no-custom-renderer constraint
relaxes: it has Material/Vanilla renderer sets only, Fluent would be a
hand-built renderer set.

- Zod path: Zod 4 native `z.toJSONSchema({target:'draft-7', io:'input'})`;
  labels via `.meta({title, description})`; unrepresentable types handled
  explicitly. `zod-to-json-schema` is Zod-3-era, do not use.
- Tables: no form library renders data tables. Derive Fluent `DataGrid`
  column definitions from the same JSON Schema (property order, title,
  format, enum) — schema-metadata consumption, not a custom form renderer.
  Filters are forms; RJSF covers them.
- Longevity, stated plainly: RJSF began at Mozilla (2015), now
  community-maintained (rjsf-team), not giant-backed — cuts against owner
  preference. Mitigation: ~16k stars, 28 releases last year, stable 6.11.1
  (2026-11-05), v7 beta, ~2.2M weekly downloads. JSON Forms is
  EclipseSource-backed, MIT, 3.9.0 (2026-12-07), slower cadence.
  Uniforms/Formily/SurveyJS rejected (no Fluent; stale/small/commercial).
- Cost: Apache-2.0; ~125 kB gzip core+validator (AJV most of it) —
  route-split/lazy-load generated sections. React >=18; v7 floor React 19.2.

## 5. Coarse slice plan — 3 slices total (Ceos correction 2026-12-16)

Coarse-grained, not teeny tiny. Three slices for the whole program.

**Slice 1 of 3 — Foundation: surface registry + persona composition + shell + gates.**
Extend nav registry with `audience` (consumer/tenant/platform/admin) on every
route/sub-menu/deep-link surface, seeded from §1 classification; persona
compositions as SupraSet config family (consumer = research+execution only;
add/remove = config change); shell renders navigation/menus/tabs from the
signed-in persona's composition; synthetic nav items move into registry;
Settings views registered. Gate pins: every surface classified, no hardcoded
menu/tab outside composition, consumer composition contains no
tenant/platform/admin surface, census re-derives denominators. Verify: pin
tests + rendered shell per persona (screenshot in Ceos's Chrome owed; jsdom
alone insufficient).

**Slice 2 of 3 — Stock Screener first consumer composed page on CTO gateway.**
Immediately after foundation, not deferred behind enforcement/admin UI.
Depends: PR #7836 merged (gateway published) + typed row schema for
opportunities (CTO lane or ride-along), #7799 Fluent seam merged or carried.
Page = composition of sections: generated filter form (RJSF Fluent theme
from API-layer Zod schema), generated opportunities table (DataGrid columns
from row schema), generated preset/schedule forms; custom header + Buying
power/Day P&L KPI cards + tab composition (mock layout). Consumes gateway via
`platformApiClient` only. Consumer composition sees KPIs+opportunities+
positions; admin adds run history/tasks/raw payloads. Replaces Stock
Screener v2 pilot and StockHub screener surface — one screener. Verify:
rendered page over real gateway, planted-schema-change proof (filter/table
regenerate without UX code change).

**Slice 3 of 3 — Enforcement + PlatformContext persona + surface conversion.**
Server-side audience enforcement via SupraSec PDP (extend PEP inventory;
consumer principal 403 on tenant/platform/admin gateway, proven per class);
persona/audience into canonical PlatformContext identity (SupraWho port);
surface registry entries registered in SupraReg catalogue (generated index,
one registry); compositions editable via admin UI over SupraSet config with
preview; audit composition changes via SupraAud; remaining surfaces convert
in value order (positions, options screener, order ticket, schedules…):
composed sections (generated default, custom by exception), Fluent in place,
custom primitives shrink-only archived, gateway schemas tightened to
field-level Zod as touched. Consumer composition grows only by configuration.

## 6. Dependencies and risks

- PR #7836 merge tap + 2 red checks (CTO lane); typed row schema gap.
- PR #7799 (Fluent seam + pilot) held in fleet sequence; Slice 3 needs seam.
- #7146 latest/history defect inherited by screener data path.
- Deploy freeze: merged ≠ deployed; rendered verification in Ceos's Chrome
  owed per slice.
- RJSF community maintenance vs longevity preference — accepted with
  mitigation, seam keeps it swappable.

## 7. Canonical lists — SupraReg pickers everywhere (Ceos 2026-12-16)

Universes, indexes, brokers, and defaults come from CEO's canonical SupraReg
catalogue lists/pickers everywhere — registry, composition, shell, and later
screener sections. No hardcoded option lists in new code; schema-generated
forms bind enum/picker fields to SupraReg catalogue lists, and defaults
resolve from catalogue precedence (catalogue paper precedence). Gate pin in
Slice 1 of 3 scans new foundation code for hardcoded universe/broker/index
literals; Slice 2 generated screener sections bind universe/strategy/broker
fields to catalogue pickers, never local arrays.

## 8. Singularity — one home for everything (Ceos 2026-12-16)

Consolidations in Slice 1 of 3: synthetic nav items (8) moved from shell code
into the one surface registry; persona compositions one home in the registry
with SupraSet `persona` family defaults derived from it (no second literal);
persona defaults no longer alltabs-for-everyone — compositions replace that
mechanism for persona starting surfaces. Known duplicate pinned shrink-only:
`platformAdminSections` vs `subMenus["platform-admin"]` (same 8 items, gate
asserts exact equality; removal in Slice 3). Legacy section presets remain
for saved user selections, deprecated in favour of compositions; no new
preset mechanisms. Duplicates touched are consolidated onto one place or
deprecated shrink-only with pins, archived per process — no parallel
mechanisms left standing.

## 9. Stock screener capability inventory (fresh main, 2026-12-16)

57 user-visible capabilities/sections across StockHub views (stocks,
new-screen, presets, patterns, opportunity-hunt, research), ScreenersHub,
and adjacent Reports: **38 schema-generated (66.7%) / 19 custom (33.3%)**;
core screener (stocks+new-screen+presets) 27 sections, 19 generated
(70.4%). Generated share drops to 63.2% without typed row schema for
standouts/all-stocks tables — typed rows are a Slice 2 prerequisite.
Every capability must be preserved in the composed model; strict-schema
stripping is the main preservation risk (delivery envelope, patternRef,
provider claims, extra criteria keys, partial/quoteTrace/csvKey/
historyLimit must survive CTO gateway projection).

CTO #7836 covers: POST/GET screen (1 of 3 run endpoints today — broker/
broker variants are a consolidation decision), presets GET/POST/DELETE,
report regenerate + PDF/XLSX/CSV, latest. In contract, no UI today:
history, tasks (admin composition), MCP run_stock_screen.
GAP gateway beyond the 12: schedules create; catalog entries/definitions/
status (patterns); opportunity-hunt run/report/PDF + ledger; market-data
research/quote/fundamentals/bars/snapshot/compare; reports
replay/pending/confirmations/runs/semantic-search; audit; tenant
providers; commercial pricing/offer/check-payment; trading reports
email/webhook, slack test, voice turn. Slice 2 keeps existing gateway for
gap capabilities until their capabilities publish definitions the same
way; no capability is dropped. Positions/KPI cards do not exist today
(mock-only) — new custom sections in Slice 2. Singularity debt:
ScreenersHub stock helpers duplicated verbatim in StockHub — consolidate
in Slice 2.

### Itemized verification (2026-12-16, fresh origin/main f7fbf150)

**Correction: 57 / 38 / 19 does not reconcile at section granularity.**
Itemized count: **114 section-occurrences — 82 generated / 32 custom
(71.9% generated)**. Core stocks+new-screen+presets reconciles exactly
(27, 19 generated). Patterns/hunt/research = 51 (33/18);
ScreenersHub+adjacent Reports = 36 (30/6). §9 evidently grouped
Research/Reports far more coarsely. Preservation checklist is this
114-row list (shared components counted once in core; cross-surface
duplicates such as pending queue, replay, artifact downloads,
regenerate, UpgradeOffer appear per surface and are consolidation
candidates). Generated share conditional on typed row schemas.

| # | Capability | Where | G/C | CTO #7836 gateway / GAP |
|---|---|---|---|---|
| 1 | Morning digest run summary + per-run cards | stocks, MorningDigest.tsx | C | latest/history data; composition client-side |
| 2 | Held-for-review list + queue link | stocks, MorningDigest.tsx | G | GAP reports pending |
| 3 | Autonomous run history selectable list, polling | stocks, StockHub.tsx | G | GET latest/history |
| 4 | Selected run detail outcome header | stocks, StockHub.tsx | G | GET latest/history |
| 5 | Export toolbar CSV/JSON/PDF/XLSX + regenerate | stocks, ScreenerResultsView.tsx | G | report.pdf/.xlsx + regenerate; CSV/JSON client |
| 6 | Standout opportunities sortable table | stocks, ScreenerResultsView.tsx | G | screen/latest/history, typed rows required |
| 7 | All screened symbols table | stocks, ScreenerResultsView.tsx | G | screen/latest/history, typed rows required |
| 8 | Run diagnostics partial/quoteTrace/failed banners | stocks, ScreenerResultsView.tsx | C | fields must survive projection |
| 9 | Run-detail artifacts PDF/XLSX/CSV status | stocks, RunDetailView.tsx | G | report.pdf/.xlsx/.csv |
| 10 | Run-detail patternRef + guardrail qualifications | stocks, RunDetailView.tsx | C | fields must survive projection |
| 11 | Replay persisted report | stocks, RunDetailView.tsx | G | GAP reports replay |
| 12 | Delivery status/confirmations list | stocks, RunDetailView.tsx | G | GAP reports confirmations |
| 13 | Navigation cards new screen / provider health | stocks, StockHub.tsx | C | GAP tenant providers |
| 14 | Context notices provider/pattern/fell-back | new-screen, StockHub.tsx | C | GAP tenant providers |
| 15 | Universe & filters form | new-screen, StockHub.tsx | G | POST screen (1 of 3 run endpoints); GAP catalogue lists, broker variants |
| 16 | Stock criteria panel, 7 toggles | new-screen, StockCriteriaPanel.tsx | G | POST screen; extra keys survive |
| 17 | Last run criteria read-back grid | new-screen, StockCriteriaPanel.tsx | G | client state |
| 18 | Delivery & report form Slack/email/webhook/PDF | new-screen, StockHub.tsx | G | POST screen delivery envelope |
| 19 | Run action + summary/error/recovery | new-screen, StockHub.tsx | G | POST screen; MCP run_stock_screen |
| 20 | Schedule this screen capture + cadence form | new-screen, StockHub.tsx | G | GAP schedules create |
| 21 | Monetization/payment/402 UpgradeOffer flow | new-screen, StockHub.tsx | C | GAP commercial pricing/offer/check-payment |
| 22 | Manual + sharded ALL-universes results | new-screen, StockHub.tsx | C | POST screen sharded shape survives |
| 23 | Presets-vs-patterns explainer | presets, PresetsPanel.tsx | C | static |
| 24 | My Presets list + Load | presets, ScreenerPresetManager.tsx | G | GET presets |
| 25 | Save preset | presets, ScreenerPresetManager.tsx | G | POST presets |
| 26 | Delete preset confirmation | presets, ScreenerPresetManager.tsx | G | DELETE presets/{id} |
| 27 | Starter presets cards + Copy | presets, PresetsPanel.tsx | G | POST presets; GAP starter catalogue gateway |
| 28 | Pattern/strategy catalog cards | patterns, PatternsPanel.tsx | G | GAP catalog entries |
| 29 | Apply pattern to New Screen | patterns, PatternsPanel.tsx | C | GAP handoff |
| 30 | Indicators & signals cards | patterns, PatternsPanel.tsx | G | GAP catalog entries |
| 31 | Activate draft entry | patterns, PatternsPanel.tsx | G | GAP catalog status |
| 32 | Export catalog JSON | patterns, PatternsPanel.tsx | C | client download |
| 33 | Create catalog entry form | patterns, PatternsPanel.tsx | G | GAP catalog entries create |
| 34 | Load file definitions sync | patterns, PatternsPanel.tsx | G | GAP catalog definitions/load |
| 35 | Run hunt now | opportunity-hunt, OpportunityHuntPanel.tsx | G | GAP hunt run |
| 36 | Hunt PDF download + report/share links | opportunity-hunt | C | GAP hunt report |
| 37 | Hunt report summary/as-of/holdings note | opportunity-hunt, ReportView | C | GAP hunt run result |
| 38 | Hunt counts heading/no-setups notice | opportunity-hunt, ReportView | G | GAP hunt run result |
| 39 | Symbols-with-patterns table + sparkline | opportunity-hunt, ReportView | G | GAP hunt run result |
| 40 | Symbols-with-no-patterns table | opportunity-hunt, ReportView | G | GAP hunt run result |
| 41 | Per-symbol recommendations modal | opportunity-hunt, ReportView | C | GAP hunt run result |
| 42 | Price chart with levels | opportunity-hunt, Chart | C | GAP hunt run result |
| 43 | Hunt methodology list | opportunity-hunt, ReportView | C | GAP hunt run result |
| 44 | Latest scheduled hunt run + ledger link | opportunity-hunt, Panel | G | GAP ledger runs |
| 45 | Provider badges + Research Agent DID card | research shell, MarketDataResearchHub.tsx | C | GAP hardcoded |
| 46 | Active-symbol search / Analyze Ticker | research shell | G | GAP fan-out gateway |
| 47 | Trade on broker handoff | research shell | C | GAP navigation |
| 48 | Research screener filter form + Run Scan | research/screener | G | GET screen |
| 49 | Research results meta/filter summary | research/screener | G | GET screen |
| 50 | Research 402 UpgradeOffer | research/screener | C | GAP commercial offer |
| 51 | Research screener results table | research/screener | G | GET screen, typed rows required |
| 52 | Research row actions inspect/report/ratios | research/screener | C | GAP handoffs |
| 53 | Active-ticker dual-feed card (provider vs broker) | research/screener | C | GAP quote + snapshot |
| 54 | Deep-dive quick actions + drawer toggle | research/screener | C | GAP composition |
| 55 | Broker snapshot drawer detail | research/screener | G | GAP snapshot |
| 56 | Export 8-sheet .xlsx workbook | research/screener | C | client-built |
| 57 | Email workbook form | research/screener | G | GAP trading reports email |
| 58 | Submit NLQ to Slack form | research/screener | G | GAP slack test |
| 59 | Ask voice agent form | research/screener | G | GAP voice turn |
| 60 | Publish recommendations webhook | research/screener | G | GAP trading reports webhook |
| 61 | Replay stored research report | research/report | G | GAP reports replay |
| 62 | Report header + key metrics | research/report | G | GAP market-data research |
| 63 | AI research synthesis narrative | research/report | C | GAP research gateway |
| 64 | Technical summary cards RSI/MACD/SMA/S-R | research/report | C | GAP research gateway |
| 65 | DID attestation stamp | research/report | C | GAP research gateway |
| 66 | Wall Street consensus/profile rating | research/report | G | GAP research gateway |
| 67 | Business overview | research/report | G | GAP research gateway |
| 68 | Provider quote card | research/quoting | G | GAP quote provider |
| 69 | Broker quote card | research/quoting | G | GAP quote broker |
| 70 | Valuation multiples | research/fundamentals | G | GAP fundamentals |
| 71 | Financial performance & margins | research/fundamentals | G | GAP fundamentals |
| 72 | Bars controls feed/timeframe/limit | research/bars | G | GAP bars |
| 73 | Bars provenance + OHLCV table | research/bars | G | GAP bars |
| 74 | Broker snapshot detail card | research/snapshot | G | GAP snapshot |
| 75 | Agentic tracing/provenance ledger | research/snapshot | G | GAP audit |
| 76 | MCP server config guide + copy | research/snapshot | C | GAP hardcoded |
| 77 | Peer comparison form | research/compare | G | GAP compare |
| 78 | Peer comparison table | research/compare | G | GAP compare |
| 79 | Forex Screener Planned tab | ScreenersHub.tsx | G | GAP no adapter |
| 80 | Futures Screener Planned tab | ScreenersHub.tsx | G | GAP no adapter |
| 81 | Commodities Screener Planned tab | ScreenersHub.tsx | G | GAP no adapter |
| 82 | Bonds & Yields Planned tab | ScreenersHub.tsx | G | GAP no adapter |
| 83 | Ask Copilot header button | ScreenersHub.tsx | C | GAP not wired to MCP |
| 84 | Pending-review queue | Reports, PendingReviewQueue.tsx | G | GAP reports pending |
| 85 | Pending approve/let-expire decision | Reports, PendingReviewQueue.tsx | C | GAP reports confirm |
| 86 | Keyword search over runs | Reports, ReportsPanel.tsx | G | GAP runs |
| 87 | Semantic search | Reports, ReportsPanel.tsx | G | GAP semantic-search |
| 88 | Source filter pills | Reports, ReportsPanel.tsx | G | GAP runs kind |
| 89 | Run/report card list | Reports, ReportsPanel.tsx | G | GAP runs (history screener-only) |
| 90 | Per-run artifact downloads/status | Reports, ReportsPanel.tsx | G | GAP per-run artifacts (CTO latest-only) |
| 91 | Regenerate failed PDF | Reports, RegeneratePdfButton.tsx | G | POST report/regenerate |
| 92 | Replay persisted report + provenance notice | Reports, ReportsPanel.tsx | C | GAP reports replay |
| 93 | Ranked ideas table + badges | Reports detail, ResearchRunDetail.tsx | G | GAP reports/{id} |
| 94 | Per-idea trade cards thesis/legs/evidence | Reports detail | C | GAP reports/{id} |
| 95 | Filter/config snapshot list | Reports detail | G | GAP reports/{id} |
| 96 | Watchlist list | Reports detail | G | GAP reports/{id} |
| 97 | Rejected list | Reports detail | G | GAP reports/{id} |
| 98 | Sheets-report dynamic tables | Reports detail | G | GAP reports/{id} |
| 99 | Watchlist/Rejected browser filters | Reports ideas, ResearchIdeasBrowser.tsx | G | GAP research/browse |
| 100 | Ideas table | Reports ideas | G | GAP research/browse |
| 101 | Track-record KPI badges | Reports track, ResearchTrackRecord.tsx | C | GAP track-record |
| 102 | Track-record by-strategy table | Reports track | G | GAP track-record |
| 103 | Track-record by-period table | Reports track | G | GAP track-record |
| 104 | Published ideas vs outcomes table | Reports track | G | GAP track-record |
| 105 | Document index table | Docs, DocsAndReportsPanel.tsx | G | GAP runs |
| 106 | Document index sortable columns | Docs | G | GAP runs |
| 107 | Per-run artifact links (duplicate of 90) | Docs | G | GAP per-run artifacts |
| 108 | Run Details level filter | Docs | G | GAP runs/details |
| 109 | Run Details request + defaults tables | Docs | G | GAP runs/details |
| 110 | Run Details provenance table | Docs | G | GAP runs/details |
| 111 | Run Details lineage | Docs | G | GAP runs/details |
| 112 | Run Details stage trace table | Docs | G | GAP runs/details |
| 113 | Why-no-data reasons | Docs | C | GAP runs/details |
| 114 | Run Details formats table | Docs | G | GAP runs/details |

## 10. Structure first, EquityHub (2026-12-16)

Ceos direction: create frontend structure first, files move in later;
Stock -> Equity, EquityHub. Skeleton under `src/supra/supraexp/`:
shell/, registry/, composition/, seam/, generated/,
hubs/equityhub/{new-screen,run-report,presets,patterns,
opportunity-hunt,research}/, each with barrel. Existing
core/adapters/gateway/ports/config retained (one home). Equity naming
registered over existing surface ids; routes/labels not renamed yet.
Gate pin tests/supraexp_structure_7838.test.ts: no flat files, exact
structure folders, barrels present.
