
## Conformance way (#8163)

Every PR: code + capability/solution/SupraWay docs in sync
same PR; conformance gates (dependency-cruiser, eslint
boundaries/import-x, ast-grep, knip, jscpd, Spectral,
syncpack, size-limit, axe) run automatically in CI;
manual tests/pins retire into generated mirrored suites;
one mechanism per rule family, framework packages only,
no custom/private/parallel conformance code.

Generation drift way (#8645): `gen:all`/`gen:check` name one
generator set; the required build runs `gen:check` before
bundling, so stale generated outputs fail CI by name.
