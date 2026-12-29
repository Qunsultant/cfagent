### Added
- Required Docker image build (compose) check in CI (#8548): the staged workflow is installed into `.github/workflows/ci.yml`, so compose configuration and image build failures now block merge through the required CI gate.


 The gate parameters are read from `config/ci/quality-gates.json`.
