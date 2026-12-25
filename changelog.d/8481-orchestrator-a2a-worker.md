### Orchestrator A2A Worker dispatch

- The five orchestrator-family A2A surfaces (orchestrator, search, tasks, memory, nlq) dispatch in the Worker instead of resolving an OrchestratorAgent Durable Object instance; audit is attributed to the service login and dispatch fails closed without one (#8481).
