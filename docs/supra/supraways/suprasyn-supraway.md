# SupraSyn — SupraWays

Ways owned by SupraSyn. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprasyn-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprasyn.md`](../suprasyn.md). Catalogue index: [`../supraway.md`](../supraway.md).

### Agent-backed and HITL ways (suprasyn-SW-1)


A stage may be agent-backed only when the stage itself is an agent stage;
workflow steps must not call agents as hidden helpers (#6699). Human-in-the-
loop waits exist in trade/payment/saga flows through workflow event waits,
but an engine-level HITL stage type for SupraFlo is #6844 (open, filed only).
SupraWay therefore names HITL as landed in specific payment/saga/trade flows
and defined as a general SupraFlo stage type (#6844).


### The agentic way (suprasyn-SW-2)


Agent code is thin: only multi-modal, multi-model, multi-turn, and multi-agent concerns, using channels and tools. It owns no API, service, or MCP; those run on Workers and are reused, never hosted in DOs. All business/domain logic and data is non-DO. The agent reuses the existing APIs, services, and MCPs through SupraVia gateway and SupraFlo execution; the DO agent runtime holds only the reasoning turn's transient state (chat store, sockets, alarms).

**Intent:** the agent reasons; the platform does everything else. **Determinism:** non-deterministic reasoning over deterministic tools — the turn is agent-backed, the calls it makes are deterministic services with named refusals. **Dispatch:** chat, MCP, copilot, event. **Residency:** the reasoning turn in the DO agent runtime; every call it makes executes on Workers/R2 with D1 as the record. **Exec mode:** agent-backed, human-in-the-loop at gates where the surface requires it. **Attendance:** attended or unattended per surface. **Evidence:** the agent call record naming the reused API/service/MCP; the boundary gate test showing no domain logic in the agent.

The way is defined by ADR 0044. **Enforcement:** the boundary gate test fails CI on domain logic or data ownership in agent code; every agent call names the reused API/service/MCP on its record. Implementation state: remaining domain logic moves out of agent code under the DO-independence programme (#7378). Added 2026-12-08 by #7378.
