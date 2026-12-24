# AOP P1 — next slices inventory (recorded 2026-10-29, after #2224 pin fix)

**Status as of promotion (2026-12-11):** historical inventory (2026-10-29).
Outcomes since: #2224 merged (the UI-banner design investigation below
already records the post-merge state); the UI-banner slice #2247 has closed,
and the client now renders catalog messages (`codedMessage` uses exist under
`src/client/`), so the "renders NOTHING from the catalog" line below is the
2026-10-29 state, not current. The email slice's subject builder
(`followupDeliveryEmailSubject`) still builds from counts in this tree;
catalog rendering for email remains owned by #1969 (open), and the
false-delivered defect remains #1941 (open). The guard-blocked-run UI
visibility question below was #2247's to verify at build; #2247 is closed,
and any residual visibility gap is owned by #1969. #2255/#2262 notes stand
as recorded.

P1 bar (from #1969 expansion comment 6488823624): every emission of a
cataloged code renders FROM the catalog across Slack, UI banner, audit,
and email; coded audit emissions carry code + message + structured payload.

## Done (in #2224, unmerged — CI re-running on 662c51e)
- Slack: guard alert renders from the catalog (AUTH_002/AUTH_003);
  failure legs + audit events carry the trace block (#2216).
- Audit: `etrade.auth_blocked` event carries runId/scheduleId/workflow/stage.

## UI-banner slice — NOT started, needs design first
- Client renders NOTHING from the catalog today: zero `codedMessage` /
  `businessMessage` uses under src/client/.
- Banner primitive is `Notice` (src/client/components/ui/Notice.tsx,
  tone="danger"); screener failures surface via ad-hoc Notice usages
  (e.g. AutopilotControlCenter) and run-history/Chat surfaces — there is
  no single screener-failure banner to convert.
- Open design question: how does the client get the catalog message —
  businessMessage served on the run record via API, or a client-safe
  shared catalog import? Decide at slice design; do not hand-build
  message strings in the client (that repeats the pre-#2216 guard bug).
- Design investigation 2026-10-29 (post-#2224-merge): the client DOES
  have run-record read surfaces — GET /api/runs (ReportsPanel,
  DocsAndReportsPanel, GoalScreenPanel) and GET /api/audit (Chat.tsx,
  MarketDataResearchHub, ScheduledOptionsManager). API-served
  businessMessage is viable and avoids shipping the server catalog to
  the client bundle.
- #2247 CLAIMED (comment 6493213562). Scoping, corrected in the same
  pass: (a) CERTAIN scope — existing failure displays render raw
  strings, not catalog text: ReportsPanel's "PDF unavailable —
  {pdfError}" span (raw span, not Notice), and artifact errors whose
  provenance is mixed (asyncJobs.ts:777 uses codedMessage REPORT_001;
  researchPublish.ts:89,93 uses a hardcoded fallback + raw err.message).
  Slice: normalize artifact/failure display to catalog-rendered text
  via Notice; the run record carries the catalog text (API-served
  shape, no client catalog import). (b) OPEN QUESTION, not a fact —
  whether a guard-blocked stock/goal/options run produces any
  UI-visible record: discovery failed runs DO gain canonical /api/runs
  rows (scheduledTasks.ts:2962 comment — failed runs do NOT bridge or
  deliver, but the row exists); guard-blocked runs' UI visibility is
  unverified (the audit event is the known record). Verify at #2247
  build; if no UI-visible record exists, surfacing it is a separate
  visibility slice, not smuggled into this rendering slice.

## Email slice — NOT started, scoped
- Composition: `followupDeliveryEmailSubject` (screenerFollowups.ts:56)
  builds subjects from counts, not from the catalog; failure bodies go
  through screenerFollowupDelivery.ts (cfpaySendEmail).
- Slice work: failure subject/body render from the catalog + append the
  trace block, mirroring the Slack failed leg. Content rendering only —
  it does NOT fix #1941 (email false-delivered / missing send_email
  binding); that stays a separate defect.

## Order
Build UI-banner + email slices only after #2224 merges (they stack on its
rendering pattern); file one slice issue each, following the #2216
precedent, before building.

## #2255 build notes (2026-10-29)
- Fifth CSV origin found at build: the discovery no-storage early return sets csvError raw (the filed "four origins" were the catches only). Fixed in #2255.
- Same early return leaves pdfError raw too — PDF has the same hole class at that site; future PDF slice, not #2255 (CSV-only scope).
- #2262 (XLSX agent origins) scope note posted: its build must also code the early return's xlsxError (fifth XLSX site).
- unifiedReportPipeline needs NO csvError guard: it has no csvError field/construction at all (only pdfError normalization at :193).
