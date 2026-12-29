### Added

- Review from ALL relevant owners (#9007): the one review-owner registry in the SupraReg catalogue generates `.github/CODEOWNERS` and `config/ci/owner-reviews.json` through the registered codeowners generator in the one generation pipeline, and Policy Gate check (ab) requires a current-head APPROVED review from every touched domain's mapped account — fail-closed for stale approvals and self-approvals.
- All 11 lanes registered with distinct GitHub accounts, including CFO @cfo-qunso; no null or shared accounts remain.
- Exactly one check (ab): the #9037 owner-consultation and no-data-migration duties are consolidated into the owner-reviews check; no duplicate (ab) mechanism.
- Codeowners-generator assertions live in the generated families (`cicd-gitops-stale-base.generated.contract.small.i2` and `operation-catalogue.generated.contract.medium.i2`); the hand test added and removed within this PR was never on main and is not claimed as a retired manual.

Version bump: minor
