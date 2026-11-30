### Changed

- **Workflow residency no longer calls Durable Object agents (#6699):** JobPipelineWorkflow step deps now compute through services/ports on D1 — screener stage services, env-only canonical report writes, D1 delivery claims (migration 0097), D1 user-request quota, workflow store/deliver services, and in-residency PDF generation. Research stages refuse by name in workflow residency until the research D1 rebind (#6892) lands. A registry-wide conformance pin fails if a workflow-resident builder wires an agent stub. #CAIO-quns
