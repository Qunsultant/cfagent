### Changed
- CI machinery modularized behavior-identically (#8758 slice 3): Policy Gate checks one module per check under `scripts/supraops/verify/policy_gate/checks/`, selection under `scripts/ci/selection/`, reporting under `scripts/ci/reporting/`, thresholds externalized to `config/ci/policy-gate.json` and `config/ci/quality-gates.json`; old paths archived path-mirrored.
