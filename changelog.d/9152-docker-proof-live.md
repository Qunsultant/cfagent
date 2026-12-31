### Added

- Docker leg execution (#9152, SupraOps): `scripts/ci/docker-proof.mjs` wired into the existing required `Docker image build (compose)` job — compose up rebuilt `suprahub --no-deps`, health wait, named `proof:live` consuming the SupraIVV live-proof harness (health/Scalar/MCP/journeys/counts), evidence artifact under `tests/supra/supraivv/playwright/proof/`, `down -v` always, fail-closed. Knobs in `config/ci/quality-gates.json` `ci.docker.proof`; health/suites stay `ci.ivv`. Signed-in leg via `LIVE_PROOF_COOKIE`; absent is named gap #8549 in evidence, never silent skip.
