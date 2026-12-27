# SupraDoc generation design

Program: #7591. Capability: SupraDoc (allocation in `docs/supra/suprahub.md` §1;
capability definition: `docs/supra/supradoc.md`).
This document is the living design record for the report-generation
consolidation. Every slice PR updates the status table below in the same PR
that moves code; a slice that changes the design updates this document first,
in that PR. The consumption contract is
[`docs/supra/supraways/supradoc-supraway.md`](../../supra/supraways/supradoc-supraway.md)
(supradoc-SW-1 build, supradoc-SW-2 optimize, supradoc-SW-3 consume).

## Problem

SupraDoc owns the one report-generation path on paper (`docs/supra/supradoc.md`,
#7139/#7152) and an engine on main (`src/supra/supradoc/`, 12 files in a flat
folder: contentRenderers, engine, fetch, generateApply, index, pdfConformance,
registry, reportAssets, serve, tabular, types, writer). The generation
implementation is only partly consolidated: per-family paths still differ
(survey in `supradoc.md` §4.1 — OODA's spec generate stage was a `noop` with
generation in the publish leg's agent turn, goal artifacts bypass the pipeline,
tabular legs were per-family), the `publishDocument` fanout lives in
`src/services/documentPublish.ts` outside the capability home, there is no
`@supra/doc` alias or standard `core/ ports/ adapters/ doors/` layout, and the
predecessor `ReportAssetAgent` is deprecated and frozen with zero callers
(#7539) but not deleted. Without a living design record, each slice re-derives
the design and slice status lives in PR bodies instead of one table.

## Design principles

1. One of everything: one engine, one generate stage, one canonical writer,
   one fetch, one serve/verify seam, one tabular renderer, one barrel
   (`@supra/doc` + lint, to be added — no alias exists yet).
2. Move, never copy: a slice is done only when the old path is retired and
   grep proves zero remaining imports of it.
3. No behaviour change in move slices: same report bodies, same canonical
   rows, same artifact keys. Restructuring only; existing tests move with
   the code.
4. Type- and format-neutral: report type and format are data — parameters of
   `generate.apply`. A new type registers a content renderer; a new format
   registers a format renderer; neither forks the engine. A format a
   renderer cannot produce is failed by name with the reason, never
   silently skipped.
5. Deterministic rendering: rendering is a pure function of the persisted
   analyzed artifact + configuration — no LLM, no live fetch, no clock reads
   inside the renderers (J5, #3538). Identical input + identical
   configuration ⇒ identical report bodies, golden-file tested.
6. No Durable Object or agent in the generation path; D1 is the only store
   (canonical row `agent_reports`, DO `mas_reports` is frozen history), R2
   holds artifact bytes, R2 residency. SupraFlo executes the generate stage;
   scheduled generation is scheduled by SupraTik, the only scheduling
   capability, a service — never SupraFlo, never an agent/DO.
7. Define once: the Drizzle schema is the single definition of the canonical
   row; door schemas derive via Drizzle-Zod. All defaults externalized
   (SupraSet) and UX-managed. One canonical copy of each report, max,
   idempotent on the generation id; every channel delivers THAT stored copy.
8. Consumers call the port; nothing generates except through SupraDoc.
   SupraDoc generates; SupraKno remembers, SupraPub delivers, SupraExp
   renders, SupraRes owns the content a report claims. Agents, pipelines,
   and families are consumers only — a family contributes its content
   renderer registration and its analyzed dataset, nothing else.
9. FOSS format engines, never hand-rolled: PDF → `pdf-lib`, XLSX →
   `@e965/xlsx`, CSV → `csv-stringify` (adopted #7152, owner decision
   2026-12-03; installed and used by `tabular.ts`). JSON is the stored
   form, not a renderer. The tabular renderer sanitizes CSV formula
   injection (OWASP) per format.
10. Basic guidelines (owner, 2026-12-11): conformance, compliance, alignment;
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

Target layout (today: 12 flat files beside the barrel; the split below is the
layout-conformance slice, not yet done):

```
src/supra/supradoc/
  index.ts                  barrel — only import surface (@supra/doc, to be added)
  core/
    engine.ts               parameterized generate engine (type + format as data)
    registry.ts             content/format renderer registry (SupraReg)
    generateApply.ts        the one generate.apply stage body
    serve.ts                serve/verify seam — unverified artifacts never serve
    config.ts               externalized defaults (SupraSet)
  ports/
    rendererPorts.ts        content + format renderer ports
    writerPorts.ts          canonical writer port (D1 row + R2 keys)
    fetchPorts.ts           one fetch by key, owner-scoped
    publishPorts.ts         publishDocument fanout port (SupraKno handoff)
  adapters/
    pdfRenderer.ts          pdf-lib dispatch + per-family content renderers
    tabularRenderer.ts      @e965/xlsx + csv-stringify, OWASP sanitization
    d1ReportWriterAdapter.ts
    r2ReportFetchAdapter.ts
  doors/
    reportDoors.ts          API v2 (OpenAPIHono) + MCP, Drizzle-Zod schemas
    reportAssets.ts         report-asset seam (landed #7539, flat today)
```

## Capabilities used / not used

Used: SupraFlo (executes the generate stage on R2), SupraRes (content a
report claims), SupraKno (report record, `publishDocument` fanout),
SupraPub (delivery of the canonical copy), SupraExp (UX rendering),
SupraRec (delivery/run evidence), SupraVia (door ingress), SupraReg
(renderer registry), SupraSet (configuration), SupraWho (owner identity on
reads), SupraTik (scheduled generation).
Not used: SupraTap (ingest — opposite direction), SupraQue (signal carriage —
generation is a stage, not a queue), SupraPay (receipts are not reports).

## Decisions on record

From `docs/supra/supradoc.md` §6 (owner-decided 2026-12-03, not open):
CSV → `csv-stringify` (installed; `tabular.ts` uses it); chat needs no
dedicated renderer (canonical id + summary + link is the contract);
`publishDocument` is one platform-wide service every family calls (fanout
exists in `src/services/documentPublish.ts`; moving it behind the SupraDoc
port is a slice below). PDF/UA + PDF/A are deferred (owner 2026-12-03):
pdf-lib 1.17.1 cannot produce tagged PDF, so every artifact's conformance
record honestly says `pdfUa`/`pdfA` `not-conformant`
(`src/supra/supradoc/pdfConformance.ts`); revisit options are Typst WASM or
pdfkit, each needing a tech-stack evaluation first.

## Slice status (updated by every slice PR)

| Slice | Scope | State |
|---|---|---|
| 1 | Capability definition + engine home (`docs/supra/supradoc.md`, `src/supra/supradoc/`) | landed (#7139/#7152) |
| 2 | Report-asset seam: SupraDoc fetch + D1 read projection, ReportAssetAgent deprecated/frozen, zero callers | landed (#7539); deletion pending owner decision + gate amendment |
| 3 | One tabular renderer on FOSS engines (csv-stringify + @e965/xlsx, OWASP sanitization) | renderer landed (`tabular.ts`); per-family tabular legs retirement not verified complete |
| 4 | Real OODA `generate.apply` stage; generation leaves the publish leg's agent turn | not verified on main — confirm before claiming |
| 5 | Goal artifacts as a registered content renderer, not a bypass | not started (per `supradoc.md` §4.2) |
| 6 | `publishDocument` behind the SupraDoc port (one platform-wide service) | fanout exists in `src/services/`; port move not started |
| 7 | Layout conformance: `core/ ports/ adapters/ doors/` + `@supra/doc` alias + lint | not started — flat folder today |
| 8 | Doors + config/UX convergence (API v2 + MCP, Drizzle-Zod, SupraSet defaults) | not started |
| 9 | PDF/UA + PDF/A revisit (Typst WASM / pdfkit evaluation) | deferred by owner decision 2026-12-03 |
| 10 | Storage/index/config residency: body/blob stores, semantic + AI-search indexing, canonical-report ports/adapters, storage config move into `adapters/ ports/ config/ core/` behind `@supra/doc/storage`; old services/data/config paths archived path-mirrored | in PR #8004 (#7800); census `tests/supradoc_singularity_7800.test.ts` |

Live verification is blocked while deploy is held by the owner; a merge is
not a deploy and no live proof is claimed until then. Slice states above
reflect only what was verified on main at writing (2026-12-11); a slice PR
that changes a state updates this table in the same PR.

## Reports Declared Doors (#8358)

One declaration per report endpoint in the SupraDoc home; identity from context, fail-closed, owner-scoped seam unchanged. No platform command, no registry besides SupraReg.

Live-generation fix (#7800, 2026-12-21): RCA was contract mismatch, not
container staleness alone — door accepted markdown/no-timestamp payloads
the renderers then failed, and the seam swallowed outcomes into a generic
code. Markdown renders canonically, timestamp normalizes at the seam,
failures carry outcomes, run references resolve in the seam.
Framework imported via `@supra/via/doors` (#8421).


Research DO exit (#8468): consumption/import-path only for this capability — SupraRes executor successor, semantics unchanged.
## Screener old-naming/door removal (#7949)

Screener report PDF rendering consumes the conforming screener door ids/paths from the one SupraRes definition (#7949 old-naming/door removal); no old dispatch path is referenced.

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
