### Fixed

- **SupraOps full-verification policy step CI inputs (#8721):** the policy step ran verify-tier1, which requires exact PR body/title/labels the SupraOps QA workflow never supplied, failing every PR. It now runs the Policy Gate directly (typecheck/related/format are separate full-verification steps) with PR context derived from the pull_request event payload, named skip when no PR body file exists. (#8868 already fixed pr-preflight skip and journeys dry-run.)
