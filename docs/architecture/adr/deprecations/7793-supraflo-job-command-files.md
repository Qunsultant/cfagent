# Deprecation ADR — SupraFlo JOB command files retired (#7793)

- Status: Accepted (owner direction 2026-12-24/25: no hand-built doors or
  command registrations after the one Hono gateway; one definition
  generates API + MCP)
- Date: 2026-12-27
- Implementing PR: #8027 (reconformed on the same branch)
- Owner: CTO TekHub owns the generation definition; CLO-arsi built this
  slice as collaborator. Capability: SupraFlo.

## Context

The 36 JOB operations (async-job lookup, job/stage status and control,
execution mode, scheduled goals, feed/enrich/analyze/generate/deliver/
pipeline-chain families, feed schedule) were served by nine hand-written
command files registering legacy tool names (`run_feed_job`, …) with no
API parity, no generated OpenAPI, and no SupraReg registration.

## Decision

One definition per operation in `src/supra/supraflo/operations.ts`
(service handlers in `src/supra/supraflo/core/jobOperations/`) generates
canonical `api_flo_<operation>` / `mcp_flo_<operation>` through the one
Hono gateway and the existing operations generator. Authored name
overrides are refused; no legacy name is grandfathered, no alias remains.
The command files are deprecated and archived path-mirrored, content
preserved, each carrying a `superseded-by` marker naming
`src/supra/supraflo/operations.ts`.

## Retired files

| Retired file                                          | Archive path                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/mcps/openaimp/analyzeJobCommands.ts`             | `archive/src/mcps/openaimp/analyzeJobCommands.deprecated.ts`             |
| `src/mcps/openaimp/chainJobCommands.ts`               | `archive/src/mcps/openaimp/chainJobCommands.deprecated.ts`               |
| `src/mcps/openaimp/deliverJobCommands.ts`             | `archive/src/mcps/openaimp/deliverJobCommands.deprecated.ts`             |
| `src/mcps/openaimp/enrichJobCommands.ts`              | `archive/src/mcps/openaimp/enrichJobCommands.deprecated.ts`              |
| `src/mcps/openaimp/generateJobCommands.ts`            | `archive/src/mcps/openaimp/generateJobCommands.deprecated.ts`            |
| `src/mcps/openaimp/jobExecutionModeCommands.ts`       | `archive/src/mcps/openaimp/jobExecutionModeCommands.deprecated.ts`       |
| `src/mcps/openaimp/jobStageControlCommands.ts`        | `archive/src/mcps/openaimp/jobStageControlCommands.deprecated.ts`        |
| `src/mcps/openaimp/jobStatusCommands.ts`              | `archive/src/mcps/openaimp/jobStatusCommands.deprecated.ts`              |
| `src/supra/supratap/feed/commands/feedJobCommands.ts` | `archive/src/supra/supratap/feed/commands/feedJobCommands.deprecated.ts` |

The `get_async_job` / `resolve_id` / `list_async_jobs` /
`list_scheduled_goals` / `trigger_scheduled_goal` command classes in
`src/mcps/openaimp/commands.ts` and `meshDoorCommands.ts` are likewise
retired into the same definitions; those files remain live for their
other commands.

## Zero-caller proof

- No live file imports the nine archived modules or the retired classes;
  consumers (MCP catalog, chat-turn tools, prompts, feed dispatch
  payload, registry projection, tests) name the generated `mcp_flo_*`
  surface or the operation descriptors.
- Generator parity: `gen:operations` proves API + MCP parity for the 36
  definitions and prunes their legacy names from the legacy census.
- Archive census: `superseded-by` markers keep successor-less/unmarked
  counts unchanged.

## Consequences

- Adding or changing a JOB operation is one definition edit; API, MCP,
  OpenAPI, client, catalogue, and tests derive.
- Callers must use the canonical `mcp_flo_*` / `api_flo_*` names; the
  legacy spellings no longer resolve.
