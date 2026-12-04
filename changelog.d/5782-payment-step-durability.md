### Changed
- PaymentWorkflow steps carry per-step retry/timeout configs derived from the pipeline retry buckets, terminal payment errors fail fast as NonRetryableError, and the checkout record step carries a rollback handler (#5782).
