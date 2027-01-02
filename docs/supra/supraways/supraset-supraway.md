# SupraSet — SupraWays

Ways owned by SupraSet. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraset-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraset.md`](../supraset.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The resolution way (supraset-SW-1)


Env, exec mode, context, and selections all resolve through the one platform resolver — no second resolver, no direct env reads in business code, no hand-built context. The resolver (`resolvePlatformContext`) runs once per session/request and yields platform → tenant → user → subscription/tier → role; missing config is a named refusal, never a silent default.

**Intent:** one resolver for env, exec mode, context, and selections. **Determinism:** deterministic — the same session/request resolves to the same context on every call; a pin test fails the build on a second resolver or a direct env read in business code. **Dispatch:** any door. **Residency:** as the resolver's. **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the one resolver, the resolved context on the run record, the pin test, named refusals.

The way is defined by #7320; its mechanism is `resolvePlatformContext` (session-cached, re-resolves only on sign-in / subscription-change / role-change / tenant-change) + SupraSet value resolution + SupraReg canonical-id resolution. CEO owns env / exec / context / resolvers. Added 2026-12-10 by #3837.

### The settings-family way (supraset-SW-2)

Every configurable family declares itself once in the SupraSet
settings-family registry (`src/supra/supraset/core/settingsContract.ts`):
canonical id, owning capability, the one key list, the recorded
defaults, and the write validator that refuses unknown or
out-of-range writes by name. Doors, routes, panels, and resolvers
enumerate the registry — never a second list. Resolution is
settings > env > recorded default for every family; an unknown
family or key refuses by name, and a refused batch write persists
nothing.

**Intent:** one declaration per family, one resolution path per
value. **Determinism:** deterministic — the same stored settings,
env, and defaults resolve identically on every surface.
**Dispatch:** V2 REST door + MCP tool from one strict Zod schema
(supravia-SW-2), registered in the SupraVia door catalogue.
**Residency:** R2 default; no DO in the config path.
**Evidence:** `tests/supraset_foundation_7627.test.ts` (home layout,
zero old-path imports, family contract, door round-trip and named
refusal, door-catalogue registration). Added by #7627.

## `pub` retry policy (#7890)

One family entry per capability on the one contract; retry policy is
operator-changeable through the existing door, validated by name,
never clamped; recorded defaults resolve when settings are absent.
Enforcement: `tests/supra/suprapub/component/suprapub-wiring.generated.contract.small.i2.test.ts`,
`tests/supraset_foundation_7627.test.ts`.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 7 file(s) under `src/supra/supraset/`
(adapters/d1SettingsStore.ts, client.ts, doorCatalogue.ts, index.ts, mcp/settingsTools.ts, ports/settingsStore.ts, seeds/index.ts). Seed definitions live in `src/supra/supraset/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.
