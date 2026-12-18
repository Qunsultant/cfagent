# SupraExp — SupraWays

Ways owned by SupraExp. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraexp-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraexp.md`](../supraexp.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The conforming-surface way (supraexp-SW-1)


**Intent:** every surface a person sees renders conforming — one shell, the
released primitives only, token-only styling, every control named, every
tab/sub-tab/menu/sub-menu on its own unique URL, step-up confirmation for
consequential actions, price freshness and provenance where money is shown.
A surface is done only when conforming on all axes; there is no partial
conformance. **Determinism:** deterministic — the rules are checked by gates,
not by judgment at runtime. **Dispatch:** n/a (build rule, checked at PR
time). **Residency:** n/a. **Exec mode:** n/a. **Attendance:** n/a.
**Evidence:** the §8 page-touch checklist
(`docs/architecture/UX/consistent-ux-standards-and-patterns.md` §8) and the
gates that enforce it — the WCAG gate (`tests/wcag_gate_3830.test.ts`), the
template conformance gate (`tests/template_conformance_3136.test.ts`), the
#4825 composed-page gate, the rule-of-three gate
(`tests/template_rule_of_three_4913.test.ts`), the neutrality census
(`tests/neutrality_census_3525.test.ts`), and the primitives inventory pin.
The #3837 gate automation runs the checklist on every UX change; items that
are judgment rather than a test carry a recorded exception, never a silent
skip. **Mechanism:** SupraExp — its §12.4 build-out checklist is the
per-product form of these rules; §8 is the per-touch form. Grounded on main
by the #3695 programme (28/37 sub-issues closed, gates green) and the #3830audit baseline (`tests/wcag_baseline_3830.json`).


### The client-to-server communication way (supraexp-SW-2)


The client reaches the server through exactly one transport per channel, chosen by what the surface needs, never by habit. Request/response (reads, writes, triggers) goes through the typed v2 client (`platformApiClient`, openapi-fetch over the generated OpenAPI spec); `apiFetch` (the 202 async-job polling contract, #3309) is the legacy path, deprecated by #7390, retired family by family as routes cut over to v2. Streaming conversation goes through the WebSocket to the OrchestratorAgent (`useAgent` / `useAgentChat`); MCP is agent→tool on the server (`meshMcpClient`, #2496), never browser→server; agent-to-agent traffic is A2A, server-side only. No panel calls global `fetch` directly; no second client transport appears for a channel that already has one. The wrapper validates the payload shape it hands to the panel — a list endpoint returns an array or the wrapper throws a coded error, so the panel renders its error state instead of crashing on a non-array (the #3837 lesson: `listSchedules` returned a `{}` as the "list" and SchedulesPanel crashed on `schedules.filter`). Auth rides the transport and is resolved once per request (suprasec-SW-1).

**Intent:** one transport per channel between client and server, with the payload shape validated at the wrapper. **Determinism:** deterministic — the same call takes the same transport and yields the same validated shape on every run; a pin test fails the build on a direct `fetch(` in a panel, on an `apiFetch` import outside the legacy allow-list, on an MCP client in the browser, or on a wrapper that hands an unvalidated payload to a panel. **Dispatch:** per channel — REST via the typed client, streaming via WebSocket, agent-to-agent via A2A, MCP server-side only. **Residency:** as the server's (R2 for jobs). **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the one typed client + the generated spec, the apiFetch deprecation + per-family retirement, the WebSocket chat, the pin tests, the #3837 `listSchedules` pin.

The way is defined by #3837 (Ceos's direction 2026-12-10); its mechanism is `src/client/v2/apiClient.ts` + the `apiFetch` deprecation (#7390) + `src/client/jobsApi.ts` as the v1 migration queue + the WebSocket chat + server-side MCP. Steward: API programme (#6439), CTO lane; SupraVia owns the doors, SupraExp owns the surfaces. Added 2026-12-10 by #3837.

### Screener surface way (supraexp-SW-3)

Screener panels, report views, schedule and run-status UI, and chat
surfaces that invoke screens live in SupraExp
(`src/supra/supraexp/`) and consume SupraRes, SupraRec, and SupraDoc
through ports and the typed v2 client (supraexp-SW-2) — never the
agent, never a Durable Object. Latest/history views read D1 run
records; report links resolve through the SupraDoc serve seam, with
no broken links left by the #5828 ScreenerAgent deprecation (design:
[`../../architecture/design/suprares-5828-screener-agent-deprecation-design.md`](../../architecture/design/suprares-5828-screener-agent-deprecation-design.md)).
**Intent:** one experience shell over capability doors.
**Determinism:** deterministic rendering over recorded runs.
**Dispatch:** REST via the typed client; streaming chat via its one
transport. **Residency:** client over Worker doors. **Evidence:**
panels answering from D1-backed doors with the agent binding removed.
**Enforcement:** the supraexp-SW-2 transport pins plus the #5828
behavior proof. Added 2026-12-12 by #5828.

### Build, consume, optimize way (supraexp-SW-4)

SupraExp is built, consumed, and optimized the one way. **Build:**
Flex structure `src/supra/supraexp/{ports,adapters,doors,config,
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
way governs experience surfaces in the #5828 ScreenerAgent deprecation
(design:
[`../../architecture/design/suprares-5828-screener-agent-deprecation-design.md`](../../architecture/design/suprares-5828-screener-agent-deprecation-design.md)).
**Intent:** one way to build, consume, and improve SupraExp.
**Determinism:** deterministic core; generation determinism for
doors and migrations. **Evidence:** the barrel, the generated
migration and schemas, the registry entry, the ledger measures.
**Enforcement:** barrel/import pins, generated-migration discipline,
door-schema pins, and the #5828 inventory naming every converted
variation. Added 2026-12-12 by #5828.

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

Experiences compose from classified surfaces, never page-by-page. Every
page, menu, sub-menu, tab, and sub-tab is registered once in the one
surface registry with an audience classification (consumer / tenant /
platform / admin); a persona is a configured composition over that
registry (SupraSet `persona` family), and the shell renders navigation
from the signed-in persona's composition. Adding or removing a surface
for a persona is a configuration change only. Consumer composition
contains research and execution surfaces only — no schedules, workflows,
jobs, or worker runs. Canonical lists (universes, indexes, brokers,
defaults) come from SupraReg catalogue pickers; generated sections bind
enum/picker fields to the catalogue, never hardcoded option lists.
Pages are compositions of sections: schema-generated by default from
the API-layer Zod schema (RJSF + Fluent theme behind the seam; never
the data layer), custom by exception for composed presentation.
Fluent renders through the one seam, pass-through, pages import
`@supra/exp` only. Libraries over custom code. Singularity: one home
for everything; duplicates consolidated or deprecated shrink-only with
pins, archived per process.
**Intent:** one registry, configured experiences per persona.
**Determinism:** deterministic composition from registry + configuration.
**Evidence:** registry classification census, composition gate pins,
rendered shell per persona. **Enforcement:**
`tests/persona_composition_7838.test.ts` — every surface classified,
consumer composition excludes tenant/platform/admin surfaces, no
hardcoded synthetic menu items or option lists in shell code.
Added 2026-12-16 by #7838.

## Direct generated doors (#7838, 2026-12-17)

Caller -> generated door -> service, per suprahub-SW-22. The screener
registry (`src/supra/suprares/doors/screenerRoutes.ts`) generates
`/api/v2/screener/<operation>`, `api_screener_<operation>`,
`mcp_screener_<operation>`, OpenAPI, catalogue registration, and the
generated EquityHub sections from one field-level Zod schema per
operation. Execution is SupraFlo workflow consumed directly; DO-free
everywhere else; no legacy path, platform command, fallback, alias, or
intermediary. RJSF: `@rjsf/fluentui-rc` declares northstar/React <=17
peers it does not use at runtime under React 19; `.npmrc`
`legacy-peer-deps=true` is the recorded install-policy exception for that
peer-only mismatch, to be removed when the theme updates its peers or the
seam swaps renderer (supraexp-SW-5 seam keeps the swap one file).
