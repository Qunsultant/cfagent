### Changed

- **Declared Doors mechanism, PR1 (#8331, supravia-SW-11):** SupraVia gains `defineDoor` + `registerDoors` — one declaration per operation, framework-owned SupraSec gate (registration refuses scope disagreement), SDK zod validation (no re-parse), OTEL span, audit-once to the real observability sink, and queued-vs-sync dispatch. The SupraRes Options Copilot doors migrate onto it with name/scope/HITL/execution parity; their hand-rolled registration wrapper is deleted. No new tool, route, registry, or platform command.
