# SupraDoc — the one report-generation capability

**Status:** Capability document, 2026-12-03. Issue: #7152 (build) +
#7139 (doc issue — rides with this PR; docs ride with code). **Capability map:** [`supralab.md`](supralab.md).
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
| FOSS renderers | Format engines are FOSS libraries, not hand-rolled: PDF → `pdf-lib`; XLSX → `@e965/xlsx`; CSV → `csv-stringify` (ADOPTED #7152, owner decision 2026-12-03; recorded in tech-stack.md). No CSV library is installed yet — the engine slice installs it and the hand-rolled builder is replaced, not kept (see §6). |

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
   (in use, 9 files); XLSX → `@e965/xlsx` (in use, server + client); CSV →
   `csv-stringify` (ADOPTED #7152, owner decision 2026-12-03 — see §6).
   No hand-rolled format engine: the hand-rolled CSV builder (`generateTabular`)
   is replaced by the one tabular renderer, not kept. JSON needs no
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
10. **CSV formula-injection sanitization (OWASP).** The tabular renderer
    sanitizes cells that could execute as formulas when a CSV is opened
    in a spreadsheet (leading `=`, `+`, `-`, `@`, and `|`/tab/CR handling
    per OWASP), tested per format. Status in this PR: rule stated here;
    the sanitization lives in the one tabular renderer and its tests are
    the engine slice's (`src/supra/supradoc/tabular.ts`), not this slice's.
11. **Accessible output.** Generated PDFs meet PDF/UA (ISO 14289); HTML/UX
    rendering meets WCAG 2.2 AA. Honest status in this PR: PDF/UA is NOT
    met — pdf-lib 1.17.1 has no tagged-PDF / structure-tree authoring API
    (spike-proven, `tests/supradoc_pdfua_spike.test.ts`), so every
    artifact's conformance record says `pdfUa: "not-conformant"` (see
    `src/supra/supradoc/pdfConformance.ts` and the options memo in §6).
    The attainable subset IS built: document metadata (title, author,
    /Lang, DisplayDocTitle) + a minimal XMP stream. For WCAG 2.2 AA: the
    serve surface (`DocsAndReportsPanel`, `ResearchRunDetail`) already
    renders through `src/client/components/ui/` primitives with semantic
    markup (`Table` with caption + `aria-sort`, labelled buttons/links,
    `aria-live` counts) — but no automated WCAG audit has been run in
    this PR, so no WCAG conformance is claimed; axe-core is the ADD's
    suggested evaluation, not adopted here.
12. **Archival form.** Reports retained as records are kept in PDF/A form
    (ISO 19005), with per-type retention + cold archival + erasure on
    tenant deletion; SupraKno owns the record's life. Honest status in
    this PR: PDF/A is NOT met — it needs a tagged PDF plus embedded fonts
    plus a PDF/A XMP identification schema, none of which is attainable
    on pdf-lib 1.17.1 as installed, so every artifact's record says
    `pdfA: "not-conformant"` (options memo in §6). The ownership rule
    stands (SupraKno owns retention/erasure); the per-type retention
    periods themselves are not set in this PR — open, for SupraKno to
    set per type.
13. **Artifact integrity.** SHA-256 per artifact, recorded in the canonical
    row at write and verified at serve/fetch. Status in this PR: rule
    stated here; the hash computation + row recording + serve/fetch
    verification are the engine/serve slices' implementation
    (`src/supra/supradoc/engine.ts`, `serve.ts`/`fetch.ts`), not this
    slice's — this slice builds no writer or serve path.
14. **Render observability.** Duration, bytes, and failure rate by type ×
    format; one OTEL span per render (rides the existing OTel observer
    seams; one-trace-per-run completeness waits on #6358). Status in this
    PR: rule stated here; the per-render span is emitted by the engine
    slice, not this slice.
15. **Golden-file determinism tests.** Identical input + identical
    configuration ⇒ identical bodies, tested across the type × format
    matrix. Status in this PR: rule stated here; the golden suite is the
    engine slice's. This slice's spike test
    (`tests/supradoc_pdfua_spike.test.ts`) proves determinism only for
    the PDF-conformance spike document itself (identical inputs ⇒
    identical bytes), not for the full matrix.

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
- **Not available:** a FOSS CSV renderer in code (csv-stringify is ADOPTED
  as the decision, #7152, but no CSV library is installed yet — the engine
  slice installs it); a dedicated chat renderer (none is built — the id +
  summary + link contract is DECIDED as enough, §6); a real OODA generate
  stage (it is a `noop`); a tagged-PDF path — PDF/UA (ISO 14289) and PDF/A
  (ISO 19005) are not attainable on pdf-lib 1.17.1 (spike-proven), so both
  stay `not-conformant` in this PR (§6; DECIDED: defer, owner 2026-12-03). What IS available from this slice: the PDF-conformance
  attainable subset (metadata, /Lang, DisplayDocTitle, minimal XMP) in
  `src/supra/supradoc/pdfConformance.ts`, with an honest per-artifact
  conformance record.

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

**Count note.** Adding SupraDoc took the ownable count 28 → 29 (verified
2026-12-03, #7152). Allocation and counts live in
[`suprahub.md`](suprahub.md) §1/§3/§6 and are not restated here.

**Decisions (all three DECIDED by the owner, 2026-12-03 — not open).**

1. **CSV FOSS library selection — DECIDED: use csv-stringify if needed.**
   Recorded as ADOPTED for report CSV output in tech-stack.md in this PR;
   the engine slice installs it and the one tabular renderer uses it.
   papaparse stays inbound-only.
2. **Whether chat needs a dedicated renderer — DECIDED: no.** The id +
   summary contract + a link to the report itself is enough for now; no
   dedicated renderer. Verified in this PR: the chat-side report surface
   (`ResearchRunDetail`) opens a report by its canonical id
   (`GET /api/reports/:id`) and renders title + summary with a PDF
   download link; the deliver leg carries `canonicalReportId` through
   (`deliverPipelineJobs.ts`). No renderer was built.
3. **PublishDocument fanout coverage — DECIDED: one platform-wide service.**
   Every family calls it (no per-job legs); the service accepts data or a
   data reference (canonical report id, resolved inside the service via
   the D1 port); the MCP/API door that passes a reference comes later and
   must not require modifying the service. No MCP/API surface is built in
   this PR. (Implementation is the VOCAB+CONSOLIDATION slice's
   `documentPublish.ts` overload, not this slice's.)

**PDF/UA + PDF/A — DECIDED (owner, 2026-12-03): DEFER.** Full PDF/UA
(ISO 14289) + PDF/A (ISO 19005) needs a tagged-PDF path — a structure
tree, embedded fonts, and (for PDF/A) a PDF/A XMP identification schema.
pdf-lib 1.17.1 cannot supply it: no structure-tree authoring API, no
embedded standard fonts, fontkit not installed. The first slice ships
with the attainable subset (metadata, /Lang, DisplayDocTitle, minimal
XMP) and `pdfConformance.ts` honestly recording every artifact
`pdfUa`/`pdfA` as `not-conformant`. Revisit when a report type demands
it — the options evaluated then are:
- **Typst WASM** — writes tagged PDF by default, exports PDF/UA-1 and
  PDF/A. Needs a tech-stack evaluation before adoption.
- **pdfkit** — has `tagged: true` + `struct()` for tagged PDF. Needs
  Workers-compat verification + a tech-stack evaluation before adoption.
No second PDF engine is added in this PR; adding one without the
revisit decision + evaluation would violate the libraries-first rule
and the no-second-engine constraint of this PR.

## Standalone input door (owner ruling 2026-12-15)
One input path: canonical payload -> SupraDoc core. Doors over it: MCP `generate_report_asset`/`list_report_assets`/`get_report_asset` (agents/Copilot/Autopilot), V2 `/api/v2/supradoc/generate|assets|assets/{key}` (UX/external), same one Zod schema, per-type data contract for all 6 types, formats selectable subset of 7. Optional schedule (SupraTik), publish channels (SupraPub), payment mode entitled/pay-to-publish/pay-to-send (SupraPay), queue-ready envelope (SupraQue). Runs in-process today; SupraFlo job registration later consumes the same stage shape (generate -> store -> serve-register -> publish). Substrate SupraSec/Reg/Set/Rec/Who + shared SupraQue/Tik/Via/Pub/Srv/Pay/Flo via ports; extraction map in ports. Serve seed home: `src/supra/suprasrv/`.

## Storage residency (#7800 storage slice, 2026-12-20)

Report storage, indexing and storage configuration live in the SupraDoc
home, not in `src/services/`, `src/data/` or `src/config/`: body/blob
stores, semantic + AI-search indexing, parent-screen store and the
canonical-report store adapters in `src/supra/supradoc/adapters/`; the
canonical-report ports in `src/supra/supradoc/ports/`; body-store policy
and generator modes in `src/supra/supradoc/config/`; the canonical leg,
report timestamp and format-status vocabulary in
`src/supra/supradoc/core/`. Outside consumers import storage only
through `@supra/doc/storage` (client-safe vocabulary through
`@supra/doc/client`). Old paths are archived path-mirrored under
`archive/`; `tests/supradoc_singularity_7800.test.ts` censuses
generation + storage residency. Consumers remain outside the home by
design — they consume the capability, they do not live in it. The
audit-report family (`agent_chain_audit` + `agent_reports` projection
in `src/data/auditReport*`) and the scheduled-report fanout seam
(`src/services/scheduledReports.ts`) are not storage modules and remain
named follow-on extractions, not silently claimed here.


**Screener legacy exit (#7949):** Screener report PDF rendering (`screenerReportPdf.ts`) consumes the conforming screener report doors from the one definition (#7949 legacy exit); no legacy dispatch spelling remains in the renderer.

Live generation (#7800, 2026-12-21): every advertised format renders
from the canonical payload (markdown included, all types); generation
stamps its own timestamp when the payload carries none; failures return
coded per-format outcomes; existing platform data generates by
runId/reportId reference resolved owner-scoped from the canonical row.
Proof: `tests/supra/supradoc/system/live-generation.generated.functional.medium.i2.test.ts` (generate → store →
list → retrieve, exact live payload).

Operation generation (#7800 amendment, 2026-12-21): SUPRADOC_OPERATIONS
carries the uniform definition fields; `scripts/generate/generate-operations.mjs`
reads it directly (no catalogue intermediate) and generates the doors
manifest + SupraReg seed rows, typed client and OpenAPI types with
parity census. The MCP catalogue endpoint serves one generated shape
(server/tools/resources/prompts); legacy per-surface fields are retired.
## Workflow-class consumer path (#7948 slice 4)

The `generateJobs`/`canonicalReportLeg` live-consumer notes name
`src/supra/supraflo/adapters/jobPipelineWorkflow.ts` (SupraFlo
capability home; formerly `src/workflows/`). Comment path only —
SupraDoc semantics unchanged.
SupraFlo slice 5 (#7948): report-leg/generate imports of the pipeline executor now resolve to `src/supra/supraflo/core/pipeline.ts` (capability home; formerly `src/agents/pipeline.ts`). Import path only — SupraDoc semantics unchanged.
SupraFlo slice 8 (#7948): report/generate imports of jobPipelineSteps/engine now resolve under `src/supra/supraflo/core/` (capability home; formerly `src/services/`). Import path only — SupraDoc semantics unchanged.

## Reports Declared Doors (#8358)

Report tools (`list_report_assets`/`get_report_asset` mcp:read, `generate_report_asset` mcp:write, HITL none, sync direct in-process) are Declared Doors in `src/supra/supradoc/doors/mcpTools.ts` (supravia-SW-11; framework via `@supra/via/doors`, #8421): registerDoors owns registerTool, SupraSec gate, audit, OTEL on /mcp/v2; chat catalog/dispatch direct with authorize. The Orchestrator meshDoors report section is deleted; SupraReg catalogue aggregates SUPRADOC_OPERATIONS unchanged.

Report tools (`list_report_assets`/`get_report_asset` mcp:read, `generate_report_asset` mcp:write, HITL none, sync direct in-process) are Declared Doors in `src/supra/supradoc/doors/mcpTools.ts` (supravia-SW-11): registerDoors owns registerTool, SupraSec gate, audit, OTEL on /mcp/v2; chat catalog/dispatch direct with authorize. The Orchestrator meshDoors report section is deleted; SupraReg catalogue aggregates SUPRADOC_OPERATIONS unchanged.

## Residency slice 1 (#7800)

V2 door (`doors/v2Routes.ts`), A2A dispatch (`doors/a2aDispatch.ts`), reports UI surface (`client/SupraDocReportsSurface.tsx`, `@supra/doc/client/reports-surface` entry per client-bundle boundary #8518, React/Fluent out of worker bundle) and the D1 canonical report store adapter (`adapters/d1CanonicalReportStoreAdapter.ts`) live in the SupraDoc home; old paths are archived path-mirrored with zero live implementation, consumers import through the barrel/client/storage entries, and the singularity census pins the single path.
Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.

SupraDoc Declared Doors migrated onto the one operation definition (#8578 slice 1): schema/permission/named service in `defineDoor`, names/scopes/HITL/execution unchanged.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 10 file(s) under `src/supra/supradoc/`
(core/generateApply.ts, core/generateJobs.ts, core/renderers, core/reportAssets.ts, core/reportPipeline.ts, core/types.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supradoc/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/solution/suprahub-solution.md`.
Door-input reading is consumed from the SupraVia capability home (`@supra/via/doors`) after the residency move out of `src/api/` (#8716); behaviour unchanged.
