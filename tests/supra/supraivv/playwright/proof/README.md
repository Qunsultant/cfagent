# Playwright proof artifacts

Automated run evidence only (specs = journeys/tests, fixtures =
pictures/baselines, proof = this folder). The Docker leg (#9152,
`scripts/ci/docker-proof.mjs` in the required `Docker image build
(compose)` job) writes `live-proof-evidence.json` (SupraIVV verdict:
health, Scalar, MCP, journeys, counts) and
`live-proof-evidence-docker.json` (executor steps, signed-in leg
state) here and uploads both as the `docker-proof-evidence` CI
artifact. Generated evidence is never committed as a baseline.
