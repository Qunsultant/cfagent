### Added

- Required `Docker image build (compose)` CI job (#8548, SupraOps): `docker compose build suprahub` on PR/merge-group/nightly, wired into the required `Test & Build (Node 22) [PROD]` aggregator; timeout/service/compose file externalized in `config/quality-gates.json` (`ci.docker`, `ci.timeoutsMinutes.dockerBuild`). Playwright remains advisory. Workflow staged at `docs/ci-staged/ci-8548-docker-build.yml` pending owner GUI install to `.github/workflows/ci.yml` (GitHub integration lacks workflows permission).
