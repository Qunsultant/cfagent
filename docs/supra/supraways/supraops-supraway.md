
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
