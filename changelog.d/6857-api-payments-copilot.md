### Added

- **#6857** (`lane:cpo-dhmp`, Epic #6853 Slice 4): Extracted `/api/assurance/payment-workflow/*` (`paymentAssuranceLive`) to execute statelessly in the Worker via `src/server/routes/paymentsCopilotApi.ts`, mounted before the `/api/*` DO fallthrough in `src/server/routes/core.ts`, with pin test `tests/api_payments_copilot_6857.test.ts`.
