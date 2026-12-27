# SupraDoc SupraWays — how to build, optimize, and consume SupraDoc

Capability: SupraDoc.
Design record: [`docs/architecture/solution/supradoc-solution.md`](../../../architecture/solution/supradoc-solution.md).
Capability definition: [`docs/supra/supradoc.md`](../supradoc.md).
Catalogue: [`docs/supra/supraway.md`](../supraway.md).

Numbering is capability-scoped (`supradoc-SW-<n>`), per the settled
catalogue (owner direction 2026-12-11), so lanes updating concurrently
cannot collide. SupraDoc's ways are supradoc-SW-1, supradoc-SW-2,
supradoc-SW-3, supradoc-SW-4, supradoc-SW-5.

## The generation build way (supradoc-SW-3)

SupraDoc is built as one parameterized engine, never as per-family
generators. Report type and format are data — parameters of the one
`generate.apply` stage. Building on SupraDoc means registering: a new report
type registers one content renderer and its storage keys; a new format
registers one format renderer; neither forks the engine, the canonical
writer, the fetch, or the serve/verify seam. Format engines are FOSS
libraries (`pdf-lib`, `@e965/xlsx`, `csv-stringify`), never hand-rolled;
JSON is the stored form, not a renderer. New code lands in the capability
home (`src/supra/supradoc/`, standard `core/ ports/ adapters/ doors/`
layout, one barrel, `@supra/doc` alias) behind ports; configuration is
externalized (SupraSet), never hardcoded. A slice that moves code updates
the design record's status table in the same PR, and a slice that changes
the design updates the design record first, in that PR. Grounded by the
engine on main (`src/supra/supradoc/engine.ts`, `registry.ts`,
`generateApply.ts`) and the generation contract in `docs/supra/supradoc.md` §3.

**Intent:** every report type and format is a registration, so the platform
has exactly one generation path to build on. **Determinism:** deterministic
rendering — a pure function of the persisted analyzed artifact +
configuration, no LLM, no live fetch, no clock reads in renderers (J5);
identical input + identical configuration ⇒ identical bodies, golden-file
tested. **Dispatch:** SupraFlo stage (`generate.apply`) on R2; scheduled
generation via SupraTik only. **Residency:** R2; D1 canonical row + R2
artifact bytes, no DO. **Exec mode:** register → generate → write canonical
copy → serve/verify; a format that cannot be produced fails by name with the
reason (SW-54), never silently skipped. **Attendance:** unattended;
operator exceptions via the one report UX. **Evidence:** the canonical row
+ artifact keys, per-format statuses, the conformance record
(`pdfConformance.ts`), and pin tests proving no generator exists outside
`src/supra/supradoc/`.

## The generation optimize way (supradoc-SW-4)

SupraDoc is optimized by consolidation into the engine, never by adding a
parallel path. Every optimization is a move: a per-family tabular leg, a
second fetch path, a bypassed registration, or an agent-turn generation
moves behind the one port and the old path is retired in the same slice,
with grep proving zero remaining imports. Move slices change no behaviour —
same report bodies, same canonical rows, same artifact keys; existing tests
move with the code, and golden files prove the bodies did not change.
Optimization targets are named in the design record's slice table (tabular
legs, OODA generate stage, goal-artifact registration, `publishDocument`
port, layout conformance, doors/config convergence); a slice not in the
table updates the table first. Render observability (duration, bytes,
failure rate by type × format, one OTEL span per render) is how an
optimization proves it helped; an optimization with no before/after evidence
is a refactor claim, not a result. Deprecation is in place
(`.deprecated.ts`, successor named, ledger entry) until deletion is
owner-decided — ReportAssetAgent is the standing example (#7539).

**Intent:** generation gets faster, cheaper, and more conformant by
converging on the one engine, so every family benefits from each
optimization exactly once. **Determinism:** behaviour-preserving moves;
golden-file determinism tests across the type × format matrix are the proof.
**Dispatch:** as supradoc-SW-3. **Residency:** R2. **Exec mode:** move → verify
identical bodies → retire old path, in one slice; never copy-and-keep.
**Attendance:** unattended. **Evidence:** before/after render metrics,
golden-file results, grep proof of zero old-path imports, and the updated
slice status table.

## The generation consume way (supradoc-SW-5)

Consumers call the SupraDoc port; nothing generates, fetches, or serves a
report except through SupraDoc. A consumer (agent, pipeline, family,
surface) requests generation by canonical parameters — report type, formats,
configuration, and the persisted analyzed artifact — and receives the
canonical report id + artifact keys + per-format statuses. It never calls a
renderer, a writer, or an R2 key directly. Reads go through the one fetch
by key, owner-scoped, behind a SupraVia door; listing goes through the D1
read projection. Nothing is delivered that the serve/verify seam has not
verified; delivery itself is SupraPub's, memory is SupraKno's, rendering
for the human is SupraExp's, and the content a report claims is SupraRes's —
the consumer composes those capabilities, it does not absorb them. Chat
consumes by canonical id + summary + link (owner decision 2026-12-03); there
is no chat renderer. A missing format, an unverified artifact, or another
owner's report is a coded refusal by name (SW-54), never an empty success.

**Intent:** one consumption contract so every surface gets the same verified
canonical copy and no consumer forks generation, fetch, or serve.
**Determinism:** deterministic request → canonical id; the same generation
id is idempotent and returns the same canonical copy. **Dispatch:** direct
port call / SupraFlo stage; doors are API v2 + MCP from one Drizzle-Zod
schema. **Residency:** R2. **Exec mode:** request → generate (or reuse
canonical copy) → verify → hand off to SupraPub/SupraKno/SupraExp.
**Attendance:** unattended; human approval where the consuming journey
requires it (SupraExp), never inside generation. **Evidence:** the canonical
row naming type, formats, statuses, and owner; the SupraRec delivery record
when delivered; pin tests proving no consumer imports engine internals
outside the barrel.

Ways owned by SupraDoc. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supradoc-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supradoc.md`](../supradoc.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

### Screener report way (supradoc-SW-1)

Screener reports generate through SupraDoc and nowhere else: artifact
generation, the pdf/xlsx/csv getters, and `regenerateLatestReport`
leave ScreenerAgent in the #5828 deprecation and run on the one
report engine in `src/supra/supradoc/` — parameterized generation
from persisted stage outputs, canonical writer to R2, one fetch, one
serve/verify seam (design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
A report is complete only when its canonical row and artifact keys
are stored; generation fails closed by name when the R2 bucket
binding is absent — never a silent skip, never a DO fallback, no
broken links. **Intent:** one report path for every screen output.
**Determinism:** deterministic generation from recorded stage outputs.
**Dispatch:** as the run's, through SupraFlo stages. **Residency:**
Workers + D1 records + R2 bodies. **Evidence:** the canonical report
row naming its artifact keys. **Enforcement:** the engine's
complete-or-failed-by-name rule plus the #5828 behavior proof
(generate, store, serve, regenerate with no agent bound). Added
2026-12-12 by #5828.

### Build, consume, optimize way (supradoc-SW-2)

SupraDoc is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/supradoc/{ports,adapters,doors,config,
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
way governs report generation in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md`](../../architecture/solution/suprares-5828-screener-agent-deprecation-solution.md)).
**Intent:** one way to build, consume, and improve SupraDoc.
**Determinism:** deterministic core; generation determinism for
doors and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
door-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.

**Storage residency evidence (#7800):** supradoc-SW-5's "never calls an
R2 key directly" is enforced by `tests/supradoc_singularity_7800.test.ts`:
storage symbols are defined only inside `src/supra/supradoc/`, moved
storage/index/config modules are gone live and archived path-mirrored
with successor markers, and outside consumers import only through
`@supra/doc/storage` / `@supra/doc/client`.

## Reports Declared Doors (#8358)

Declared Doors pattern applied to the three report tools: name/scope/HITL/execution parity pinned in tests/report_doors_supradoc.test.ts.

Way (#7800 live fix): a format the door advertises must render from the
canonical payload or refuse by name with per-format outcomes — never a
generic swallowed failure after acceptance.

Way (#7800 amendment): API/MCP/OpenAPI/client/SupraReg registration is
generated from the one Zod operation definition — never a manual
catalogue or dual catalogue shape beside it.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 10 file(s) under `src/supra/supradoc/`
(core/generateApply.ts, core/generateJobs.ts, core/renderers, core/reportAssets.ts, core/reportPipeline.ts, core/types.ts, index.ts, seeds/index.ts). Seed definitions live in `src/supra/supradoc/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Gateway #8769: operations defined once with `defineOperation`, API+MCP through the one Hono middleware gateway (`registerApiOperations`/`registerMcpOperations`); baseline `docs/architecture/solution/suprahub-solution.md`.
Door-input reading is consumed from the SupraVia capability home (`@supra/via/doors`) after the residency move out of `src/api/` (#8716); behaviour unchanged.
