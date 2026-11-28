### Signed-out pages read the brand manifest (#6709)

- The landing page and the GitHub OAuth login page now render the app
  name from the brand manifest through the BrandPort (SupraHub). They
  previously rendered `workerSettings.app.name`, whose file default was
  "NextGenTP" with a hardcoded "NextGenTP" fallback in two more places,
  so the signed-out pages still showed NextGenTP after PR #6741.
- `environment.config.json` no longer carries `defaults.app.name`; the
  resolution fallback is the manifest platform name. A still-set
  `APP_NAME` env var wins (operator override, unchanged).
- The landing header badge is the manifest badge, not a hardcoded "PRO"
  (rendered text unchanged).
