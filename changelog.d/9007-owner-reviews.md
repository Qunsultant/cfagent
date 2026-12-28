### Added

Review from ALL relevant owners (#9007): the one review-owner
registry in the SupraReg catalogue generates `.github/CODEOWNERS`
(registered accounts only) and `config/ci/owner-reviews.json`
through the registered codeowners generator in the one generation
pipeline, and Policy Gate check (ab) requires a current-head
APPROVED review from every touched domain's mapped account —
fail-closed for unregistered lanes, stale approvals,
self-approvals, and shared accounts without the lane hashtag.

Version bump: minor

Registered distinct accounts: CISO @bdhmrs73, CDO
@mha786sh-droid, CIO @bashree-sys, COO @coo-spr9. Distinct
logins still owed (fail-closed): CPO, CTO, CFO, CBO, CAIO, CLO,
CEO. Exactly one check (ab): the #9037 owner-consultation +
no-data-migration duties are consolidated into the owner-reviews
check; no duplicate (ab) mechanism.
