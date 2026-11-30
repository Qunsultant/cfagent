### Added

- **Deliver → store stage (#6895):** screener spec v4 ends … → deliver → store; `store.apply` verifies the delivery artifact through the delivery-dataset port and records channels delivered/skipped, reports delivered, and suppressed claims as its checkpointed stage output.
