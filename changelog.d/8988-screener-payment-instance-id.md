### Fixed

- **Screener payment workflow start (#8988):** paid manual/goal screens no longer fail with `(instance.invalid_id)` — the payment instance id is derived provider-safe via `paymentWorkflowInstanceId` (one SupraFlo `workflowInstanceIdForJob` derivation), mapped identically at start, event delivery, submission-status, check-payment ownership, and chat status reads; raw runRequestId remains the gate idempotency key.
