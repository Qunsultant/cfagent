
## Conformance way (#8163)

Every PR: code + capability/solution/SupraWay docs in sync
same PR; conformance gates (dependency-cruiser, eslint
boundaries/import-x, ast-grep, knip, jscpd, Spectral,
syncpack, size-limit, axe) run automatically in CI;
manual tests/pins retire into generated mirrored suites;
one mechanism per rule family, framework packages only,
no custom/private/parallel conformance code.

## The root-layout way (#8698)

Place every folder/file where it belongs: runtime code and generated
artifacts under `src/`, tests and evaluation fixtures under `tests/`,
scripts under `scripts/<category>/`, documentation under `docs/`,
configuration under `config/`. Root keeps only tool-mandated files
and named working folders. The one layout registry is
`config/root-layout.json`, enforced by Policy Gate check (t) from the
trusted base; residuals are named with owner/blocker, move on touch,
and only shrink. Never add a root file/folder to make a tool
discover it — point the tool at its config home explicitly, or name
the workflow-GUI residual under CTO #8516. Residuals finish (#8708): eslint/playwright/drizzle-sechub configs in `config/` with explicit callers, workflow templates in `config/workflows/`, strays archived; remaining residuals only `changelog.d/` + `e2e/` baseline PNGs (real-git rename) and `.gitleaks.toml` + `drizzle.config.ts` (workflow default-discovery, GUI edit CTO #8516).
Generation drift way (#8645): `gen:all`/`gen:check` name one
generator set; the required build runs `gen:check` before
bundling, so stale generated outputs fail CI by name.
The drift compare is EOL-normalizing (#8737): line endings alone
never fail the gate; content drift always does.

## The Docker install way (#8735)

One npm install pattern in every Dockerfile stage: shared BuildKit
npm cache mount with locked sharing, prefer-offline, fetch
retries/timeout, bounded install retry resuming from cache. Never a
bare `npm ci` in an image — a transient network reset must cost
minutes, never the whole build, and stages never re-download the
same dependency tree in parallel. The retry loop runs directly
in the RUN shell: never wrap it in an inner `sh -c` and never
escape its dollars — escaped arithmetic is a dash syntax error
that kills the build before install starts (#8738).

## The definition-conformance way (#8716)

Declare once with a conforming defineDoor/defineOperation or not at
all: a mention, a comment, a bare generated header, definition
marker words, or one good declaration beside a hand registry
exempts nothing. Retired scope/inputSchema/outputSchema/handler
entries, push-expansion, and fake generated projections fail in
check (u); `Generation: generated` names its evidence in check (q);
residency outside capability homes only shrinks in check (w)
(`config/residency.json` allowlist, trusted-base read).

### Zero-approval closure (#8818, Mars 2026-12-26)

Superseded closure: zero approval, builder self-close on verifier
PASS, bundle audit record only, discard exceptions fail closed
until harvested/proven absorbed. Structured Supersedes dispatch
posts a verdict per declared old PR. Policy:
`config/ci/pr-closure.json` closure; logic
`scripts/ci/pr_closure/`.

Mechanical closure enforcement (#8921): one verdict core mode=door|watchdog|sweep, policy `config/ci/pr-closure.json` `enforcement.*`, hourly sweep, unproven manual close auto-reopens, no label bypass.

## Daily generated SupraOne proof (#8719 / #8290)

The daily SupraOne proof is mechanically generated in the one
generation pipeline (#8163): `scripts/generate/generate-supraone-proof.mjs`
(in `gen:all`/`gen:check`) consumes the existing archive census
(`scripts/ci/archive-census.mjs`, the #8290 census layer — no
parallel census) through the one proof component
(`src/supra/supraops/generation/supraOneProof.ts`) and writes
`src/generated/supraone-proof.generated.json` (ratchet counts,
verdict, failures, delta vs prior artifact). `--json` prints every
named gap: successor-less entries, deprecated successors, duplicate
groups, archive-equals-live, evidence-record gaps. An unnamed
survivor fails the proof verdict; any gap count rising vs the
prior artifact fails `gen:check` named. No hand list, no hand pin.
