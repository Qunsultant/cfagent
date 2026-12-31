---
type: survey
status: snapshot
domains: [application, agentic, data]
capabilities: [SupraRes]
issue: null
adr: []
---

# RCA — Stock Copilot door SQLite failure (2026-11-07)

## Symptom (user report, 2026-11-07)

Chat turn ("Multi-Agent Orchestrator / Neural Strategy") calls
`tool_openaimp_stock_copilot_control` then `tool_openaimp_stock_copilot_status`.
Both fail:

> "Stock Copilot door cannot access SQLite: executing context carries no
> instance SQL storage."

Intended configuration: resume the loop, all 4 sessions (pre-market, regular,
after-hours, overnight EXTO), universe NASDAQ100, all pattern strategies,
agentic mode.

## Root cause — (a) wrong host/path, NOT missing storage

The owning OrchestratorAgent DO instance HAS the storage. The /mcp surface
never carries it.

### Call chain (verified on fresh main tarball, 2026-11-07)

1. The chat turn discovers the platform's own MCP server through the Agents
   SDK MCP client manager (`src/agents/orchestrator/meshMcpClient.ts`,
   `ensureOpenaimpMcpConnection`, `OPENAIMP_MCP_URL =
   "https://agent.internal/mcp"`). Discovered tools are namespaced
   `tool_openaimp_<catalog name>` — exactly the tool names in the failing
   transcript (`tool_openaimp_stock_copilot_control`,
   `tool_openaimp_stock_copilot_status`).
2. The model calls the tool. The SDK loopback transport fetch
   (`createOpenaimpMcpFetch`) dispatches in-instance to the agent's own
   route handler — POST /mcp on the owning instance.
3. `src/agents/routes/mcpChatNlq.ts:192` (`handleMcpChatNlqRoutes`, POST /mcp)
   builds `OpenaimpMcpHandlerContext` with env, orm, sessionId, principal,
   actingLogin, traceparent, scoped carriers, audit, submitJob/getJob/listJobs
   — but NO `storage`. The interface (`src/mcps/openaimp/handler.ts:92-141`)
   has no `storage` field at all.
4. `handleOpenaimpMcpHttpRequest` → `createOpenaimpMcpServer` → tools/call →
   `executeMCPTool(name, toolArgs, context)` (`src/mcps/openaimp/index.ts:241`).
   `executeMCPTool` already accepts optional `storage` and spreads it into
   the tool context (`...context`); `McpToolContext.storage` exists (#1686).
   Nothing on the /mcp surface ever supplies it.
5. `StockCopilotControlCommand.execute` / `StockCopilotStatusCommand.execute`
   call `meshStockCopilotDoorContextFromMcp(context)`, which reads
   `context.storage?.sql` and throws `MeshDoorError("door_unavailable", …)`
   at `src/mcps/openaimp/meshDoorCommands.ts:1332-1339` when absent.

### Why the failure is unconditional for these tools

`stock_copilot_status/control/introspect/learnings/evaluate` are in
`SYNCHRONOUS_MCP_TOOLS` (`src/supra/supraflo/core/asyncJobModes.ts:311`, #3624/#3605):
never wrapped into async jobs, in BOTH the /mcp handler
(`handler.ts:220`) and the in-turn adapter (`src/agents/mcpAdapter.ts:71`).
The queued `mcp.tool` path is the ONLY path that supplies storage today —
the async-job executor passes `storage: ctx.agentCtx.storage` to
`executeMCPTool` (`src/agents/orchestrator/asyncJobs.ts:1063`). The sync
set therefore closes the one working path for exactly the tools that need
it. For copilot tools invoked via the MCP server, the refusal is 100%,
not an edge case.

### Where the storage already exists

One layer up, the route context already offers it:
`src/agents/orchestrator/routeRequest.ts:236-243` passes
`getStorage: () => deps.ctx.storage` and `getStorageSql` into
`handleMcpChatNlqRoutes`, and the NLQ legs in the same file already use
`ctx.getStorage?.()`. The in-turn native tools also carry it
(`src/agents/orchestrator/chatTurnHelpers.ts:104`,
`storage: ctx.storage`). Only the /mcp route shell drops it.

### The refusal guard is correct — keep it

`meshStockCopilotDoorContextFromMcp` fails loud instead of silently
falling back to in-memory storage. That guard is right: the copilot
store (`src/data/createStockCopilotStorePorts.ts`, the only composition
root) is durability-bearing (positions/activity/control/memory), and a
silent in-memory fallback would drop writes. The bug is the missing
propagation, not the guard. The fix propagates storage; it does not
weaken the refusal. The existing test pinning the refusal
(`tests/stock_copilot_chat_door_3513.test.ts`, "meshStockCopilotDoorContextFromMcp
throws when SQL is missing") stays green.

## Same hole: run_stock_screen (covered by the same fix)

`meshScreenDoorContextFromMcp` (`src/agents/orchestrator/meshScreenDoor.ts:289-306`)
has the identical lazy refusal (`ensureTables` throws when
`storage?.sql` is absent). `run_stock_screen` is NOT in the sync set, so
its queued path works — but its sync path via /mcp fails identically.
The fix (propagate storage through the /mcp route shell) covers both
doors, because both read the same `context.storage`. No separate fix
issue is filed; this is recorded here as in-scope verification for the
fix PR (a sync-path screen-door test with storage supplied must pass).

## Other context.storage consumers that also benefit

- `src/mcps/openaimp/etradeCommands.ts:121` — passes `context.storage`
  (undefined on /mcp today) as the ETradeService blob handle.
- `src/agents/orchestrator/meshOptionsStrategyDoor.ts:213` — passes
  `context.storage` through to the options-strategy door.

## Intended-configuration validity (all real values in code)

| Requested | Code | Verdict |
|---|---|---|
| pre_market / regular / after_hours / exto | `COPILOT_SESSIONS`, `src/services/stockCopilotSessions.ts`; `exto` = 20:00–04:00 ET, Sun–Thu nights | Real. Default (#3541) is already all four. |
| Universe NASDAQ100 | `PRESET_UNIVERSES.NASDAQ100`, `src/services/stockCopilotConfiguration.ts` | Real preset — BUT only 12 symbols, not the Nasdaq-100. Filed as gap sub-issue. |
| All pattern strategies | `parseStrategiesInput("all")` → all of `SANDBOX_STRATEGY_IDS` (4: sma_crossover, rsi_reversal, mean_reversion, breakout) | Real. |
| Agentic mode | `CopilotExecutionMode "agentic"`, `stock_copilot:execution_mode`, `src/services/stockCopilotExecutionMode.ts`; control door enum `["deterministic","agentic"]` | Real. |
| Resume loop | control `paused: false` | Real. |

No part of the requested configuration needs silent mapping; nothing
in it is an invalid value.

## Async invocation today (evidence for the async sub-issue)

- `HTTP_DELIVERY_MODE` (`sync`|`queued`, `src/supra/supraflo/core/asyncJobModes.ts`)
  governs /mcp tools/call wrapping, resolved run > session > user > env >
  builtin. But `SYNCHRONOUS_MCP_TOOLS` exempts `stock_copilot_*` in every
  mode — the exclusion "stands in every mode", so even
  `HTTP_DELIVERY_MODE=queued` cannot queue a copilot call.
- The copilot loop itself runs on a scheduled task
  (`src/agents/orchestrator/scheduledTasksCopilot.ts`,
  `runStockCopilotCycleForInstance` → `runStockCopilotCycle`); only the
  MCP control/status invocations are sync-only.
- No `stock_copilot:invocation_mode` (or similar) key exists anywhere in
  `stockCopilotConfiguration.ts` / the externalized config, and the
  control door input schema (`meshDoorCommands.ts:1402+`) has no
  invocation/async field.
- #3624 deliberately made these tools synchronous ("must return inline
  responses without being queued"). The config option must therefore be
  opt-in with default = today's sync behaviour, and must not silently
  change the #3624 contract.

## Fix (minimal, existing patterns)

1. `src/mcps/openaimp/handler.ts`: add optional `storage` to
   `OpenaimpMcpHandlerContext` (same type as `executeMCPTool`'s #1686
   field). No other change needed in the handler: the tools/call path
   already passes the whole `context` object to `executeMCPTool`, which
   spreads it into the tool context.
2. `src/agents/routes/mcpChatNlq.ts`: POST /mcp — add
   `storage: ctx.getStorage?.()` to the `handleOpenaimpMcpHttpRequest`
   call (the `getStorage?.()` idiom already used by the NLQ legs in the
   same file; optional so mock ctxs without it degrade to today's
   honest refusal).
3. Tests (new file): pin the RCA — (a) `handleOpenaimpMcpHttpRequest`
   with a handler context WITHOUT storage still throws
   `door_unavailable` for `stock_copilot_status` (honest refusal
   preserved); (b) the same call with `storage: { sql }` returns live
   status synchronously without calling submitJob; (c) `run_stock_screen`
   sync-path door context built from a storage-carrying context no
   longer refuses at `ensureTables`. Note the #3624 test already sets
   storage via `(ctx as any).storage = …` — the typed field lets that
   cast be dropped.

No second store, no second recorder, no in-memory fallback for
production writes, no deletions. The external /mcp path (platform.ts
forwards to the same DO instance route) is covered by the same change,
since it lands on the same `handleMcpChatNlqRoutes`.
