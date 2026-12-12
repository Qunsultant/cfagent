# SupraDoc — SupraWays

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
[`../../architecture/design/suprares-5828-screener-agent-deprecation-design.md`](../../architecture/design/suprares-5828-screener-agent-deprecation-design.md)).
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
[`../../architecture/design/suprares-5828-screener-agent-deprecation-design.md`](../../architecture/design/suprares-5828-screener-agent-deprecation-design.md)).
**Intent:** one way to build, consume, and improve SupraDoc.
**Determinism:** deterministic core; generation determinism for
doors and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
door-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.
