### Fixed

- Goal lifecycle (list/add/remove/enable + builtin-goals read) now runs through a Worker-side goal service over the D1 `unified_schedules` store instead of the ScheduledAgent stub; `list_scheduled_goals` reads the same service. Goal ticks, approvals, and trigger stay on the agent as named exceptions.
- Options catalog + config GET now run Worker-side through `handleEtradeOptionsRoutes` with Worker-side deps; the blanket options forward is narrowed to the agentic legs and the pipeline branches whose DO state has no D1 home yet. Config POST stays on the agent entry (runtime overrides live with the screening engines in the agent isolate).
