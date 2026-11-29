### Added

- Manual/panel stock runs now resolve Slack+email delivery defaults (request envelope > `pipeline.delivery.*` settings > env > default-on) instead of discarding the envelope; skipped deliveries record a coded reason (`email_recipient_not_configured`, `slack_transport_not_configured`, `followups_disabled`, `delivery_opted_out`) on the parent delivery stage.
