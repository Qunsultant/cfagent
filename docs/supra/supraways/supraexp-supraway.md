# SupraExp — SupraWays

Reference example for the thin-way guideline in
[`../supraway.md`](../supraway.md) §2: this file holds binding rules
only — pattern + enforcement, one paragraph each. All design
substance lives in the design doc; nothing is duplicated here.

Capability: [`../supraexp.md`](../supraexp.md). Plan:
[`../../plans/supraexp-platform-plan.md`](../../plans/supraexp-platform-plan.md).
Design: [`../../architecture/design/supraexp-design.md`](../../architecture/design/supraexp-design.md).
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
payload. Steward: API programme (#6439), CTO lane.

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

### The registered-surface way (supraexp-SW-5)

Every route and primitive is registered once, by construction from
the navigation registry and `src/client/components/ui/`; canonical
surface slots name one implementation, duplicates carry shrink-only
baselines. **Enforcement:** One-Way Register census
(`tests/one_way_census_7048.test.ts`, #7610) fails when a route or
primitive exists unregistered; a new surface registers in the PR
that introduces it.
