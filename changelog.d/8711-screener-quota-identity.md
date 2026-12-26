### Fixed

- Screener quota charges for first-run `login:<login>` accounts reconcile the stable identity in the one SupraSec quota port instead of refusing quota-unavailable; ambiguous or absent identity still fails closed.
- Paid screener start failures that are not quota-counter failures now answer `FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE` with the exact cause, never a masked quota label.
