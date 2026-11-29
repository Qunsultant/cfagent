### Added

- **Scalar docs for the Opportunity Hunt API (#6732):** GET /api/opportunity-hunt/docs serves the Scalar API Reference for the hunt's new API only, generated from the chanfana OpenAPI spec slice 1 registers — one mount on the Hono app in the Worker (@scalar/hono-api-reference 0.12.26), the hunt's document inline, gated by the same caller resolution as the hunt routes (401 without a caller, 405 for non-GET). Swagger UI is untouched (no file under the Swagger surface changes); no other route is documented here. Pinned in `tests/opportunity_hunt_scalar_6732.test.ts`. #cfo-qunso
