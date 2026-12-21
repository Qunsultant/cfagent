# 0001. Platform command registry deprecated — one Zod definition doors, no command layer

- Status: accepted
- Date: 2026-12-15
- Deciders: owner
- Issue: #7793
- Class: deprecations

## Context

A GoF Command registry (`src/services/platformCommandRegistry.ts`, `IMcpToolCommand`, `platformDomainCommands.ts`, feed copilot commands dispatching over the agent mesh door) sat between REST/MCP surfaces and capability services. #6769 created it; #6771 made the agent consume it directly.

## Decision

The command registry and direct agent execution are deprecated. Every capability defines its operations once (one Zod schema in its doors file); API route, MCP tool, OpenAPI, and catalogue are generated from that definition. The orchestrator consumes capabilities through its built-in MCP client, never a command registry.

## Why

A registry between doors and services is a duplicate catalogue with no end-state place; two definitions drift, and agent-host dispatch puts an agent in the deterministic path.

## Successor

Capability service doors (`api_<slug>_<operation>` / `mcp_<slug>_<operation>`, identical remainder), generated route+MCP+OpenAPI+catalogue; execution on SupraFlo.

## Zero-caller proof

Shrink-only: no new registrations; each capability slice removes its registry entries and proves zero callers of the removed entries before archive. Registry file archives when its consumer count reaches zero.

## Archive path

`archive/src/services/platformCommandRegistry.deprecated.ts` (mirrored path, at zero consumers). Transition log: `docs/architecture/transition/deprecations.md` 2026-12-15 entry.

## Consequences

Consumers migrate capability by capability (CLO #7793 slices); until then the registry is frozen.
