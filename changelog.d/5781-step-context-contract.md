### SupraFlo step context contract (#5781)

- One platform-wide per-step config resolution path (SupraSet policy via the new step execution resolver) and one attempt meaning: `ctx.attempt` is the platform attempt everywhere.
- WorkflowStepContext now threads through the shared pipeline adapter and the money flows; step metadata rides the existing observer/boundary seams.
- Payment confirm-paid consumes the attempt for a pinned fallback (secondary gate read on platform retry).
