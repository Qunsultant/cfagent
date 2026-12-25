### Changed

- **ScheduledAgent DO exit — Worker SupraTik runtime (#8473):** goal trigger, firer goal dispatch, A2A `scheduled`, and Orchestrator schedule shims execute on the Worker host (env + D1 + D1 alarms) over the one SupraTik service composition; zero `SCHEDULED_AGENT` binding reads remain in `src/` outside the Env type. Binding/class deletion follows zero-caller proof; deploy held. #COO-spr9
