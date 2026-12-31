# SupraExp — SupraWays

Client boundary (#8912): pure seed definitions via narrow client entries only (`@supra/res/client`); server barrels never enter the client graph. Allow AND block lists are externalized config (`config/full-verification.json` `clientImports`, block wins, `@supra/*` default-deny); add/remove an entry there — no code change — enforced always by the required `client-graph` full-verification step.

Reference example for the thin-way guideline in
[`../supraway.md`](../supraway.md) §2: this file holds binding rules
only — pattern + enforcement, one paragraph each. All design
substance lives in the design doc; nothing is duplicated here.

Capability: [`../supraexp.md`](../supraexp.md). Plan:
[`../../plans/supraexp-plan.md`](../../plans/supraexp-plan.md).
Design: [`../../architecture/solution/supraexp-solution.md`](../../architecture/solution/supraexp-solution.md).
Catalogue: [`../supraway.md`](../supraway.md). Numbering is
capability-scoped (`supraexp-SW-<n>`); every way is approved, every
name final.

### The conforming-surface way (supraexp-SW-1)

Every surface renders conforming on all axes — one shell, released
primitives only, token-only styling, named controls, unique URL per
tab/sub-tab/menu/sub-menu, step-up confirmation for consequential
actions — with no partial conformance. **Enforcement:** §8
page-touch checklist (`docs/architecture/UX/consistent-ux-standards-and-patterns.md`)
and its gates (WCAG, template conformance, #4825 composed-page,
rule-of-three, neutrality census, primitives inventory); judgment
items carry a recorded exception, never a silent skip.

### The client-to-server communication way (supraexp-SW-2)

Exactly one transport per channel: typed v2 client for
request/response, WebSocket for streaming conversation, A2A
server-side only, MCP never browser-to-server; no panel calls
global `fetch`; the wrapper validates payload shape before the
panel sees it. **Enforcement:** pin tests fail the build on direct
`fetch(` in a panel, `apiFetch` outside the legacy allow-list
(deprecated #7390), an MCP client in the browser, or an unvalidated
payload. Steward: API programme (#6439).

### Screener surface way (supraexp-SW-3)

Screener, report, schedule, and run-status surfaces live in
SupraExp and consume SupraRes/SupraRec/SupraDoc through ports and
the typed v2 client — never the agent, never a Durable Object.
**Enforcement:** supraexp-SW-2 transport pins plus the #5828
behavior proof (panels answering from D1-backed doors with the
agent binding removed).

### Build, consume, optimize way (supraexp-SW-4)

SupraExp is built in its flex home behind one barrel, consumed
through registered ports/doors only, and optimized on recorded
evidence with verified net benefit; variations from the basic
guidelines are converted on touch, never carried.
**Enforcement:** barrel/import pins, generated-migration and
door-schema discipline, registry entry, ledger measures.

### The Fluent seam way (supraexp-SW-5)

Microsoft Fluent is the adopted component library (owner ruling
2026-12-15: GUI is not our differentiator; longevity governs — a
decade-old Microsoft system over small-company kits), wrapped once
behind the SupraExp barrel. `src/supra/supraexp/fluent.tsx` is the
only file that imports `@fluentui/*`; pages and capabilities consume
SupraExp components from `@supra/exp`, so the library stays swappable
underneath the seam. This overturns the #2150 no-external-system
stance for surfaces built on the seam; existing primitive-built
surfaces are untouched until they migrate slice by slice. First
surface: Stock Screener v2 (#7788), an additive page over the v2
screener/broker/schedules doors via `platformApiClient`, consuming
PlatformContext and the SupraReg catalogue — chat consumes the same
operations through the MCP door (built-in MCP client, #7793).
**Intent:** adopt, don't build, the visual layer; one seam, one
library. **Determinism:** deterministic rendering; real door data
only, null renders as not reported. **Dispatch:** REST via the typed
client (supraexp-SW-2). **Residency:** client over Worker doors.
**Evidence:** the seam pin in `tests/stock_screener_v2_7788.test.tsx`
(only the seam imports @fluentui) and the rendered-page test over
mocked v2 doors. Added 2026-12-15 by #7788.
### Persona composition way (supraexp-SW-6)

Persona is a profile driven by roles (owner, discussed at length;
corrected 2026-12-23) — not a setting, toggle, or stored choice.
Each role maps to one profile and the profile determines visible
menus/tabs/sub-menus/Ctrl+K: consumer role -> consumer profile ->
research and trading only; tenant-admin role -> tenant profile ->
everything except platform-specific surfaces; platform-admin (admin)
role -> admin profile -> everything. Role profile resolves
server-side (nav-availability: platform-admin / tenant-admin / paid /
non-paid; paid/non-paid are consumer-role profiles). Header selector
previews narrower at/below the role ceiling only, session-only,
nothing stored.
Experiences compose from classified surfaces, never page-by-page.
Every page, menu, sub-menu, tab, and sub-tab is registered once in
the one surface registry with a minimum audience classification
(consumer / tenant / platform / admin). Composition is DERIVED by
rule (suprahub-SW-23): a profile sees every surface whose audience
rank is at or below it. No hand-maintained composition lists, no
manual pin management, no tests enumerating surfaces — tests assert
the derived invariant only. Canonical lists (universes, indexes,
brokers, defaults) come from SupraReg catalogue pickers; generated
sections bind enum/picker fields to the catalogue, never hardcoded
option lists. Pages are compositions of sections: schema-generated
by default from the API-layer Zod schema, custom by exception.
Fluent renders through the one seam, pass-through, pages import
`@supra/exp` only. Libraries over custom code. Singularity: one home
for everything.
**Intent:** role profile determines the experience; derivation, not
lists. **Determinism:** composition derived from registry audience
declarations + role mapping. **Evidence:** derived-invariant tests,
rendered shell per role profile. **Enforcement:** composition equals
the audience rule over the registry by construction; consumer
profile contains research/trading surfaces only.
Added 2026-12-16 by #7838; role-profile model corrected 2026-12-23.

## Direct generated doors (#7838, 2026-12-17)

Caller -> generated door -> service, per suprahub-SW-22. The screener
registry (`src/supra/suprares/doors/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF core with native Fluent v9 widgets/templates in the
seam (#7960): no `@rjsf/fluentui-rc` theme, no migration/northstar peer
chain, no `.npmrc` legacy-peer-deps exception — clean `npm ci` and
Docker `npm ci --omit=dev` resolve on React 19 with explicit deps.
### The registered-surface way (supraexp-SW-5)

Every route and primitive is registered once, by construction from
the navigation registry and `src/client/components/ui/`; canonical
surface slots name one implementation, duplicates carry shrink-only
baselines. **Enforcement:** One-Way Register census
(`tests/one_way_census_7048.test.ts`, #7610) fails when a route or
primitive exists unregistered; a new surface registers in the PR
that introduces it.

- #8514: SupraExp doors own sign-in outcome/return-target experience vocabulary (`@supra/exp/doors`); SupraSec consumes the door server-side, browser code never imports `@supra/sec*`, and the required client-graph gate names any leak chain. #CAIO-quns

- #8534: Explorer surfaces render only the served catalogue derived from the registered server — advertised equals callable, proven per endpoint. #COO-spr9
- #8546: Stock Screener v2 client seam preserves exact raw detail on non-JSON/empty HTTP failures (below-Worker 503) under named FAILURE_SCREEN_RUN_HTTP_<status> / FAILURE_SCREEN_RUNS_HTTP_<status> codes; server coded envelopes (e.g. STARTUP_GATE_NOT_READY) surface first, unchanged. #CAIO-quns
## Residency convergence (#7838, 2026-12-23)

Owner direction: move all SupraExp code into `src/supra/supraexp/**`,
research first; generation + individual deployment top priority.
Baseline census 2026-12-23: 108 resident vs 484 in `src/client/`;
every slice moves touched code home in the same PR, consumers
through `@supra/exp` barrel/doors, census outside the home down
never up. Live moves create no archive copy (git rename is the
record; archive is deprecated code on SupraOne evidence only).
First slice: `ScreenerResultsView` -> equityhub run-report/custom,
census 484 -> 483. Plan: `docs/plans/supraexp-plan.md` (one plan).

Way application (#8602): a security screen is experience code, so it resides with SupraExp even though the operation it calls is owned by SupraSec. The conforming shape is resident panel + resident typed API module, consumed through `@supra/exp`, calling SupraSec doors over HTTP; importing SupraSec internals to "keep security together" breaks the client/server boundary this way exists to protect. Full surface record: `docs/supra/supraexp.md` (Residency convergence).

Way application, batch (#7666/#8602, PR #9090): residency moves
are batch moves of a surface family, not one file at a time, and
consumers repoint to the `@supra/exp` barrel in the same PR — a
deep import into the security home is the non-conforming shape
this way rejects. A hand-maintained catalogue does not become
conforming by moving or renaming; it stays named in place until
generated from the one definition.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 3 file(s) under `src/supra/supraexp/`
(hubs/exphub, seeds/index.ts). Seed definitions live in `src/supra/supraexp/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

Way pointer: EquityHub definition (#8823) is documented in `docs/supra/supraexp.md`.

Unique URLs generated platform-wide from nav-config one definition; census scripts/ci/unique-url-census.mjs duplicateCanonical=0 (#8823).

- Way: SupraExp surfaces consume generated clients from the one operation definition; a hand client beside the generated one is a duplicate implementation to archive on zero-caller proof, not a seam to keep.

Way: a navigation change is made once in the one surface definition
(`docs/architecture/solution/supraexp-solution.md`, Surface definition)
and regenerated; hand-editing generated navigation, routes, URLs or the
Ctrl+K index, or adding a surface outside the definition, breaks this way.
