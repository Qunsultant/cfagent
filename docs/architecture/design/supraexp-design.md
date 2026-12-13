# SupraExp design — surfaces registered, one way

Capability: SupraExp (ExpHub). Capability doc:
[`../../supra/supraexp.md`](../../supra/supraexp.md). Ways:
[`../../supra/supraways/supraexp-supraway.md`](../../supra/supraways/supraexp-supraway.md).

## Register conformance (#7610, epic #7048)

SupraExp's surfaces are registered in the One-Way Register
(`tests/one_way_register.json`, doc
[`../one-way-register.md`](../one-way-register.md)) by construction,
not by a hand-maintained list:

- Routes derive from the navigation registry
  (`src/supra/supraexp/config/nav-config.json`) — every route id,
  surface class (template/hub/shell/exception), and surface file is
  registered; a route added to the registry without a register entry
  fails `tests/one_way_census_7048.test.ts`.
- Primitives derive from `src/client/components/ui/` — every primitive
  file and its barrel exports are registered; a new primitive joins
  the register in the same PR that introduces it.
- Canonical surface slots (tab system, Toast, Notice, Modal, table
  sort, table scroll frame, markdown rendering, card organisms,
  single-select controls) name one implementation each, with
  shrink-only duplicate baselines for the live duplicates.

Doors: SupraExp consumes v2 APIs through the typed client
(supraexp-SW-2), never a second transport; it owns no service door
and no MCP door — both are recorded as explicitly missing in the
register, not omitted. Deterministic capability stays in its owning
capability home; SupraExp renders and gathers through ports only.

## Living design record

Plan: [`../../plans/supraexp-platform-plan.md`](../../plans/supraexp-platform-plan.md).
This document is the living design record for the SupraExp
platform. Every slice PR updates the status table in the plan and
the affected section here, in the same PR that moves code; a slice
that changes the design updates this document first, in that PR.

## Core and contract

One core: shell (PageTemplate + slots), primitives
(`src/client/components/ui/`, token-only, zero bespoke CSS),
tokens, and the control plane (navigation registry, presets,
feature-flag classes, platform-context resolver). One contract:
REST sync for commands/queries, WebSocket async for state sync,
signed events for notifications, MCP behind the API (never spoken
by the UX), A2A server-side surfaced in the UX, AG-UI/A2UI as the
agent-to-UI layer. Products are compositions of the one core,
resolved by platform context — composable, config-driven, not MVC.

## Folder structure and doors

Capability home `src/supra/supraexp/` behind one barrel
(`@supra/exp`), flexible for renaming/reorg: registry entry and
alias change, importers do not. Surface code still in
`src/client/` moves on touch into the home, split-on-touch for
oversized files, one responsibility per file, line budget enforced.
SupraExp consumes other capabilities only through doors/ports:
typed v2 client for request/response, WebSocket for chat/state,
no second transport, no deep imports. It owns no deterministic
data, logic, config, or doors of its own; agents thin with every
slice and delegate to deterministic APIs/MCPs.

## Conformance

Basic guidelines govern every slice: SupraPod, tech-stack.md,
ADD.md (AOP/OTEL, nothing hardcoded, externalized/configurable),
libraries over custom code, field-level Zod with one schema → API +
MCP, Drizzle schema as single source of truth, no deterministic
code in agents or Durable Objects, deprecation in place, fleet
first, regression first. The One-Way Register census and the §8
page-touch checklist are the machine checks; rendered-page
tracking records geometry and screenshots for every route, never
blocking a PR.

## Deployment

End state: SupraExp as its own Docker platform (#6946),
independently deployable and scalable, communicating with
SupraHub only through the contract above. Until the split lands,
merged work is merged-and-held under the deploy freeze (#7431) and
reported as such — merged is never reported as deployed.

## Screener surfaces and build/consume/optimize

Screener panels, report views, schedule and run-status UI, and chat
surfaces that invoke screens live in `src/supra/supraexp/` and read
D1 run records through doors; report links resolve through the
SupraDoc serve seam, no broken links from the #5828 ScreenerAgent
deprecation. Build shape: flex structure
`src/supra/supraexp/{ports,adapters,doors,config,index.ts}`, one
responsibility per small module, split-on-touch and move-on-touch,
Drizzle schema single source of truth with drizzle-kit migrations
and drizzle-zod door schemas generating the v2 API and MCP tool.
Consumption resolves in SupraReg with identity/context enforced at
the door. Optimization measures record in SupraRec, SupraAud
verdicts over the evidence, candidates promote only on verified
net benefit. Binding rules: supraexp-SW-3, supraexp-SW-4.
