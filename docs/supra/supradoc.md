# SupraDoc — the one report-generation capability

**Status:** Capability document, 2026-12-03. Issue: to be filed (doc issue, BUILD RULE:
issues for documentation/process work). **Owner: TekHub**, along with SupraPub
(user-ruled 2026-12-03). **Capability map:** [`supralab.md`](supralab.md).
**Execution account:** [`supraflo.md`](supraflo.md). **Record home:**
[`suprakno.md`](suprakno.md) (the report record); delivery evidence:
[`suprarec.md`](suprarec.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is
full-stack and platform-wide by default, defined and implemented once and only
once, and reused without duplication; exceptions require named grounds.

SupraDoc owns the one report-generation path for run outputs: a parameterized
engine that produces reports in different formats and different types from
persisted stage outputs + configuration. Report type and format are data —
parameters of the generate stage — not code per report. One engine, one
generate stage, registered per-family content renderers, FOSS format
renderers, one canonical writer, one fetch, one serve/verify seam. A report
is complete only when its canonical row and its artifact keys are stored; a
format a renderer cannot produce is failed by name with the reason, never
silently skipped. Silence is neither.

SupraDoc generates; SupraKno remembers the generated report; SupraPub
delivers it; SupraExp renders it. That boundary is explicit: SupraDoc may
produce a report in any format and hand it to delivery, memory, or the UX
surface, but the stored record remains SupraKno's, the delivery path remains
SupraPub's, and the UX shell, panels, approvals queue, and interactive
gathering remain SupraExp's. SupraDoc does not deliver, does not remember, and
does not judge.

SupraDoc does not execute jobs. It defines the generate stage and owns the
renderers, the storage contract, and the handoff; SupraFlo executes the
generate stage on R2. The content a report claims is SupraRes's; SupraDoc
renders it.

## 1. What SupraDoc owns

| Generation fact | SupraDoc rule |
|---|---|
| Engine parameters | Report type + format are parameters of `generate.apply` (data, not code). A new type registers a content renderer; a new format registers a format renderer. Neither forks the engine. |
| Generate stage | One `generate.apply` stage: input = the persisted stage outputs + configuration; output = per-format artifact keys + statuses. Executes on SupraFlo R2. |
| Format renderers | PDF: one dispatch (`generateReportPdf`), per-family content renderers registered. XLSX/CSV: one tabular renderer. JSON: the canonical payload form (the D1 row's body), not a renderer. Markdown: deterministic text rendering per the generateJobs precedent. |
| Deterministic rendering | Rendering is a pure function of the persisted analyzed artifact + configuration — no LLM, no live fetch, no clock reads inside the renderers (J5 rule, `generateJobs.ts` #3538). Identical input + identical configuration ⇒ identical report bodies. |
| Canonical write | One writer (`storeReportAtGeneration`): one canonical copy of each report, max; idempotent on the generation id; every channel delivers THAT stored copy, no channel creates a copy. D1 `agent_reports`; the DO `mas_reports` table is frozen history — never written, never read as a source. |
| Fetch | One fetch by key (R2 bytes + D1 row), behind a SupraVia door. The `ReportAssetAgent.getPdfAsset` path consolidates into it. |
| Serve/verify | One serve/verify seam (`serveReportStage`): the canonical row exists and every named artifact key resolves, or the stage fails explicitly. A stage that cannot verify does not serve. |
| Content renderers | Per-family content renderers are registered (`generateScreenerPdf`, `generateResearchPdf`, `generateOptionsPdf`, `generateOpportunityHuntPdf`), not separate pipelines. Content is SupraRes's; SupraDoc owns the rendering. |
| Handoff to delivery | `deliver.apply` consumes the canonical report id + artifact keys; the deliver→store node verifies the delivery artifact through the delivery-dataset port (#6895). SupraDoc hands off; SupraPub delivers. |
| Handoff to memory | The generated report becomes a SupraKno record: `searchScheduledReports` (token search over the D1 row) and the `publishDocument` fanout (Vectorize + AI Search indexing). SupraDoc generates; SupraKno remembers. |
| FOSS renderers | Format engines are FOSS libraries, not hand-rolled: PDF → `pdf-lib`; XLSX → `@e965/xlsx`. CSV's FOSS renderer is an open selection (see §6) — no CSV library is in use today and the hand-rolled builder must be replaced, not kept. |

## 2. The parameterized engine

SupraDoc is an engine, not a set of generators. The engine has four
parameterized parts, each reusable by every family:

1. **Report type** — the parameter that selects the content renderer:
   `screener`, `options`, `research`, `opportunity-hunt` (the four types of
   the existing `ReportAssetKind` dispatch), plus `goal-screen` artifacts
   and `discovery` canonical rows as registered types. A new type registers
   one content renderer and its storage keys; it does not fork the stage,
   the writer, or the fetch.
2. **Format** — the parameter that selects the format renderer: PDF, XLSX,
   CSV, JSON (the stored form), Markdown, UX (serve), chat (id + summary).
   A format a renderer cannot produce is failed by name with the reason.
   JSON is not a renderer — it is the D1 row's body, the form every other
   format renders from.
3. **Configuration** — section config, PDF options, and per-family options
   threaded as stage inputs (dispatch-resolved values), never read from a
   DO at stage time. Identical configuration is part of the determinism
   rule (§3.2).
4. **Reusable components** — the generate stage, the format renderers, the
   tabular renderer, the canonical writer, the serve/verify seam, the fetch,
   and the `publishDocument` fanout. Each is one component, built once,
   used by every family. A family contributes only its content renderer
   registration and its analyzed dataset.

The engine runs where SupraFlo runs it: the generate stage executes on R2
(`JobPipelineWorkflow`, `step.do`, D1 stores). No generation step runs on a
DO, and no agent is involved in generation — the ReportAssetAgent's
generate/store/fetch service moves to Workers as SupraFlo stage bodies +
R2/D1 stores (OODA slices 3–4, SupraDoc's first slice); the agent keeps
reasoning only.

## 3. Generation contract

1. **One engine, parameters as data.** Report type + format are
   `generate.apply` parameters. A new type or format registers a renderer;
   it never forks the engine, the writer, or the fetch.
2. **Deterministic rendering.** Rendering is a pure function of the
   persisted analyzed artifact + configuration — no LLM, no live fetch, no
   clock reads inside the renderers (J5, #3538). Identical input +
   identical configuration ⇒ identical report bodies.
3. **One writer.** `storeReportAtGeneration` writes one canonical copy,
   max, idempotent on the generation id. Every channel delivers THAT stored
   copy. The DO `mas_reports` table is frozen history.
4. **One fetch.** Artifact bytes resolve by key through the one fetch,
   behind a SupraVia door. Two fetch paths for the same bytes is a
   duplication, not a fallback.
5. **Formats as parameters.** A format is produced by its registered
   renderer or failed by name with the reason. A missing format is an
   explicit per-format FAILED outcome, never a silent omission.
6. **FOSS renderers.** Format engines are FOSS libraries: PDF → `pdf-lib`
   (in use, 9 files); XLSX → `@e965/xlsx` (in use, server + client). No
   hand-rolled format engine: the hand-rolled CSV builder (`generateTabular`)
   is replaced by a FOSS CSV library (selection open, §6). JSON needs no
   library — it is the stored form.
7. **Content renderers registered, not separate pipelines.** Per-family
   content renderers (`generateScreenerPdf`, `generateResearchPdf`,
   `generateOptionsPdf`, `generateOpportunityHuntPdf`) are registrations
   in the one engine. A family's content layout is its registration; the
   stage, writer, fetch, and handoff are shared.
8. **Serve before delivery.** Nothing is delivered that the serve/verify
   seam has not verified (canonical row + artifact keys resolve, or the
   stage fails explicitly). Delivery of an unverified artifact is a
   misrepresentation, not a delivery.
9. **No agent or DO in the generation path.** Generation runs on Workers
   through SupraFlo. An agent turn or a DO read inside generation is a
   bypass, not a stage.

## 4. Generation on main

### 4.1 Per-family paths today (survey, 2026-12-03 — verified on main)

| Family | Generation path today | Formats | Storage |
|---|---|---|---|
| Stock screener (stockscr) | Spec `generate.apply` (`reports: ["screener-report"]`) → `generateReportStage` → `generateReportPdf("screener")` → `generateScreenerPdf`; followed by a store node | PDF | PDF bytes R2; canonical row D1 `agent_reports` |
| Options screener (optionsscr) | `runReportPipeline("options")` → `generateOptionsPdf`; tabular legs via `runOptionsArtifactFormats` / `generateTabular` from shard rows | PDF, XLSX, CSV | Per-format R2 keys; canonical row D1 `agent_reports` |
| OODA research | Spec generate stage is **`noop`** — real generation happens in the publish leg's agent turn → `generateReportStage("research")` → `generateResearchPdf`; XLSX/CSV via the ResearchAgent workbook seam (#2167) | PDF, XLSX, CSV | PDF bytes R2; workbook keys; canonical row D1 `agent_reports` |
| Opportunity hunt (opphunt) | Spec `generate.apply` → `runReportPipeline("opportunity-hunt")` → `generateOpportunityHuntPdf` | PDF (+ panel result) | Canonical row D1 `agent_reports`; PDF via `reportBlobStore` (R2) |
| Goal screens (goalscr) | **No generate stage.** Artifacts produced inside the goal composition node (`goal.artifacts`); serve stage verifies the canonical row | Artifacts (canonical row) | Canonical row (serve verifies) |
| Discovery (followup.report, #1123) | Serve stage only — the artifact is a canonical row, not a PDF | Canonical row | D1 `agent_reports` |
| Trading (tradrun) | **None.** No report generation found | — | Orders/fills only (SupraExe) |
| Payment (payrun) | **None.** Receipts via SupraPay, not reports | — | Receipts (SupraPay) |
| Feed | None — feed is data, not reports | — | — |

**Formats, stated once.** PDF is the only format with a renderer dispatch
(`generateReportPdf`: screener / research / options / opportunity-hunt —
four types, unknown types refused, goal-screen artifacts explicitly use
their direct path). XLSX/CSV exist only as tabular legs. **JSON is not a
separate renderer** — it is the stored form: the D1 `agent_reports` row
carries the full report payload as JSON (capped). **UX** rendering is the
serve stage (verify canonical row + artifact keys) + `reportDispatch.ts`
(settings, HITL confirmations, canonical report delivery) + SupraExp.
**Chat** has no dedicated renderer found: a turn carries the
`canonicalReportId` + summary and the UX renders the stored report — chat
surfaces a report by id/summary, it does not render bytes.

### 4.2 What SupraDoc adds (the consolidation list)

1. **One tabular renderer.** Three paths today (screener strategy report,
   ResearchAgent workbook seam, options artifact formats) — one mechanism,
   three implementations, two DO-resident. → One SupraDoc tabular renderer
   on Workers.
2. **One canonical writer.** Three spellings (`storeReportStage`,
   `canonicalReportLeg` #3940, `storeReportAtGenerationWithR2`) — one
   writer in principle, legs differing by residency. → One D1 writer seam;
   the DO-bound leg retires with the OODA move.
3. **One fetch.** `ReportAssetAgent.getPdfAsset` vs
   `reportBlobStore.getReportPdf` for the same R2 bytes. → One SupraDoc
   fetch (by key) behind a SupraVia door.
4. **A real OODA generate stage.** The spec stage is a `noop`; generation
   lives in the publish leg's agent turn. → A real `generate.apply`
   (SupraDoc stage body) in OODA slices 3–4; the agent turn leaves the run.
5. **The DO delegation legacy branch, removed.** `generateReportStage`
   keeps a legacy delegation branch for DO-resident callers; the live path
   is in-process since #6935 S1. → Named removal, SupraDoc as successor.
6. **Goal artifacts registered, not bypassed.** `goal.artifacts` are
   produced inside the analyze node, and `generateReportPdf` hard-codes the
   exception. → A SupraDoc content renderer registration, not a bypass.
7. **One serve/verify seam.** `serveReportStage` exists but the stockscr
   spec inlines its own store-node verification and the OODA page reads the
   checkpoint + journal directly. → One SupraDoc serve/verify seam.

### 4.3 Honest status

- **Exists:** the one PDF dispatch (`generateReportPdf`, four types);
  the canonical writer (`storeReportAtGeneration`, generation-id
  idempotent); the serve/verify stage (`serveReportStage`); the
  `publishDocument` fanout (Vectorize + AI Search indexing, one operation);
  the J5 determinism rule (`generateJobs.ts`); the FOSS renderers
  (`pdf-lib`, `@e965/xlsx`) already in use.
- **Partial:** XLSX/CSV exist only as per-family tabular legs; the fetch
  has two paths; goal artifacts bypass the pipeline; serve/verify is
  per-family in practice.
- **Not available:** a FOSS CSV renderer (no CSV library is in use —
  `generateTabular` is hand-rolled); a dedicated chat renderer (no renderer
  found — the id + summary contract may suffice, §6); a real OODA generate
  stage (it is a `noop`).

## 5. Handoffs

- **SupraFlo executes.** The generate stage is a SupraFlo stage; SupraDoc
  owns the stage, SupraFlo owns the execution. SupraDoc does not execute.
- **SupraRes defines the content.** What a report claims is the family's
  research artifact; SupraRes defines the claim, SupraDoc renders it.
- **SupraKno remembers.** The generated report becomes a SupraKno record
  (`searchScheduledReports`, `publishDocument` fanout). SupraDoc generates;
  SupraKno remembers.
- **SupraPub delivers.** `deliver.apply` consumes the canonical report id
  + artifact keys; the deliver→store node verifies the delivery artifact
  (#6895). SupraDoc hands off; SupraPub delivers.
- **SupraExp renders.** The UX surface renders the verified artifact for
  the human. SupraDoc serves the artifact; SupraExp renders it.
- **SupraRec evidences.** Delivery outcomes and run records are SupraRec's;
  SupraDoc records nothing about delivery beyond handing off the verified
  artifact.
- **SupraVia doors.** Generation and fetch are served through named doors;
  no direct DO stub, no private path.

## 6. First slice, count, open decisions

**First slice: OODA slices 3–4** (generate + PDF + workbook + CSV onto
Workers, zero ReportAssetAgent dependency for OODA) — built as part of OODA
work, as platform optimization/generalization. The OODA generate stage stops
being a `noop`, the workbook seam leaves the ResearchAgent DO, and the
legacy ReportAssetAgent delegation branch is removed (named removal,
SupraDoc as successor).

**Count note.** Adding SupraDoc takes the ownable count 28 → 29, TekHub
8 → 9. It lands alongside the slice-0 count resolution, which is already
open/disputed: supralab.md §1 lists 23 canonical names and §2 has 24 rows,
and five ownable capabilities (SupraRes, SupraSoc, SupraSub, SupraRev,
SupraMkt) have docs but no seat in supralab's tables. SupraDoc's addition
must state the new count consistently in supradoc.md, suprahub.md, and
supralab.md — and must not be presented as resolving the five unseated
capabilities, which remain slice-0 work.

**Open decisions.**

1. **CSV FOSS library selection.** No CSV library is in use today;
   `generateTabular` (`shardExecutors.ts`) is hand-rolled. The user ruled
   no hand-rolled format engines, so the CSV renderer must move to a FOSS
   library — the selection is open at build time and is not invented here.
2. **Whether chat needs a dedicated renderer.** No dedicated chat renderer
   was found; a turn carries the canonical report id + summary and the UX
   renders the stored report. Confirm at build time whether that contract
   is enough or chat needs its own renderer.
3. **PublishDocument fanout coverage.** Whether every family calls
   `publishDocument` for its Vectorize/AI-Search fanout, or some inline
   their own legs — verify at build time; inlining is a duplication.
